// CEOroom — диктовка голосом в любое поле ввода (поручение владельца 31.10: «на высшем уровне», и со Светланой).
// Кнопка микрофона появляется сама у каждого textarea и текстового input (кроме кодов входа, почты, чисел, дат; отказ —
// атрибут data-nodict). Свою кнопку можно поставить в разметке: <button type="button" data-dict-btn="<id поля>">.
//   нажал — пишет, нажал — стоп; держишь дольше 0,4 с — «рация»: отпустил — стоп. С клавиатуры: Option/Alt + пробел в поле
//   (так же: коротко — вкл/выкл, удержание — рация). Esc — отменить. Видно: полоса снизу — волна, время, сколько кусков в работе.
//   Текст вставляется в поле на место курсора кусками по ходу диктовки — его можно поправить перед отправкой.
//   Пауза запись не обрывает: длинная диктовка режется на куски по паузам (dictate-logic.js), куски уходят по очереди
//   в owner-transcribe mode=dictate (gpt-transcribe, словарь компании, пунктуация); сбой — повтор, потом «Повторить» на полосе.
// Микрофон — только по нажатию: ушёл со страницы / свернул — запись останавливается (то, что успел сказать, распознаётся).
// Расход — ai_usage (owner-transcribe, через aiFetch).

import {
  audioName, contextTail, CUT_MAX_MS, eligible, fmtTime, HOLD_MS, IDLE_STOP_MS, insertText, MAX_TOTAL_MS, overLimit, pickMime, RETRIES, rmsOf,
  shouldCut, VOICE_RMS, worthSending,
} from "./dictate-logic.js";

let H = null;    // { api, I, toast }
let R = null;    // текущая запись
let seq = 0;     // для полей без id
const STEP_MS = 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Подключить диктовку ко всему приложению (один раз, из app.js). */
export function initDictate(helpers) {
  if (H) { H = helpers; return; } // повторный запуск приложения — слушатели уже есть
  H = helpers;
  let queued = false;
  const scan = () => { queued = false; attachAll(document); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan); } })
    .observe(document.body, { childList: true, subtree: true });
  scan();
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("keyup", onKeyUp, true);
  document.addEventListener("input", (e) => { if (e.target?.matches?.("textarea[data-grow]")) grow(e.target); }, true);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && R) stop("свернул приложение"); });
  window.addEventListener("pagehide", () => { if (R) stop(); });
  window.visualViewport?.addEventListener("resize", placeBar);
  window.visualViewport?.addEventListener("scroll", placeBar);
}

export const dictating = () => !!R;

// ── кнопки у полей ──
function attrsOf(el) {
  return { tag: el.tagName, type: el.getAttribute("type"), inputmode: el.getAttribute("inputmode"), autocomplete: el.getAttribute("autocomplete"),
    nodict: el.hasAttribute("data-nodict"), readonly: el.readOnly, disabled: el.disabled, cls: el.className };
}
function attachAll(root) {
  root.querySelectorAll("button[data-dict-btn]:not([data-dict-on])").forEach((b) => {
    const el = document.getElementById(b.dataset.dictBtn);
    if (el) { el.dataset.dictOn = "1"; bindBtn(b, el); }
  });
  root.querySelectorAll("textarea:not([data-dict-on]),input:not([data-dict-on])").forEach((el) => {
    if (!eligible(attrsOf(el))) return;
    el.dataset.dictOn = "1";
    if (!el.id) el.id = "dict-f" + (++seq);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "dict-btn";
    b.dataset.dictBtn = el.id;
    const parent = el.parentElement;
    const cs = parent ? getComputedStyle(parent) : null;
    if (cs && cs.display.includes("flex") && !cs.flexDirection.startsWith("column")) {
      el.after(b); // в строке с полем (поле «Написать Claude», «Спросить», быстрое добавление)
    } else if (parent) { // поверх поля, в правом нижнем углу
      b.classList.add("ov");
      if (cs.position === "static") parent.classList.add("dict-host");
      el.classList.add("dict-pad");
      el.after(b);
      const place = () => { b.style.top = (el.offsetTop + el.offsetHeight - 34) + "px"; b.style.left = (el.offsetLeft + el.offsetWidth - 34) + "px"; };
      place();
      if (window.ResizeObserver) new ResizeObserver(place).observe(el);
    }
    bindBtn(b, el);
  });
  // запись идёт, а поле перерисовали (новый элемент с тем же id) — кнопка снова «стоп», хвост текста — туда
  if (R) {
    const el = document.getElementById(R.fieldId);
    if (el && el !== R.el) { R.el = el; if (R.lost) { const t = R.lost; R.lost = ""; put(R, t); } }
    paintBtns();
  }
}
function bindBtn(b, el) {
  const id = el.id;
  b.setAttribute("aria-label", "Диктовать голосом");
  b.title = "Диктовать: нажми — говори — нажми ещё раз. Удержание — пока держишь. Option/Alt + пробел";
  b.innerHTML = H.I("mic");
  b.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); // фокус и клавиатура остаются в поле
    b.setPointerCapture?.(e.pointerId);
    press(id, "btn");
  };
  b.onpointerup = () => release("btn");
  b.onpointercancel = () => release("btn");
  b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); };
  b.onkeydown = (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); press(id, "key"); } };
  b.onkeyup = (e) => { if (e.key === "Enter" || e.key === " ") release("key"); };
  if (R && R.fieldId === id) paintBtns();
}

