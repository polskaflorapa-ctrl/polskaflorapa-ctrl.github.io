// CEOroom — режим «Утро»: полноэкранное окно поверх всего, пока не пройдены утренние шаги.
//  · включается само при первом открытии CEOroom утром (04:00–12:00 по Варшаве), если сегодняшнее утро ещё не закрыто
//    (логика — morning-logic.js); календарь, доска и остальное недоступны (#root inert), пока окно открыто;
//  · «Выключить утро» — с подтверждением прямо в окне; записывается: пройдено (все шаги) или пропущено. Кнопка «Утро» в шапке
//    открывает окно снова;
//  · шаги — список MORNING_STEPS ниже: новый ритуал = ещё один элемент массива {id, title, icon, hint, render, auto?};
//    первый — «Как правильно»: шпаргалка утра (текст — morning-guide.js), «Послушать» читает её вслух (speechSynthesis браузера,
//    без платных API), поле «Что сегодня помогло / помешало» — текстом или голосом, ответ — в owner_morning.steps.guide.note;
//  · данные — функция owner-recovery (morning_state / morning_step / morning_sleep / morning_close), таблица owner_morning (010).
// Окно живёт вне #root (в body): перерисовки календаря и стола его не трогают.
import { closeStatus, isClosed, morningDue, stepsLeft, warsawNow } from "./morning-logic.js";
import { guideNotes, guideSpeech, MORNING_GUIDE, pickRuVoice } from "./morning-guide.js";
import { musicOn, playMorningMusic } from "./music.js";

const M = { open: false, userOpened: false, st: null, err: null, busy: null, confirm: false, rec: null, text: false, draft: "", loading: false,
  speak: 0, gdraft: "" }; // speak — номер текущего чтения шпаргалки вслух (0 — не читаем)
let H = null; // { api, I, esc, toast, errText, onChrome }
const LS = "ceoroom.morning";

function localRec() { try { return JSON.parse(localStorage.getItem(LS) || "null"); } catch { return null; } }
function saveLocal(patch) {
  const day = warsawNow().day, cur = localRec();
  const rec = { ...(cur?.day === day ? cur : { day, status: "open", steps: {} }), ...patch };
  try { localStorage.setItem(LS, JSON.stringify(rec)); } catch { /* приватный режим */ }
  return rec;
}
/** Пройденные шаги: сервер + браузер (сегодня). */
function doneMap() {
  const day = warsawNow().day, l = localRec();
  return { ...(M.st?.morning?.day === day ? M.st.morning.steps : {}), ...(l?.day === day ? l.steps : {}) };
}

// ════════════════ шаги утра ════════════════
/** Шаги по порядку. Добавить ритуал — дописать элемент: id (латиница, он же ключ в owner_morning.steps), заголовок, иконка из набора app.js,
 *  подсказка и render() → HTML тела шага. Шаг считается пройденным, когда вызван markStep(id). */
// «Как правильно» — первым: напоминание нужно до всего остального, и чтение вслух не накладывается на уже играющую музыку.
export const MORNING_STEPS = [
  { id: "guide", title: "Как правильно", icon: "listc", hint: "Шпаргалка утра: прочитай или послушай. Ниже — что сегодня помогло или помешало.", render: guideStep },
  { id: "music", title: "Музыка", icon: "music", hint: "Утренний плейлист. Играет дальше, когда закроешь окно.", render: musicStep },
  { id: "sleep", title: "Как спал", icon: "voice", hint: "Расскажи голосом или напиши: сколько спал, как просыпался, как сейчас.", render: sleepStep },
];

async function markStep(id) {
  saveLocal({ steps: { ...(localRec()?.steps || {}), [id]: new Date().toISOString() } });
  paint();
  try { const j = await H.api("owner-recovery", { action: "morning_step", step: id }); if (j?.ok) M.st = j; } catch { /* отметка есть в браузере */ }
  paint();
}

