// CEOroom — агент «Восстановление»: колонка на столе (между «Личное» и «Люди»). Данные и ИИ — функция owner-recovery.
//  · чек-ин дня голосом: с 19:00, если сегодня ещё не рассказывал, — «Как прошёл день?» с большой кнопкой микрофона;
//    агент уточняет 1–2 вещи (сон, движение, нагрузка, что разгрузило, что выбило) — ответ тоже голосом;
//  · бриф по одному вопросу (текстом или голосом) → профиль в базе знаний;
//  · 3 предложения на неделю и 3 варианта выходных: «Беру» → личная задача со сроком, «Не то» → причина в профиль, «Другое» — замена;
//  · красная строка «Не работает: …», если источник сломался (тревога в Telegram — с сервера, раз в час).
// Только предложения и задачи владельцу: агент ничего не покупает, не записывает и никому не пишет.
// Голос — запись в браузере (как «Спросить»), расшифровка whisper-1 на сервере.

/** Имя по умолчанию; настоящее приходит с сервера (owner-recovery/logic.ts AGENT_NAME). */
export const RECOVERY_NAME = "Восстановление";
const WD = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const MON = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const STYLE = { active: "Активные", calm: "Спокойные", people: "С близкими" };

/** «Найти рядом»: поиск типа места в Google Картах (без выдуманных адресов). */
export function mapsUrl(search) {
  const q = String(search || "").trim();
  if (!q) return null;
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(/krak/i.test(q) ? q : q + " Kraków");
}
export const dayShort = (d) => { const t = new Date(d + "T12:00:00Z"); return `${WD[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}`; };
export function whenLabel(w) {
  if (!w?.day) return "";
  const m = Number(w.minutes) || 0, dur = m >= 60 ? `${Math.floor(m / 60)} ч${m % 60 ? " " + (m % 60) + " мин" : ""}` : `${m} мин`;
  return `${dayShort(w.day)} · ${w.start} · ${dur}`;
}
/** Сколько ждёт его внимания (для счётчика в боковой панели). */
export function pendingCount(st) {
  if (!st) return 0;
  const open = (p) => (p?.items || []).filter((x) => !x.decision).length;
  return (st.checkin?.due ? 1 : 0) + (st.checkin?.questions?.length || 0) + (st.brief?.q ? 1 : 0) + open(st.week) + open(st.weekend) +
    (st.health || []).filter((h) => h.level === "broken" || h.level === "stale").length;
}

const R = { st: null, err: null, busy: null, draft: "", ck: "", ckText: false, rejecting: null, reason: "", rec: null, heard: null };
let H = null; // { api, I, esc, toast, repaint, onTask }

export function initRecovery(h) { H = h; }
export const recoveryName = () => R.st?.name || RECOVERY_NAME;
export const recoveryPending = () => pendingCount(R.st);
/**
 * Восстановление в процентах для «Пункта управления»: среднее оценок сегодняшнего чек-ина (сон, энергия, 6 − стресс; 1–5) → 20–100 %.
 * Нет чек-ина или оценок — null (экран пишет «нет чек-ина», без выдумки).
 */
export function scoreOf(c) {
  const v = [c?.sleep, c?.energy, Number.isFinite(c?.stress) ? 6 - c.stress : null].filter((x) => Number.isFinite(x) && x >= 1 && x <= 5);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length / 5) * 100) : null;
}
export const recoveryScore = () => scoreOf(R.st?.checkin?.today);

async function call(body, busy) {
  R.busy = busy; R.err = null; H.repaint();
  try {
    const j = await H.api("owner-recovery", body);
    if (j.status === "no_speech") { H.toast("Не разобрал голос — попробуй ещё раз."); return null; }
    if (j.ok && j.today) R.st = j;
    return j;
  } catch (e) {
    if (e.message === "no_session") return null;
    const m = { daily_limit: "Лимит ИИ на сегодня исчерпан — завтра снова.", no_free_time: "На неделе нет свободных окон в календаре." }[e.message];
    if (m) H.toast(m); else R.err = e;
    return null;
  } finally { R.busy = null; H.repaint(); }
}
export function loadRecovery() { return call({ action: "state" }, R.st ? null : "load"); }