// ── нажатия: переключатель или «рация» ──
let pressAt = 0, pressSrc = "", wasOn = false;
function press(fieldId, src) {
  pressAt = Date.now(); pressSrc = src; wasOn = !!R;
  if (R && R.fieldId === fieldId) return;     // стоп — на отпускании (если это не удержание)
  if (R) stop();                               // другое поле — закончить прежнее
  start(fieldId);
}
function release(src) {
  if (!pressSrc || src !== pressSrc) return;
  const held = Date.now() - pressAt;
  pressSrc = "";
  if (!R) return;
  if (wasOn) stop();                           // была запись — нажатие её останавливает
  else if (held >= HOLD_MS) stop();            // держал — «рация»: отпустил — стоп
}
function onKeyDown(e) {
  if (R && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); return; }
  if (e.code !== "Space" || !e.altKey || e.metaKey || e.ctrlKey) return;
  const el = e.target;
  if (!el?.dataset?.dictOn) return;
  e.preventDefault(); e.stopPropagation(); // Option+пробел на Маке печатает неразрывный пробел
  if (e.repeat) return;
  if (!el.id) el.id = "dict-f" + (++seq);
  press(el.id, "kbd");
}
function onKeyUp(e) {
  if (pressSrc === "kbd" && (e.code === "Space" || e.key === "Alt")) release("kbd");
}

// ── запись ──
async function start(fieldId) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return H.toast("Браузер не умеет записывать голос.");
  const el = document.getElementById(fieldId);
  if (!el) return;
  const me = {
    fieldId, el, t0: Date.now(), lastVoice: Date.now(), quiet: 0, levels: [], queue: [], failed: [],
    busy: false, stopping: false, lost: "", orig: el.value, lastValue: el.value,
    pos: document.activeElement === el && Number.isInteger(el.selectionEnd) ? el.selectionEnd : el.value.length,
  };
  R = me;
  paintBtns(); showBar();
  // AudioContext — сейчас, в жесте нажатия: Safari иначе держит его «suspended» и уровень всегда 0
  try { const AC = window.AudioContext || window.webkitAudioContext; me.ctx = new AC(); me.ctx.resume?.().catch(() => {}); } catch { me.ctx = null; }
  try {
    me.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch { if (R === me) { R = null; paintBtns(); hideBar(); } return H.toast("Нет доступа к микрофону."); }
  if (R !== me || me.stopping) { me.stream.getTracks().forEach((t) => t.stop()); me.ctx?.close?.().catch(() => {}); return; }
  // уровень звука: волна на полосе и паузы для нарезки (нет AudioContext — режем по времени, шлём всё)
  try {
    if (!me.ctx) throw new Error("no_ctx");
    const src = me.ctx.createMediaStreamSource(me.stream);
    me.an = me.ctx.createAnalyser(); me.an.fftSize = 1024;
    src.connect(me.an);
    me.buf = new Uint8Array(me.an.fftSize);
  } catch { me.an = null; }
  me.mime = pickMime((m) => MediaRecorder.isTypeSupported?.(m));
  me.rec = recorder(me);
  me.timer = setInterval(() => step(me), STEP_MS);
  paintBar();
}