// ── шаг «Как правильно» ──
function guideStep() {
  const g = MORNING_GUIDE, d = doneMap();
  const list = (items, cls, icon) => `<ul class="mo-gl ${cls}">${items.map((x) => `<li>${I(icon)}<span>${e(x)}</span></li>`).join("")}</ul>`;
  const say = M.speak
    ? `<button class="mo-btn" data-mo="guide-stop">${I("stop")}Стоп</button>`
    : `<button class="mo-btn pri" data-mo="guide-say">${I("volume")}Послушать</button>`;
  return `<div class="mo-gd">
      <div class="mo-gc"><div class="mo-gk ok">Делать</div>${list(g.do, "ok", "check")}</div>
      <div class="mo-gc"><div class="mo-gk no">Не делать</div>${list(g.dont, "no", "x")}</div></div>
    <div class="mo-row">${say}${d.guide ? "" : `<button class="mo-link" data-mo="guide-read">${I("check")}Прочитал</button>`}</div>
    ${noteHtml()}`;
}
function noteHtml() {
  const m = M.st?.morning?.day === warsawNow().day ? M.st.morning : null;
  const notes = guideNotes(m?.steps?.guide);
  const saved = notes.length ? `<div class="mo-sum"><div class="mo-lbl">${I("check")}Записал</div>${notes.map((x) => `<div class="mo-txt">${e(x)}</div>`).join("")}</div>` : "";
  if (M.rec?.target === "guide") {
    return `${saved}<div class="mo-recl"><i></i>Запись <span id="mo-rect">0:00</span><span class="sp"></span>
      <button type="button" class="mo-rb" data-mo="rec-cancel" aria-label="Отменить запись">${I("x")}</button>
      <button type="button" class="mo-rb stop" data-mo="rec-stop" aria-label="Отправить запись">${I("stop")}</button></div>`;
  }
  if (M.busy === "guide") return `${saved}<div class="mo-wait"><span class="spin"></span> Записываю…</div>`;
  return `${saved}<form class="mo-f" id="mo-gf"><label class="mo-q" for="mo-gt">Что сегодня помогло / помешало?</label>
    <textarea id="mo-gt" rows="2" maxlength="2000" placeholder="Например: телефон остался в кухне — встал сразу; поздно лёг — проспал">${e(M.gdraft)}</textarea>
    <div class="mo-row"><button type="button" class="mo-link" data-mo="rec-guide">${I("mic")}Голосом</button><span class="sp"></span>
    <button class="btn2 red">Записать</button></div></form>`;
}

// ── чтение вслух: speechSynthesis браузера, по-русски, по фразе на пункт ──
function speakGuide() {
  const ss = window.speechSynthesis;
  if (!ss || !window.SpeechSynthesisUtterance) return H.toast("Браузер не умеет читать вслух — прочитай глазами.");
  stopSpeak();
  const id = Date.now(), parts = guideSpeech(), voice = pickRuVoice(ss.getVoices());
  M.speak = id;
  parts.forEach((t, i) => {
    const u = new SpeechSynthesisUtterance(t);
    u.lang = "ru-RU"; u.rate = 0.95;
    if (voice) u.voice = voice;
    if (i === parts.length - 1) u.onend = () => { if (M.speak !== id) return; M.speak = 0; paint(); if (!doneMap().guide) markStep("guide"); };
    u.onerror = (ev) => { if (M.speak !== id || ev.error === "interrupted" || ev.error === "canceled") return; M.speak = 0; paint(); H.toast("Не получилось прочитать вслух."); };
    ss.speak(u);
  });
  paint();
}
function stopSpeak() {
  if (!M.speak) return;
  M.speak = 0; // сначала сбросить: отменённые фразы не должны отмечать шаг
  try { window.speechSynthesis?.cancel(); } catch { /* нет синтеза */ }
}