// ── голос: запись в браузере → owner-recovery (answer / checkin) ──
async function startRec(mode, topic = null) {
  if (R.rec) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return H.toast("Браузер не умеет записывать голос.");
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return H.toast("Нет доступа к микрофону."); }
  const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported?.(m)) || "";
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [], t0 = Date.now();
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  R.rec = { mode, topic, mr, stream, send: true, timer: setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000), el = document.getElementById("rc-rect");
    if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    if (s >= 300) stopRecoveryRec(true);
  }, 250) };
  mr.onstop = () => {
    const rec = R.rec; if (!rec) return;
    clearInterval(rec.timer); rec.stream.getTracks().forEach((t) => t.stop());
    R.rec = null; H.repaint();
    if (!rec.send || !chunks.length) return;
    const type = mr.mimeType || mime || "audio/webm";
    const fd = new FormData();
    fd.append("action", rec.mode);
    if (rec.mode === "answer") fd.append("code", R.st?.brief?.q?.code || "");
    if (rec.topic) fd.append("topic", rec.topic);
    fd.append("audio", new Blob(chunks, { type }), "voice." + (type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm"));
    send(rec.mode, fd);
  };
  mr.start(250);
  H.repaint();
}
export function stopRecoveryRec(sendIt) {
  const r = R.rec; if (!r) return;
  r.send = sendIt;
  if (r.mr.state !== "inactive") r.mr.stop(); else r.mr.onstop();
}
async function send(mode, body) {
  const j = await call(body, mode);
  if (!j) return false;
  if (mode === "answer") { R.draft = ""; H.toast("Записал в профиль"); }
  if (mode === "checkin") { R.ck = ""; R.ckText = false; R.heard = j.heard || null; H.toast(j.summary_ok === false ? "Рассказ сохранён, выжимка позже" : "Записал день"); }
  return true;
}

// ── разметка ──
const e = (s) => H.esc(s);
const I = (n) => H.I(n);
function recLine() {
  return `<div class="rc-recl"><i></i>Запись <span id="rc-rect">0:00</span><span class="sp"></span>
    <button type="button" class="rbtn" data-rc="rec-cancel" aria-label="Отменить запись">${I("x")}</button>
    <button type="button" class="rbtn rec" data-rc="rec-stop" aria-label="Отправить запись">${I("stop")}</button></div>`;
}
const spin = (t) => `<div class="rc-wait"><span class="spin"></span> ${t}</div>`;

function healthHtml(st) {
  return (st.health || []).map((h) => h.level === "reminder"
    ? `<div class="rc-soft">${I("clock")}<span>${e(h.text)}</span></div>`
    : `<div class="rc-alert" role="alert">${I("unplug")}<span>${e(h.text)}</span>
       <button class="chipbtn" data-rc="retry" data-src="${e(h.source)}" data-kind="${e(h.kind || "")}">${h.action === "reconnect" ? "Переподключить" : "Повторить"}</button></div>`).join("");
}

function scores(c) {
  const x = [["Сон", c.sleep], ["Энергия", c.energy], ["Стресс", c.stress]].filter(([, v]) => v);
  return x.length ? `<div class="tc-m">${x.map(([k, v]) => `<span class="tm lbl">${k} ${v}/5</span>`).join("")}</div>` : "";
}
function checkinHtml(st) {
  const c = st.checkin || {}, today = c.today;
  if (R.rec?.mode === "checkin") return `<div class="rc-sec rc-ck">${R.rec.topic ? `<div class="rc-q">${e((c.questions || []).find((q) => q.topic === R.rec.topic)?.q || "")}</div>` : `<div class="rc-big">Как прошёл день?</div>`}${recLine()}</div>`;
  if (R.busy === "checkin") return `<div class="rc-sec rc-ck">${spin("Слушаю и записываю…")}</div>`;
  const text = R.ckText ? `<form class="rc-f" id="rc-ckf"><textarea id="rc-ck" rows="3" maxlength="8000" placeholder="Как прошёл день: сон, движение, что разгрузило, что выбило">${e(R.ck)}</textarea>
    <div class="rc-row"><span class="sp"></span><button type="button" class="btn2" data-rc="ck-text">Отмена</button><button class="btn2 red">Записать</button></div></form>` : "";
  if (c.due) {
    return `<div class="rc-sec rc-ck due"><div class="rc-big">Как прошёл день?</div>
      <div class="rc-sub">Расскажи голосом: сон, движение, нагрузка, что разгрузило, что выбило.</div>
      <div class="rc-mic"><button class="rc-micbtn" data-rc="ck-rec" aria-label="Рассказать голосом">${I("mic")}</button></div>
      ${text || `<button class="rc-link" data-rc="ck-text">Написать текстом</button>`}</div>`;
  }
  if (!today) {
    return `<div class="rc-sec rc-ck"><div class="rc-row"><span class="rc-lbl">${I("voice")}День ещё не рассказан</span><span class="sp"></span>
      <button class="chipbtn" data-rc="ck-rec">${I("mic")}Рассказать</button></div>${text}</div>`;
  }
  const qs = (c.questions || []).map((q) => `<div class="rc-fu"><span>${e(q.q)}</span><button class="rbtn sm" data-rc="ck-rec" data-topic="${e(q.topic)}" aria-label="Ответить голосом">${I("mic")}</button></div>`).join("");
  return `<div class="rc-sec rc-ck"><div class="rc-h">${I("voice")}Сегодня<span class="n">${today.parts > 1 ? today.parts + " рассказа" : ""}</span>
      <button class="ib sm" data-rc="ck-rec" aria-label="Дописать голосом" title="Дописать голосом">${I("mic")}</button></div>
    <div class="rc-why">${e(today.summary || "Рассказ сохранён, выжимка будет позже.")}</div>${scores(today)}${qs}${text}</div>`;
}

function briefHtml(st) {
  const b = st.brief;
  if (!b?.q) return "";
  if (R.rec?.mode === "answer") return `<div class="rc-sec"><div class="rc-h">${I("note")}Бриф<span class="n">${b.done + 1} из ${b.total}</span></div><div class="rc-q">${e(b.q.text)}</div>${recLine()}</div>`;
  return `<div class="rc-sec"><div class="rc-h">${I("note")}Бриф<span class="n">${b.done + 1} из ${b.total}</span></div>
    <div class="rc-q">${e(b.q.text)}</div>
    ${R.busy === "answer" ? spin("Записываю…") : `<form class="rc-f" id="rc-brief"><textarea id="rc-a" rows="2" maxlength="2000" placeholder="Коротко, своими словами">${e(R.draft)}</textarea>
    <div class="rc-row"><button type="button" class="rbtn sm" data-rc="br-rec" aria-label="Ответить голосом">${I("mic")}</button><span class="sp"></span>
      <button type="button" class="btn2" data-rc="skip">Пропустить</button><button class="btn2 red">Ответить</button></div></form>`}</div>`;
}

function acts(kind, it) {
  const key = kind + ":" + it.id;
  if (it.decision === "take") return `<div class="rc-done">${I("check")}В задачах — колонка «Личное»</div>`;
  if (it.decision === "reject") return `<div class="rc-done g">${I("x")}Не то${it.reason ? ": " + e(it.reason) : ""}</div>`;
  if (R.busy === key) return spin("Минуту…");
  if (R.rejecting === key) {
    return `<form class="rc-f" id="rc-rej" data-k="${e(kind)}" data-id="${e(it.id)}"><input id="rc-r" maxlength="500" placeholder="Почему не то? (коротко)" value="${e(R.reason)}" autocomplete="off">
      <div class="rc-row"><span class="sp"></span><button type="button" class="btn2" data-rc="rej-cancel">Отмена</button><button class="btn2 red">Сохранить</button></div></form>`;
  }
  return `<div class="rc-acts"><button class="chipbtn pri" data-rc="take" data-k="${kind}" data-id="${e(it.id)}">${I("check")}Беру</button>
    <button class="chipbtn" data-rc="reject" data-k="${kind}" data-id="${e(it.id)}">${I("x")}Не то</button>
    <button class="chipbtn" data-rc="other" data-k="${kind}" data-id="${e(it.id)}">${I("shuffle")}Другое</button></div>`;
}
const mapLink = (s) => { const u = mapsUrl(s); return u ? `<a class="rc-map" href="${e(u)}" target="_blank" rel="noopener noreferrer">${I("pin")}Найти рядом</a>` : ""; };

function weekHtml(st) {
  const p = st.week;
  const head = `<div class="rc-h">${I("target")}На неделю${p ? `<button class="ib sm" data-rc="suggest" data-k="week" aria-label="Предложить заново" title="Предложить заново">${I("refresh")}</button>` : ""}</div>`;
  if (R.busy === "week") return `<div class="rc-sec">${head}${spin("Подбираю под твой календарь…")}</div>`;
  if (!p) return `<div class="rc-sec">${head}<button class="chipbtn pri" data-rc="suggest" data-k="week">${I("spark")}Предложить на неделю</button></div>`;
  return `<div class="rc-sec">${head}${p.items.map((it) => `<article class="rc-card${it.decision ? " decided" : ""}">
    <div class="rc-t">${e(it.what)}</div>
    <div class="tc-m"><span class="tm due week">${I("cal")}${e(whenLabel(it.when))}</span>${it.accountable ? `<span class="tm lbl">${I("users")}чужая ответственность</span>` : ""}</div>
    ${it.why ? `<div class="rc-why">${e(it.why)}</div>` : ""}<div class="rc-next">${I("right")}${e(it.next_step)}</div>
    ${it.decision ? "" : mapLink(it.search)}${acts("week", it)}</article>`).join("")}</div>`;
}

function weekendHtml(st) {
  const p = st.weekend, days = st.weekend_days || [];
  const label = days.length ? `${dayShort(days[0])} – ${dayShort(days[1])}` : "";
  const head = `<div class="rc-h">${I("sun")}Выходные<span class="n">${e(label)}</span>${p ? `<button class="ib sm" data-rc="suggest" data-k="weekend" aria-label="Спланировать заново" title="Спланировать заново">${I("refresh")}</button>` : ""}</div>`;
  if (R.busy === "weekend") return `<div class="rc-sec">${head}${spin("Собираю три варианта…")}</div>`;
  if (!p) return `<div class="rc-sec">${head}<button class="chipbtn" data-rc="suggest" data-k="weekend">${I("spark")}Спланировать выходные</button></div>`;
  return `<div class="rc-sec">${head}${p.items.map((it) => `<article class="rc-card${it.decision ? " decided" : ""}">
    <div class="tc-m"><span class="tm lbl">${I("tag")}${e(STYLE[it.style] || it.style)}</span></div><div class="rc-t">${e(it.title)}</div>
    <ul class="rc-plan">${it.plan.map((x) => `<li><b>${e(dayShort(x.day).split(" ")[0])}</b>${e(x.text)}</li>`).join("")}</ul>
    ${it.why ? `<div class="rc-why">${e(it.why)}</div>` : ""}<div class="rc-next">${I("right")}${e(it.next_step)}</div>
    ${it.decision ? "" : mapLink(it.search)}${acts("weekend", it)}</article>`).join("")}</div>`;
}

/**
 * Карточки колонки «Восстановление» Накопителя (app/nakopitel.js): что ждёт внимания — чек-ин, уточнения, бриф, план недели и
 * выходных, поломки источников. Нажатие на любую — окно задачи 9a (task-card.js extTask, ключ «r:<id>»): «Беру» / «Другое» для
 * плана, остальное — кнопкой в полную колонку (recoveryBody). st — состояние (по умолчанию текущее).
 * → [{ id, title, prio, ok?, bad?, due?, ring?, why?, next? }] | null (ещё не загружено).
 */
export function recoveryCards(st = R.st) {
  if (!st) return null;
  const out = [];
  for (const h of st.health || []) if (h.level === "broken" || h.level === "stale") out.push({ id: "h:" + (h.source || out.length), title: h.text, prio: "p2", bad: true });
  const c = st.checkin || {};
  if (c.due) out.push({ id: "ck", title: "Как прошёл день?", prio: "p2" });
  else if (!c.today) out.push({ id: "ck", title: "День ещё не рассказан", prio: "p3" });
  else out.push({ id: "ck", title: c.today.summary || "День рассказан", prio: "p4", ok: true });
  for (const q of c.questions || []) out.push({ id: "q:" + q.topic, title: q.q, prio: "p2" });
  if (st.brief?.q) out.push({ id: "brief", title: "Бриф: " + st.brief.q.text, prio: "p3", ring: [st.brief.done || 0, st.brief.total || 0] });
  const open = (p) => (p?.items || []).filter((x) => !x.decision);
  if (!st.week) out.push({ id: "week", title: "На неделю: предложить план", prio: "p3" });
  for (const it of open(st.week)) out.push({ id: "w:" + it.id, title: it.what, prio: "p3", due: it.when?.day || null, why: it.why || "", next: it.next_step || "" });
  if (!st.weekend) out.push({ id: "weekend", title: "Выходные: спланировать", prio: "p4" });
  for (const it of open(st.weekend)) out.push({ id: "e:" + it.id, title: it.title, prio: "p4", due: it.plan?.[0]?.day || null, why: it.why || "", next: it.next_step || "" });
  return out;
}

/** Тело колонки «Восстановление». */
export function recoveryBody() {
  if (!H) return "";
  if (!R.st) {
    if (R.err) return `<div class="bempty">${e(H.errText(R.err))} <button class="rc-link" data-rc="reload">Повторить</button></div>`;
    return `<div class="bempty"><span class="spin"></span> Загружаю…</div>`;
  }
  const st = R.st;
  return `<div class="rc">${R.err ? `<div class="rc-alert">${I("unplug")}<span>${e(H.errText(R.err))}</span><button class="chipbtn" data-rc="reload">Обновить</button></div>` : ""}
    ${healthHtml(st)}${checkinHtml(st)}${briefHtml(st)}${weekHtml(st)}${weekendHtml(st)}
    <div class="rc-foot">Только предложения: записаться и оплатить — сам. Мест с адресами не выдумываю — «Найти рядом» открывает карту.</div></div>`;
}

/** Формы колонки — после каждой перерисовки (черновики живут в R, чтобы перерисовка их не стирала). */
export function bindRecovery() {
  const a = document.getElementById("rc-a"), f = document.getElementById("rc-brief");
  if (a) a.oninput = () => { R.draft = a.value; };
  if (f) f.onsubmit = (ev) => { ev.preventDefault(); const t = a.value.trim(); if (t) send("answer", { action: "answer", code: R.st.brief.q.code, text: t }); };
  const ck = document.getElementById("rc-ck"), cf = document.getElementById("rc-ckf");
  if (ck) ck.oninput = () => { R.ck = ck.value; };
  if (cf) cf.onsubmit = (ev) => { ev.preventDefault(); const t = ck.value.trim(); if (t) send("checkin", { action: "checkin", text: t }); };
  const r = document.getElementById("rc-r"), rf = document.getElementById("rc-rej");
  if (r) { r.oninput = () => { R.reason = r.value; }; if (document.activeElement?.tagName !== "TEXTAREA") r.focus(); }
  if (rf) rf.onsubmit = (ev) => { ev.preventDefault(); decide(rf.dataset.k, rf.dataset.id, "reject", r.value.trim()); };
}

async function decide(kind, id, decision, reason = "") {
  const key = kind + ":" + id;
  R.rejecting = null; R.reason = "";
  const j = await call({ action: "decide", kind, id, decision, reason: reason || undefined }, key);
  if (!j) return;
  if (decision === "take" && j.task) { H.onTask(j.task); H.toast("В задачах: " + j.task.title); }
  if (decision === "reject") H.toast("Учту: больше такое не предложу");
}

/** Клик по кнопке колонки. true — обработано. */
export function recoveryClick(t) {
  const d = t.dataset;
  if (!d.rc) return false;
  switch (d.rc) {
    case "reload": loadRecovery(); break;
    case "ck-rec": startRec("checkin", d.topic || null); break;
    case "br-rec": startRec("answer"); break;
    case "rec-stop": stopRecoveryRec(true); break;
    case "rec-cancel": stopRecoveryRec(false); break;
    case "ck-text": R.ckText = !R.ckText; H.repaint(); document.getElementById("rc-ck")?.focus(); break;
    case "skip": call({ action: "skip", code: R.st.brief.q.code }, "answer"); break;
    case "suggest": call({ action: "suggest", kind: d.k }, d.k); break;
    case "take": decide(d.k, d.id, "take"); break;
    case "other": decide(d.k, d.id, "other"); break;
    case "reject": R.rejecting = d.k + ":" + d.id; R.reason = ""; H.repaint(); break;
    case "rej-cancel": R.rejecting = null; H.repaint(); break;
    case "retry":
      if (d.src === "checkin") startRec("checkin");
      else if (d.src === "llm") call({ action: "suggest", kind: d.kind === "weekend" ? "weekend" : "week" }, d.kind === "weekend" ? "weekend" : "week");
      else H.toast("Подключение этого источника появится отдельным шагом.");
      break;
  }
  return true;
}
