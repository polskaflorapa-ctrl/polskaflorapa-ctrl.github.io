// CEOroom — «Говорить»: живой разговор со Светланой (OpenAI Realtime по WebRTC, прямо в Safari/PWA при включённом экране).
// Сервер — функция owner-voice (контракт в её index.ts): ключ ek_ на 60 с, поиск по базе, очередь вопросов.
// Документация: https://developers.openai.com/api/docs/guides/realtime-webrtc,
//   https://developers.openai.com/api/docs/guides/realtime-conversations (инструменты: response.done → function_call → function_call_output).
//
// Приложение — «дирижёр» (в сессии create_response = false; схема svetlana-voice-scheme.md):
//   его реплика закончилась → response.create;
//   модель зовёт ask_brain (мозг-аналитик: вывод 2–4 предложения; связка «Секунду, смотрю.» сразу), search_my_base (куски из
//   базы) или company_live (живые данные дня) → owner-voice; поиск успел за 1,5 с → ответ сразу;
//   нет → «Ищу. <вопрос из очереди>» (или просто «Ищу.»), его ответ молча → svetlana_answer / «пропуск» → svetlana_skip;
//   когда он договорил (или 4 с тишины после вопроса) → результат поиска системным сообщением → «Про <тема>: …».
import { plainTitle } from "./task-title.js";
import {
  addUsage, BRIDGE, callError, clientLogBody, diagError, draftOutput, errLine, micError, realtimeError, FAST_MS, MAIL_TOOL, mailRequest, IDLE_HANGUP_MS, isResume, isSkip, isStop, looksLikeQuestion, resultMessage, shouldAsk, SILENCE_AFTER_Q_MS, toolOutput,
  TOOLS, toolRequest,
  TRANSCRIPT_WAIT_MS,
} from "./voice-logic.js";

let H = null;   // { api, I, esc, toast, mail? } из app.js (mail — блок писем app/mail.js)
let TASK = null; // разговор внутри задачи: { title, steps, history } (voice-logic.taskContext) — уходит в session.task
let st = null;  // текущий разговор
let lastLog = []; // журнал последнего разговора (виден после «Закончить»)

// Диагностика (31.10: «Говорить не работает», причины не видно): стадии разговора и ошибка — на экране и строкой в базе
// (owner-voice action "client_log" → voice_client_log). Журнал держится в localStorage, пока разговор идёт: закрыл страницу
// посреди разговора — строка уйдёт при следующем запуске приложения (why «страница закрыта…»).
const DIAG_KEY = "ceoroom.voice.diag";
function keepDiag(me) { me.diag.last = Date.now(); try { localStorage.setItem(DIAG_KEY, JSON.stringify(me.diag)); } catch { /* приватный режим */ } }
function mark(me, k) { if (me.diag.stages[k] == null) { me.diag.stages[k] = Date.now() - me.t0; keepDiag(me); } }
function warn(me, e, show = true) {
  me.diag.warns.push(e); if (me.diag.warns.length > 12) me.diag.warns.shift(); keepDiag(me);
  if (show) { me.warn = errLine(e); paint(); }
}
function sendDiag(api, d, end) {
  try { localStorage.removeItem(DIAG_KEY); } catch { /* приватный режим */ }
  api("owner-voice", clientLogBody(d, end)).catch(() => {});
}
/** Остался журнал от разговора, который оборвался закрытием страницы, — отправить (при запуске приложения и при «Говорить»). */
export function flushVoiceDiag(api) {
  if (st) return;
  let d = null;
  try { d = JSON.parse(localStorage.getItem(DIAG_KEY) || "null"); } catch { d = null; }
  if (d && typeof d === "object") sendDiag(api, d, { why: "страница закрыта во время разговора", at: d.last || d.t0 });
}