/** «Помогло / помешало» → morning_step { step: "guide", text | audio }: сервер дописывает строку «— 07:40: …» в steps.guide.note. */
async function sendNote(body) {
  M.busy = "guide"; paint();
  try {
    const j = await H.api("owner-recovery", body);
    if (j.status === "no_speech") { H.toast("Не разобрал голос — попробуй ещё раз."); return; }
    if (j.ok) M.st = j;
    M.gdraft = "";
    saveLocal({ steps: { ...(localRec()?.steps || {}), guide: localRec()?.steps?.guide || new Date().toISOString() } });
    H.toast("Записал, что помогло / помешало");
  } catch (err) {
    if (err.message !== "no_session") H.toast("Не записал: " + H.errText(err) + (body instanceof FormData ? "" : " Текст остался в поле."));
  } finally { M.busy = null; paint(); }
}

// ── шаг «Музыка» ──
function musicStep() {
  if (musicOn()) return `<div class="mo-ok">${I("music")}Играет утренний плейлист<span class="sp"></span><span class="mo-tiny">плеер — в углу экрана</span></div>`;
  return `<button class="mo-btn pri" data-mo="music">${I("play")}Включить музыку</button>`;
}

// ── шаг «Как спал» ──
function sleepStep() {
  const m = M.st?.morning?.day === warsawNow().day ? M.st.morning : null;
  return `<div class="mo-grid"><div class="mo-ask">${askHtml(m)}</div>${garminHtml(m)}</div>`;
}
function askHtml(m) {
  if (M.rec?.target === "sleep") {
    const q = M.rec.topic ? (m?.questions || []).find((x) => x.topic === M.rec.topic)?.q : null;
    return `${q ? `<div class="mo-q">${e(q)}</div>` : `<div class="mo-big">Как спал?</div>`}
      <div class="mo-recl"><i></i>Запись <span id="mo-rect">0:00</span><span class="sp"></span>
      <button type="button" class="mo-rb" data-mo="rec-cancel" aria-label="Отменить запись">${I("x")}</button>
      <button type="button" class="mo-rb stop" data-mo="rec-stop" aria-label="Отправить запись">${I("stop")}</button></div>`;
  }
  if (M.busy === "sleep") return `<div class="mo-wait"><span class="spin"></span> Слушаю и записываю…</div>`;
  const form = M.text ? `<form class="mo-f" id="mo-f"><textarea id="mo-t" rows="3" maxlength="8000" placeholder="Сколько спал, как просыпался, как сейчас" aria-label="Как спал — текстом">${e(M.draft)}</textarea>
    <div class="mo-row"><span class="sp"></span><button type="button" class="btn2" data-mo="text">Отмена</button><button class="btn2 red">Записать</button></div></form>` : "";
  if (!m?.heard) {
    return `<div class="mo-big">Как спал?</div>
      <div class="mo-mic"><button class="mo-micbtn" data-mo="rec" aria-label="Рассказать голосом">${I("mic")}</button></div>
      ${form || `<button class="mo-link" data-mo="text">Написать текстом</button>`}`;
  }
  const sc = [m.sleep && `Сон ${m.sleep}/5`, m.hours && `около ${String(m.hours).replace(".", ",")} ч`].filter(Boolean);
  const qs = (m.questions || []).map((q) => `<div class="mo-fu"><span>${e(q.q)}</span>
    <button class="mo-rb sm" data-mo="rec" data-topic="${e(q.topic)}" aria-label="Ответить голосом">${I("mic")}</button></div>`).join("");
  return `<div class="mo-sum"><div class="mo-lbl">${I("check")}Записал</div>
      <div class="mo-txt">${e(m.summary || "Рассказ сохранён, выжимка будет позже.")}</div>
      ${sc.length ? `<div class="mo-tags">${sc.map((x) => `<span>${e(x)}</span>`).join("")}</div>` : ""}</div>
    ${qs}<div class="mo-row"><button class="mo-link" data-mo="rec">${I("mic")}Дописать голосом</button>${form ? "" : `<button class="mo-link" data-mo="text">Текстом</button>`}</div>${form}`;
}