/** Новый MediaRecorder на тот же поток: каждый кусок — самостоятельный файл. */
function recorder(me) {
  const mr = new MediaRecorder(me.stream, me.mime ? { mimeType: me.mime } : undefined);
  const chunks = [], seg = { t0: Date.now(), voiced: me.an ? 0 : null };
  mr.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  mr.onstop = () => {
    const ms = Date.now() - seg.t0;
    if (chunks.length && worthSending(seg.voiced)) {
      me.queue.push({ blob: new Blob(chunks, { type: mr.mimeType || me.mime || "audio/webm" }), sec: ms / 1000, tries: 0 });

      pump(me);
    } else maybeFinish(me);
  };
  mr.seg = seg;
  mr.start(1000);
  return mr;
}

function step(me) {
  if (R !== me || me.stopping) return;
  const now = Date.now();
  let level = 0;
  if (me.an) {
    me.an.getByteTimeDomainData(me.buf);
    level = rmsOf(me.buf);
    me.maxLevel = Math.max(me.maxLevel || 0, level);
    if (!me.maxLevel && now - me.t0 > 2500) { me.an = null; me.rec.seg.voiced = null; } // анализатор «глухой» — режем по времени, шлём всё
    if (level >= VOICE_RMS) { me.quiet = 0; me.lastVoice = now; if (me.rec.seg.voiced != null) me.rec.seg.voiced += STEP_MS; }
    else me.quiet += STEP_MS;
  }
  me.levels.push(level); if (me.levels.length > 64) me.levels.shift();
  const segMs = now - me.rec.seg.t0;
  if (!me.rotating && (me.an ? shouldCut({ segMs, quietMs: me.quiet }) : segMs >= CUT_MAX_MS)) {
    const old = me.rec;
    let next = null;
    try { next = recorder(me); } catch { next = null; } // новый кусок пишется уже сейчас — без дыры
    if (next) { me.rec = next; old.stop(); }
    else { // браузер не дал второй рекордер на тот же поток — по очереди (режем на паузе, слов не теряем)
      me.rotating = true;
      old.addEventListener("stop", () => {
        me.rotating = false;
        if (R === me && !me.stopping) { try { me.rec = recorder(me); } catch { stop("микрофон не перезапустился"); } }
      }, { once: true });
      old.stop();
    }
  }
  if (now - me.t0 > MAX_TOTAL_MS) { stop("30 минут — потолок одной диктовки"); return; }
  if (me.an && now - me.lastVoice > IDLE_STOP_MS) { stop("тишина 4 минуты"); return; }
  paintBar();
}

/** Остановить запись: последний кусок распознаётся, потом полоса закрывается. */
export function stop(why = "") {
  const me = R; if (!me || me.stopping) return;
  me.stopping = true; me.why = why;
  clearInterval(me.timer);
  try { if (me.rec && me.rec.state !== "inactive") me.rec.stop(); } catch { /* уже остановлен */ }
  me.stream?.getTracks().forEach((t) => t.stop());
  me.ctx?.close?.().catch(() => {});
  paintBtns(); paintBar();
  if (!me.rec) { R = null; hideBar(); paintBtns(); return; }
  maybeFinish(me);
}

/** Отменить: запись и всё, что в очереди, выбросить; поле вернуть как было (если он сам его не правил). */
export function cancel() {
  const me = R; if (!me) return;
  me.cancelled = true;
  stop();
  me.queue.length = 0; me.failed.length = 0;
  const el = fieldOf(me);
  if (el && el.value === me.lastValue) { el.value = me.orig; el.dispatchEvent(new Event("input", { bubbles: true })); }
  R = null; hideBar(); paintBtns();
}