const STATUS = { connecting: "Подключаюсь…", listening: "Слушаю", speaking: "Говорит Светлана", searching: "Ищу в базе…", ended: "Разговор закончен" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function voiceActive() { return !!st; }

/**
 * Открыть окно «Говорить» и сразу начать разговор (вызывать по нажатию — Safari разрешает звук и микрофон только из жеста).
 * opts.task — разговор из задачи (экран фокуса / режим разработки): Светлана получает заголовок, шаги и историю задачи.
 */
export function openVoice(helpers, opts = {}) {
  H = helpers;
  TASK = opts.task || null;
  flushVoiceDiag(H.api);
  const layer = document.getElementById("layer");
  layer.innerHTML = `<div class="scrim vscrim"></div>
    <div class="sheet vsheet" role="dialog" aria-label="Разговор со Светланой">
      <div class="sheet-h"><h2>Светлана${TASK ? `<small class="vtask">${H.I("target")}<span>${H.esc(plainTitle(TASK.title))}</span></small>` : ""}</h2><button class="ib" id="v-x" aria-label="Закончить и закрыть">${H.I("x")}</button></div>
      <div class="sheet-b"><div class="vstat" id="v-stat"></div><div class="vlog" id="v-log"></div><div id="mail-box"></div></div>
      <div class="sheet-f vfoot" id="v-foot"></div>
      <audio id="v-audio" autoplay playsinline></audio>
    </div>`;
  document.getElementById("v-x").onclick = () => { endVoice("закрыто"); layer.innerHTML = ""; };
  H.mail?.load();
  start();
}

/** Закончить разговор (кнопка, закрытие окна, тишина, потолок времени, обрыв связи). */
export function endVoice(why = "", error = null) {
  const s = st; if (!s) return;
  st = null;
  clearInterval(s.tick); clearTimeout(s.qTimer); clearTimeout(s.trTimer); clearTimeout(s.dcTimer);
  sendDiag(H.api, s.diag, { why: why || (error ? "ошибка" : "закончил"), error });
  try { s.dc?.close(); } catch { /* уже закрыт */ }
  try { s.pc?.close(); } catch { /* уже закрыт */ }
  s.stream?.getTracks().forEach((t) => t.stop());
  const a = document.getElementById("v-audio"); if (a) a.srcObject = null;
  lastLog = s.log;
  if (s.usage && (s.usage.input_tokens || s.usage.output_tokens)) {
    H.api("owner-voice", { action: "usage", model: s.model, ...s.usage, sec: Math.round((Date.now() - s.t0) / 1000) }).catch(() => {});
  }
  paint({ status: "ended", log: s.log, why });
}

// ── экран ──
function paint(s = st) {
  if (!s) return;
  const stat = document.getElementById("v-stat"), log = document.getElementById("v-log"), foot = document.getElementById("v-foot");
  if (!stat) return;
  const k = s.status === "ended" ? "ended" : s.status === "connecting" ? "connecting" : s.pending && !s.agentSpeaking ? "searching" : s.agentSpeaking ? "speaking" : "listening";
  const note = s.err || (s.status !== "ended" ? s.warn : "");
  stat.innerHTML = `<span class="vdot ${k}"></span>${STATUS[k]}${s.why ? ` · ${H.esc(s.why)}` : ""}${note ? `<div class="verr" role="alert">${H.esc(note)}</div>` : ""}`;
  log.innerHTML = (s.log || []).slice(-30).map((l) => `<div class="vl ${l.who}"><b>${l.who === "me" ? "Ты" : l.who === "sv" ? "Светлана" : ""}</b>${H.esc(l.text)}</div>`).join("");
  log.scrollTop = log.scrollHeight;
  foot.innerHTML = s.status === "ended"
    ? `<button class="vbtn go" id="v-go">${H.I("voice")}Говорить снова</button>`
    : `${s.needTap ? `<button class="vbtn go" id="v-snd">${H.I("volume")}Включить звук</button>` : ""}<button class="vbtn end" id="v-end">${H.I("stop")}Закончить</button>`;
  const go = document.getElementById("v-go"), end = document.getElementById("v-end"), snd = document.getElementById("v-snd");
  if (go) go.onclick = () => start();
  if (end) end.onclick = () => endVoice();
  if (snd) snd.onclick = () => playOut(st, true); // нажатие = жест: Safari разрешает звук
}
const say = (who, text) => { if (!st || !String(text || "").trim()) return; st.log.push({ who, text: String(text).trim() }); paint(); };
/** Разговор не получился: стадия + понятная причина на экране, строка в voice_client_log. e — voice-logic.diagError(). */
function fail(e) {
  console.warn("voice failed", e);
  if (st) { st.err = errLine(e); endVoice("", e); }
  paint({ status: "ended", log: lastLog, err: errLine(e) });
}

/** Включить звук Светланы. Safari: звук из MediaStream играет сам, пока страница пишет микрофон (webkit.org/blog/7763);
 *  не дал (NotAllowedError) — кнопка «Включить звук», её нажатие — жест. */
function playOut(me, byTap = false) {
  const a = document.getElementById("v-audio");
  if (!me || st !== me || !a || !a.srcObject) return;
  let p;
  try { p = a.play(); } catch (err) { p = Promise.reject(err); }
  Promise.resolve(p).then(() => {
    if (st !== me) return;
    mark(me, "audio_play");
    if (me.needTap) { me.needTap = false; me.warn = ""; paint(); }
  }).catch((err) => {
    if (st !== me) return;
    me.needTap = true;
    warn(me, diagError("audio", (byTap ? "tap:" : "") + (err?.name || "play_failed"),
      byTap ? `звук не включился (${err?.name || "ошибка"}). Проверь громкость и выход звука.` : "браузер не включил звук сам — нажми «Включить звук»."));
  });
}

// ── связь ──
async function start() {
  if (st) return;
  const audioEl = document.getElementById("v-audio");
  // мы ещё внутри нажатия (до первого await): «разблокировать» элемент звука для Safari; пустой — ошибка не важна
  try { audioEl?.play()?.catch(() => {}); } catch { /* нет источника */ }
  st = {
    status: "connecting", log: [], t0: Date.now(), lastAct: Date.now(), usage: null, model: null,
    pending: null, responseActive: false, queued: null, userSpeaking: false, agentSpeaking: false,
    qEnabled: true, skipsInRow: 0, nextQ: null,
    mode: "road", // v1: всегда «в дороге» (короткие вопросы); «дома» — переключатель позже
    needTap: false, warn: "",
  };
  const me = st;
  me.diag = { t0: me.t0, stages: {}, warns: [], task: !!TASK, model: "", ua: navigator.userAgent || "" };
  keepDiag(me);
  paint();
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    return fail(diagError("mic", "unsupported", "браузер не умеет живой разговор (нет getUserMedia или RTCPeerConnection)."));
  }
  try {
    me.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (err) { if (st === me) fail(micError(err)); return; }
  if (st !== me) return me.stream.getTracks().forEach((t) => t.stop());
  mark(me, "mic");
  let s;
  try { s = await H.api("owner-voice", { action: "session", ...(H.mail ? { mail: true } : {}), ...(TASK ? { task: TASK } : {}) }); }
  catch (e) {
    if (st !== me) return;
    const code = e?.message || "error", detail = e?.body?.detail ? ` — ${e.body.detail}` : "";
    return fail(diagError("key", code, code === "rate_limited" ? "потолок разговоров на сутки." : `сервер не дал ключ (${code}${detail}).`));
  }
  if (st !== me) return;
  mark(me, "key");
  me.model = s.model; me.diag.model = s.model || "";
  let pc;
  try { pc = new RTCPeerConnection(); } catch (err) { return fail(diagError("connect", err?.name || "pc_failed", `соединение не создалось (${err?.message || err}).`)); }
  me.pc = pc;
  pc.ontrack = (e) => {
    if (st !== me) return;
    mark(me, "track");
    if (!audioEl) return;
    audioEl.srcObject = e.streams?.[0] || new MediaStream([e.track]); // streams бывает пустым — тогда поток из самой дорожки
    playOut(me);
  };
  pc.addTrack(me.stream.getAudioTracks()[0], me.stream);
  const net = () => `ICE: ${pc.iceConnectionState}, связь: ${pc.connectionState}`;
  pc.onconnectionstatechange = () => {
    if (st !== me) return;
    if (pc.connectionState === "connected") mark(me, "connected");
    if (["failed", "closed"].includes(pc.connectionState)) {
      fail(diagError("connect", "pc_" + pc.connectionState, `связь оборвалась (${net()}). Проверь интернет или VPN и нажми «Говорить снова».`));
    }
  };
  const dc = pc.createDataChannel("oai-events");
  me.dc = dc;
  dc.onopen = () => { if (st !== me) return; clearTimeout(me.dcTimer); mark(me, "dc_open"); me.status = "live"; paint(); prefetchQuestion(); };
  dc.onmessage = (e) => { let ev; try { ev = JSON.parse(e.data); } catch { return; } if (st === me) onEvent(ev); };
  let offer;
  try { offer = await pc.createOffer(); await pc.setLocalDescription(offer); }
  catch (err) { if (st === me) fail(diagError("connect", err?.name || "offer_failed", `браузер не подготовил звонок (${err?.message || err}).`)); return; }
  if (st !== me) return;
  let r;
  try {
    r = await fetch(s.call_url, { method: "POST", body: offer.sdp, headers: { Authorization: `Bearer ${s.client_secret}`, "Content-Type": "application/sdp" } });
  } catch (err) { if (st === me) fail(diagError("sdp", "network", `нет связи с api.openai.com (${err?.message || err}).`)); return; }
  if (st !== me) return;
  if (!r.ok) { const t = await r.text().catch(() => ""); if (st === me) fail(callError(r.status, t)); return; }
  try {
    const sdp = await r.text();
    if (st !== me) return;
    await pc.setRemoteDescription({ type: "answer", sdp });
  } catch (err) { if (st === me) fail(diagError("sdp", err?.name || "bad_answer", `ответ OpenAI не подошёл браузеру (${err?.message || err}).`)); return; }
  mark(me, "sdp");
  // канал событий открывается за секунды; нет — сеть режет WebRTC (VPN, гостевой Wi-Fi), а не «тишина»
  me.dcTimer = setTimeout(() => {
    if (st === me && me.status === "connecting") fail(diagError("connect", "dc_timeout", `канал не открылся за 15 с (${net()}). Проверь интернет или VPN.`));
  }, 15_000);
  const maxMs = (s.max_session_sec || 1200) * 1000;
  me.tick = setInterval(() => {
    if (st !== me) return;
    keepDiag(me);
    if (Date.now() - me.t0 > maxMs) endVoice("20 минут");
    else if (!me.userSpeaking && !me.agentSpeaking && !me.pending && Date.now() - me.lastAct > IDLE_HANGUP_MS) endVoice("тишина 3 минуты");
  }, 5000);
}

const send = (ev) => { if (st?.dc?.readyState === "open") st.dc.send(JSON.stringify(ev)); };

/** response.create; если ответ уже идёт — после него. opts — поля response (instructions на один ответ). */
function createResponse(opts) {
  if (!st) return;
  if (st.responseActive) { st.queued = opts || {}; return; }
  st.responseActive = true;
  send(opts && Object.keys(opts).length ? { type: "response.create", response: opts } : { type: "response.create" });
}

async function prefetchQuestion() {
  const me = st; if (!me || me.nextQ || me.fetchingQ) return;
  me.fetchingQ = true;
  try { const j = await H.api("owner-voice", { action: "next_question", mode: me.mode }); if (st === me && !me.nextQ) me.nextQ = j.question || null; }
  catch { /* без вопросов — голос всё равно работает */ }
  me.fetchingQ = false;
}

// ── события Realtime (справка: server-events) ──
function onEvent(ev) {
  const s = st;
  switch (ev.type) {
    case "input_audio_buffer.speech_started":
      s.userSpeaking = true; s.lastAct = Date.now(); clearTimeout(s.qTimer); paint(); break;
    case "input_audio_buffer.speech_stopped":
      s.userSpeaking = false; break;
    case "input_audio_buffer.committed": {
      s.userSpeaking = false; s.lastAct = Date.now();
      const p = s.pending;
      if (p && p.question && ["asking", "asked"].includes(p.phase)) {
        // это ответ на вопрос из очереди — молча, без ответа модели
        p.phase = "answering"; p.answerItem = ev.item_id;
        clearTimeout(s.trTimer);
        s.trTimer = setTimeout(() => { if (st === s && p.phase === "answering") { p.phase = "answered"; tryDeliver(); } }, TRANSCRIPT_WAIT_MS);
      } else createResponse();
      paint(); break;
    }
    case "conversation.item.input_audio_transcription.completed": {
      const text = String(ev.transcript || "").trim();
      say("me", text);
      if (isStop(text)) s.qEnabled = false;
      else if (isResume(text)) s.qEnabled = true;
      const p = s.pending;
      if (p && p.answerItem && p.answerItem === ev.item_id && p.phase === "answering") onAnswer(p, text);
      break;
    }
    case "response.created":
      s.responseActive = true; break;
    case "output_audio_buffer.started": {
      s.agentSpeaking = true; mark(s, "first_audio");
      const a = document.getElementById("v-audio");
      if (a && a.paused && !s.needTap) playOut(s); // говорит, а элемент на паузе — ещё раз; не вышло — кнопка «Включить звук»
      paint(); break;
    }
    case "output_audio_buffer.stopped": {
      s.agentSpeaking = false; s.lastAct = Date.now();
      const p = s.pending;
      if (p && p.phase === "asked") {
        clearTimeout(s.qTimer);
        s.qTimer = setTimeout(() => { if (st === s && p.phase === "asked" && !s.userSpeaking) { p.phase = "silent"; tryDeliver(); } }, SILENCE_AFTER_Q_MS);
      }
      tryDeliver(); paint(); break;
    }
    case "response.done": {
      s.responseActive = false; s.lastAct = Date.now(); mark(s, "first_response");
      const r = ev.response || {};
      if (r.status === "failed") {
        const sd = r.status_details || {};
        warn(s, diagError("realtime", "response_failed" + (sd.error?.code ? ":" + sd.error.code : ""), `ответ не получился — ${sd.error?.message || sd.reason || "без причины"}.`));
      }
      s.usage = addUsage(s.usage, r.usage);
      for (const it of r.output || []) {
        if (it.type === "message") say("sv", (it.content || []).map((c) => c.transcript || c.text || "").join(" "));
        if (it.type === "function_call" && it.name === MAIL_TOOL && H.mail) onDraftCall(it);
        else if (it.type === "function_call" && TOOLS.includes(it.name)) onSearchCall(it);
      }
      const p = s.pending;
      if (p && p.phase === "asking") p.phase = "asked";
      if (s.queued) { const o = s.queued; s.queued = null; createResponse(o); } else tryDeliver();
      paint(); break;
    }
    case "error": {
      const e = realtimeError(ev);
      console.warn("realtime error", ev.error);
      warn(s, e, !e.quiet); // в базу — все; на экран — кроме служебных гонок
      s.responseActive = false;
      if (s.queued) { const o = s.queued; s.queued = null; createResponse(o); }
      break;
    }
  }
}

async function search(body) {
  try { return await H.api("owner-voice", body); }
  catch (e) { return { error: e?.message || "search_failed" }; }
}

/** Модель подготовила письмо: черновик в owner-mail → карточка на экране; сама модель ничего не отправляет. */
async function onDraftCall(it) {
  const s = st;
  let args = {};
  try { args = JSON.parse(it.arguments || "{}"); } catch { /* пустые аргументы */ }
  const r = await H.mail.draft(mailRequest(args));
  if (st !== s) return;
  if (r?.mail) say("note", `Черновик письма: ${r.mail.subject || "без темы"} → ${(r.mail.to || []).join(", ")}. Отправка — кнопкой ниже.`);
  send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: it.call_id, output: draftOutput(r) } });
  createResponse(); paint();
}