const dur = (min) => `${Math.floor(min / 60)} ч ${String(min % 60).padStart(2, "0")} мин`;
function garminHtml(m) {
  const g = M.st?.garmin, d = m?.sleep_data;
  const head = `<div class="mo-gh">${I("heart")}<b>Garmin</b><span class="sp"></span>${d && m.sleep_data_at ? `<span class="mo-tiny">${e(timeLabel(m.sleep_data_at))}</span>` : ""}</div>`;
  if (d) {
    const ph = [["Глубокий", d.deep_min, "deep"], ["Лёгкий", d.light_min, "light"], ["REM", d.rem_min, "rem"], ["Без сна", d.awake_min, "awake"]].filter(([, v]) => v != null);
    const tot = ph.reduce((a, [, v]) => a + v, 0) || 1;
    const kv = [["Оценка сна", d.score], ["Body Battery", d.body_battery], ["Пульс покоя", d.resting_hr != null ? `${d.resting_hr} уд/мин` : null], ["HRV", d.hrv_ms != null ? `${d.hrv_ms} мс` : null]]
      .filter(([, v]) => v != null);
    return `<aside class="mo-g">${head}
      ${d.total_min != null ? `<div class="mo-gbig">${dur(d.total_min)}<span>сон</span></div>` : ""}
      ${ph.length ? `<div class="mo-bar" aria-hidden="true">${ph.map(([, v, c]) => `<i class="${c}" style="flex:${v / tot}"></i>`).join("")}</div>
        <ul class="mo-ph">${ph.map(([k, v, c]) => `<li><i class="${c}"></i>${k}<b>${dur(v)}</b></li>`).join("")}</ul>` : ""}
      ${kv.length ? `<dl class="mo-kv">${kv.map(([k, v]) => `<div><dt>${k}</dt><dd>${e(v)}</dd></div>`).join("")}</dl>` : ""}</aside>`;
  }
  if (!g?.connected) {
    return `<aside class="mo-g">${head}<div class="mo-alert" role="status">${I("unplug")}<span>Garmin не подключён</span></div>
      <div class="mo-tiny">Часы сна, фазы, оценка сна, Body Battery, пульс покоя и HRV появятся здесь, когда часы будут подключены.</div></aside>`;
  }
  if (g.level === "broken" || g.level === "stale") return `<aside class="mo-g">${head}<div class="mo-alert" role="alert">${I("unplug")}<span>${e(g.text || "Garmin не присылает данные")}</span></div></aside>`;
  return `<aside class="mo-g">${head}<div class="mo-tiny">За эту ночь данных от часов ещё нет.</div></aside>`;
}
function timeLabel(iso) {
  try { return "получено " + new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)); } catch { return ""; }
}