/** Очередь кусков — по одному, по порядку (каждому — хвост уже продиктованного как подсказка). */
async function pump(me) {
  if (me.busy || me.cancelled) return;
  me.busy = true;
  while (me.queue.length && !me.cancelled) {
    const seg = me.queue[0];
    paintBar();
    try {
      const fd = new FormData();
      fd.append("file", seg.blob, audioName(seg.blob.type));
      fd.append("mode", "dictate");
      fd.append("sec", String(Math.round(seg.sec * 10) / 10));
      const ctx = contextTail((fieldOf(me)?.value ?? me.lastValue).slice(0, me.pos));
      if (ctx) fd.append("context", ctx);
      const j = await H.api("owner-transcribe", fd);
      if (me.cancelled) break;
      me.queue.shift();
      if (j.text) put(me, j.text);
    } catch (e) {
      if (me.cancelled) break;
      seg.tries++;
      const hard = ["forbidden", "rate_limited", "bad_format", "too_large"].includes(e?.message);
      if (hard || seg.tries >= RETRIES) {
        me.queue.shift(); me.failed.push(seg);
        if (e?.message === "rate_limited") me.err = "Суточный потолок расшифровки.";
        else if (e?.message === "forbidden") me.err = "Нет доступа: войди заново.";
        else me.err = "Кусок не распознан — запись сохранена, нажми «Повторить».";
      } else await sleep(1500 * seg.tries);
    }
  }
  me.busy = false;
  paintBar();
  maybeFinish(me);
}
function retry() {
  const me = R; if (!me || !me.failed.length) return;
  me.queue.push(...me.failed.map((s) => ({ ...s, tries: 0 }))); me.failed.length = 0; me.err = "";
  pump(me);
}

/** Всё распознано и запись остановлена → закрыть полосу. С ошибками — полоса остаётся с «Повторить». */
function maybeFinish(me) {
  if (R !== me || !me.stopping || me.busy || me.queue.length || (me.rec && me.rec.state !== "inactive")) return;
  if (me.failed.length) { paintBar(); return; }
  if (me.lost) { // поле так и не вернулось на экран — текст не теряем
    try { localStorage.setItem("ceoroom.dictation.last", me.lost); } catch { /* хранилище запрещено */ }
    H.toast("Поле закрылось — продиктованное сохранено: " + me.lost.slice(0, 80) + (me.lost.length > 80 ? "…" : ""));
  } else if (me.why) H.toast("Диктовка остановлена: " + me.why);
  const el = fieldOf(me);
  if (el && overLimit(el.value, el.maxLength)) H.toast(`Текст длиннее ${el.maxLength} знаков — отправь частями.`);
  R = null; hideBar(); paintBtns();
}

function fieldOf(me) {
  if (me.el?.isConnected) return me.el;
  const el = document.getElementById(me.fieldId);
  if (el) me.el = el;
  return el;
}
/** Вставить кусок текста в поле (на место курсора, с пробелами); поле перерисовали — в новое; нет поля — копим. */
function put(me, text) {
  const el = fieldOf(me);
  if (!el) { me.lost = (me.lost ? me.lost + " " : "") + text; return; }
  const cur = el.value;
  let pos = me.pos;
  if (cur !== me.lastValue) pos = document.activeElement === el && Number.isInteger(el.selectionEnd) ? el.selectionEnd : cur.length; // он правил сам
  const r = insertText(cur, pos, pos, text);
  el.value = r.value; me.pos = r.caret; me.lastValue = r.value;
  if (document.activeElement === el) { try { el.setSelectionRange(r.caret, r.caret); } catch { /* input без выделения */ } }
  el.dispatchEvent(new Event("input", { bubbles: true })); // черновики и высота поля в приложении
  if (el.matches("textarea[data-grow]")) grow(el);
}
function grow(el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, Math.round(window.innerHeight * 0.4)) + "px"; }