/** Модель вызвала поиск. */
async function onSearchCall(it) {
  const s = st;
  let args = {};
  try { args = JSON.parse(it.arguments || "{}"); } catch { /* пустые аргументы */ }
  const { body, q, topic } = toolRequest(it.name, args, [...s.log].reverse().find((l) => l.who === "me")?.text || "");
  if (s.pending) {
    // уже ждём другой поиск: этот — без вопроса в паузе, ответ когда готов
    const r = await search(body);
    if (st !== s) return;
    send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: it.call_id, output: toolOutput(r) } });
    createResponse(); return;
  }
  const p = { callId: it.call_id, q, topic, phase: "searching", result: null, question: null };
  s.pending = p; paint();
  const done = search(body).then((r) => { p.result = r; if (st === s) { tryDeliver(); paint(); } });
  // мозгу нужно 2–4 с: не ждём FAST_MS, связку говорим сразу
  await Promise.race([done, sleep(it.name === "ask_brain" ? 0 : FAST_MS)]);
  if (st !== s) return;
  if (p.result) { // успел — сразу ответ, без вопроса
    s.pending = null;
    send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: p.callId, output: toolOutput(p.result) } });
    createResponse(); paint(); return;
  }
  send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: p.callId,
    output: JSON.stringify({ status: "searching", note: "Поиск идёт. Результат придёт отдельным системным сообщением — тогда ответишь." }) } });
  const bridge = BRIDGE[it.name] || BRIDGE.default;
  if (shouldAsk({ now: new Date(), enabled: s.qEnabled, skipsInRow: s.skipsInRow, question: s.nextQ })) {
    p.question = s.nextQ; s.nextQ = null; p.phase = "asking";
    createResponse({ instructions: `Скажи по-русски ровно это и больше ничего: «${bridge} ${p.question.text}»` });
  } else {
    p.phase = "waiting";
    createResponse({ instructions: `Скажи по-русски ровно это: «${bridge}» Больше ничего.` });
  }
}