// ── голос: запись в браузере → owner-recovery, расшифровка whisper-1 на сервере ──
//    target "sleep" — «Как спал» (morning_sleep, topic — ответ на уточнение); "guide" — «помогло / помешало» (morning_step, step=guide)
async function startRec(topic = null, target = "sleep") {
  if (M.rec) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { if (target === "sleep") M.text = true; paint(); return H.toast("Браузер не умеет записывать голос — напиши текстом."); }
  stopSpeak();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return H.toast("Нет доступа к микрофону."); }
  const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported?.(m)) || "";
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [], t0 = Date.now();
  mr.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
  M.rec = { topic, target, mr, stream, send: true, timer: setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000), el = document.getElementById("mo-rect");
    if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    if (s >= 300) stopRec(true);
  }, 250) };
  mr.onstop = () => {
    const rec = M.rec; if (!rec) return;
    clearInterval(rec.timer); rec.stream.getTracks().forEach((t) => t.stop());
    M.rec = null; paint();
    if (!rec.send || !chunks.length) return;
    const type = mr.mimeType || mime || "audio/webm";
    const fd = new FormData();
    if (rec.target === "guide") { fd.append("action", "morning_step"); fd.append("step", "guide"); }
    else { fd.append("action", "morning_sleep"); if (rec.topic) fd.append("topic", rec.topic); }
    fd.append("audio", new Blob(chunks, { type }), "voice." + (type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm"));
    if (rec.target === "guide") sendNote(fd); else sendSleep(fd);
  };
  mr.start(250);
  paint();
}
export function stopMorningRec(sendIt) {
  const r = M.rec; if (!r) return;
  r.send = sendIt;
  if (r.mr.state !== "inactive") r.mr.stop(); else r.mr.onstop();
}
const stopRec = stopMorningRec;

async function sendSleep(body) {
  M.busy = "sleep"; paint();
  try {
    const j = await H.api("owner-recovery", body);
    if (j.status === "no_speech") { H.toast("Не разобрал голос — попробуй ещё раз."); return; }
    if (j.ok) M.st = j;
    M.draft = ""; M.text = false;
    saveLocal({ steps: { ...(localRec()?.steps || {}), sleep: new Date().toISOString() } });
    H.toast(j.summary_ok === false ? "Рассказ сохранён, выжимка позже" : "Записал, как спал");
  } catch (err) {
    if (err.message !== "no_session") H.toast("Не записал: " + H.errText(err) + (body instanceof FormData ? "" : " Текст остался в поле."));
  } finally { M.busy = null; paint(); }
}

// ════════════════ окно ════════════════
const e = (s) => H.esc(s);
const I = (n) => H.I(n);
const box = () => document.getElementById("morning");

export function initMorning(h) { H = h; }
export const morningOpen = () => M.open;

/** Открыть окно утра (кнопка «Утро» в шапке или само утром). */
export function openMorning(byUser = true) {
  if (!H) return;
  M.open = true; M.confirm = false; M.userOpened = byUser;
  let el = box();
  if (!el) {
    el = document.createElement("div");
    el.id = "morning"; el.className = "mo";
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Утро");
    el.addEventListener("click", onClick);
    el.addEventListener("submit", onSubmit);
    el.addEventListener("input", (ev) => { if (ev.target.id === "mo-t") M.draft = ev.target.value; if (ev.target.id === "mo-gt") M.gdraft = ev.target.value; });
    document.body.appendChild(el);
  }
  document.body.classList.add("mo-open");
  const root = document.getElementById("root");
  if (root) root.inert = true;
  paint();
  H.onChrome?.();
  if (musicOn() && !doneMap().music) markStep("music"); // плейлист уже играет — шаг пройден
}

function closeWindow() {
  stopRec(false);
  stopSpeak();
  M.open = false; M.confirm = false;
  box()?.remove();
  document.body.classList.remove("mo-open");
  const root = document.getElementById("root");
  if (root) root.inert = false;
  H.onChrome?.();
}

/** Закрыть утро: записать «пройдено» / «пропущено» (браузер сразу, сервер — если ответит; иначе допишем при следующей проверке). */
async function finish(how) {
  saveLocal({ status: how, synced: false });
  closeWindow();
  H.toast(how === "done" ? "Утро пройдено" : "Утро выключено на сегодня. Открыть снова — кнопка «Утро» вверху");
  try {
    const j = await H.api("owner-recovery", { action: "morning_close", how });
    if (j?.ok) { M.st = j; saveLocal({ synced: true }); }
  } catch { /* запишется при следующей проверке */ }
}

/** Проверка при запуске и при возвращении во вкладку: показать утро само, если пора. */
export async function checkMorning() {
  if (!H || M.loading) return;
  const local = localRec();
  // браузер не знает, что утро закрыто → блокируем сразу, не дожидаясь сервера
  if (!M.open && morningDue(Date.now(), null, local)) openMorning(false);
  M.loading = true;
  try {
    const j = await H.api("owner-recovery", { action: "morning_state" });
    M.st = j; M.err = null;
    const day = warsawNow().day;
    // закрыли утро без связи → дописать на сервер
    if (isClosed(local, day) && !isClosed(j.morning, day) && !local.synced) {
      H.api("owner-recovery", { action: "morning_close", how: local.status }).then((r) => { if (r?.ok) { M.st = r; saveLocal({ synced: true }); } }).catch(() => {});
    }
    // закрыто на другом устройстве → закрыть здесь молча
    if (M.open && isClosed(j.morning, day) && !M.userOpened) { saveLocal({ status: j.morning.status, synced: true }); closeWindow(); return; }
    if (!M.open && morningDue(Date.now(), j.morning, localRec())) openMorning(false);
  } catch (err) {
    if (err.message !== "no_session") M.err = err;
  } finally { M.loading = false; paint(); }
}

function paint() {
  const el = box();
  if (!el || !M.open) return;
  const focused = document.activeElement?.id === "mo-t", gFocused = document.activeElement?.id === "mo-gt";
  const done = doneMap(), left = stepsLeft(MORNING_STEPS, done), all = !left.length;
  const cur = left[0]?.id;
  const { day } = warsawNow();
  const dl = new Date(day + "T12:00:00Z").toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const n = MORNING_STEPS.length, k = n - left.length;
  const off = M.confirm
    ? `<div class="mo-confirm" role="alertdialog" aria-label="Выключить утро?"><span>Выключить утро? Запишу как ${all ? "пройденное" : "пропущенное"}.</span>
        <button class="btn2" data-mo="off-no">Остаться</button><button class="btn2 red" data-mo="off-yes">Выключить</button></div>`
    : `<button class="mo-off" data-mo="off">${I("x")}<span>Выключить утро</span></button>`;
  el.innerHTML = `<div class="mo-in">
    <header class="mo-h"><span class="mo-mk">${I("sun")}</span><div class="mo-ht"><h2>Утро</h2><div class="mo-sub">${e(dl)} · ${k} из ${n}</div></div>
      <span class="sp"></span>${off}</header>
    <p class="mo-note">Сначала утро — календарь и задачи откроются после.</p>
    ${M.err && !M.st ? `<div class="mo-alert" role="status">${I("unplug")}<span>${H.errText(M.err)} Отметки сохранятся в браузере.</span></div>` : ""}
    <ol class="mo-steps">${MORNING_STEPS.map((s, i) => {
      const ok = !!done[s.id];
      return `<li class="mo-step${ok ? " done" : ""}${s.id === cur ? " cur" : ""}">
        <div class="mo-sh"><span class="mo-n">${ok ? I("check") : i + 1}</span><span class="mo-si">${I(s.icon)}</span><h3>${e(s.title)}</h3></div>
        <div class="mo-hint">${e(s.hint)}</div><div class="mo-sb">${s.render()}</div></li>`;
    }).join("")}</ol>
    ${all ? `<div class="mo-end"><button class="mo-btn pri big" data-mo="finish">${I("check")}Утро пройдено — к делам</button></div>` : ""}
  </div>`;
  if (gFocused) document.getElementById("mo-gt")?.focus();
  else if (focused || (M.text && !M.rec)) document.getElementById("mo-t")?.focus();
}

function onClick(ev) {
  const t = ev.target.closest("[data-mo]");
  if (!t) return;
  const d = t.dataset.mo;
  switch (d) {
    case "music":
      playMorningMusic({ I: H.I, onChange: () => { H.onChrome?.(); paint(); } });
      markStep("music");
      break;
    case "rec": startRec(t.dataset.topic || null); break;
    case "rec-guide": startRec(null, "guide"); break;
    case "guide-say": speakGuide(); break;
    case "guide-stop": stopSpeak(); paint(); break;
    case "guide-read": markStep("guide"); break;
    case "rec-stop": stopRec(true); break;
    case "rec-cancel": stopRec(false); break;
    case "text": M.text = !M.text; paint(); break;
    case "off": M.confirm = true; paint(); el("off-no")?.focus(); break;
    case "off-no": M.confirm = false; paint(); break;
    case "off-yes": finish(closeStatus(MORNING_STEPS, doneMap())); break;
    case "finish": finish("done"); break;
  }
}
const el = (mo) => box()?.querySelector(`[data-mo="${mo}"]`);
function onSubmit(ev) {
  if (ev.target.id === "mo-gf") {
    ev.preventDefault();
    const n = document.getElementById("mo-gt")?.value.trim();
    if (n) sendNote({ action: "morning_step", step: "guide", text: n });
    return;
  }
  if (ev.target.id !== "mo-f") return;
  ev.preventDefault();
  const t = document.getElementById("mo-t")?.value.trim();
  if (t) sendSleep({ action: "morning_sleep", text: t });
}