// ── экран ──
function paintBtns() {
  document.querySelectorAll("button[data-dict-btn]").forEach((b) => {
    const on = !!R && b.dataset.dictBtn === R.fieldId;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
    b.setAttribute("aria-label", on ? "Остановить диктовку" : "Диктовать голосом");
    const want = on ? "stop" : "mic";
    if (b.dataset.icon !== want) { b.innerHTML = H.I(want); b.dataset.icon = want; }
  });
}
function showBar() {
  let bar = document.getElementById("dict-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "dict-bar"; bar.className = "dict-bar"; bar.setAttribute("role", "status");
    bar.innerHTML = `<span class="dict-dot"></span><canvas class="dict-wave" width="192" height="32" aria-hidden="true"></canvas>
      <span class="dict-time">0:00</span><span class="dict-st" aria-live="polite"></span>
      <button type="button" class="dict-x" data-dict="retry" hidden>${H.I("undo")}<span>Повторить</span></button>
      <button type="button" class="dict-x" data-dict="cancel" aria-label="Отменить диктовку">${H.I("x")}</button>
      <button type="button" class="dict-stop" data-dict="stop">${H.I("stop")}<span>Готово</span></button>`;
    bar.onpointerdown = (e) => { if (e.target.closest("button")) e.preventDefault(); }; // поле не теряет фокус
    bar.onclick = (e) => {
      e.stopPropagation();
      const a = e.target.closest("[data-dict]")?.dataset.dict;
      if (a === "stop") { if (R?.stopping) { if (R.failed.length) cancelKeep(); } else stop(); }
      else if (a === "cancel") cancel();
      else if (a === "retry") retry();
    };
    document.body.appendChild(bar);
  }
  bar.hidden = false; placeBar(); paintBar();
}
/** Закрыть полосу, оставив вставленное (нераспознанные куски — выбросить; он видел «Повторить» и решил закрыть). */
function cancelKeep() { const me = R; if (!me) return; me.failed.length = 0; me.why = ""; maybeFinish(me); }
function hideBar() { const bar = document.getElementById("dict-bar"); if (bar) bar.hidden = true; }
/** На телефоне с открытой клавиатурой полоса — над клавиатурой (visualViewport). */
function placeBar() {
  const bar = document.getElementById("dict-bar"), vv = window.visualViewport;
  if (!bar || bar.hidden) return;
  const kb = vv ? Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)) : 0;
  bar.style.bottom = `calc(${kb}px + 12px + env(safe-area-inset-bottom, 0px))`;
}
function paintBar() {
  const me = R, bar = document.getElementById("dict-bar");
  if (!me || !bar) return;
  const rec = !me.stopping, wait = me.queue.length + (me.rec && me.rec.state !== "inactive" && me.stopping ? 1 : 0);
  bar.classList.toggle("rec", rec);
  bar.querySelector(".dict-time").textContent = fmtTime((me.stopping ? me.stopAt || (me.stopAt = Date.now()) : Date.now()) - me.t0);
  bar.querySelector(".dict-st").textContent = me.err
    ? me.err
    : rec ? (me.queue.length || me.busy ? `Пишу · распознаю ${me.queue.length || 1}` : me.stream ? "Пишу — говори, паузы не страшны" : "Включаю микрофон…")
      : wait || me.busy ? "Распознаю…" : "Готово";
  bar.querySelector('[data-dict="retry"]').hidden = !me.failed.length;
  const sb = bar.querySelector('[data-dict="stop"]');
  sb.querySelector("span").textContent = rec ? "Готово" : me.failed.length ? "Закрыть" : "Распознаю";
  sb.disabled = !rec && !me.failed.length;
  drawWave(bar.querySelector(".dict-wave"), me.levels, rec);
}
function drawWave(cv, levels, live) {
  const g = cv?.getContext?.("2d"); if (!g) return;
  const w = cv.width, h = cv.height, n = 32, bw = w / n;
  g.clearRect(0, 0, w, h);
  g.fillStyle = getComputedStyle(cv).color || "#888";
  const xs = levels.slice(-n);
  for (let i = 0; i < n; i++) {
    const v = xs[i - (n - xs.length)] ?? 0;
    const bh = Math.max(2, Math.min(h, (live ? Math.sqrt(v) * 2.6 : 0.08) * h));
    g.fillRect(i * bw + 1, (h - bh) / 2, Math.max(1, bw - 2), bh);
  }
}