/** Его ответ на вопрос из очереди: молча сохранить / пропустить / это новый вопрос. */
function onAnswer(p, text) {
  const s = st;
  clearTimeout(s.trTimer);
  p.phase = "answered";
  if (isSkip(text)) {
    s.skipsInRow++;
    H.api("owner-voice", { action: "skip", id: p.question.id }).catch(() => {});
  } else if (looksLikeQuestion(text)) {
    createResponse(); // вопрос из очереди «не отвечен»; новый вопрос — модель ответит (или позовёт поиск)
  } else {
    s.skipsInRow = 0;
    H.api("owner-voice", { action: "answer", id: p.question.id, text }).catch(() => {});
  }
  prefetchQuestion();
  tryDeliver();
}

/** Отдать результат поиска, когда можно: он не говорит, Светлана не говорит, его ответ на вопрос закончен. */
function tryDeliver() {
  const s = st, p = s?.pending;
  if (!p || !p.result) return;
  if (!["waiting", "answered", "silent"].includes(p.phase)) return;
  if (s.userSpeaking || s.responseActive || s.agentSpeaking) return;
  s.pending = null;
  send({ type: "conversation.item.create", item: { type: "message", role: "system", content: [{ type: "input_text", text: resultMessage(p) }] } });
  createResponse();
  paint();
}
