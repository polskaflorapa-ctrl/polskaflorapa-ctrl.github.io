// CEOroom — окно задачи изнутри, вид 9a «как Todoist» (01.11, рисунок утверждён владельцем:
// (закрытая папка)/redesign-apple/all/06-zadacha-todoist/mockup.html, task-dark.png, task-phone-dark.png).
// Открывается из Накопителя (data-card), с «Пункта управления», из агентов — та же точка openCard в app.js, адрес #task/<ключ>
// (app/route.js), после обновления страницы окно открывается снова.
// Слева: кружок «Готово» цвета приоритета, заголовок (app/task-title.js), «О задаче» — Что это / Что сделано / Что нужно от тебя
// (разбор описания — app/task-about.js aboutOf, тот же, что на экране фокуса), Почему / Готово, когда / Итог, Подзадачи (шаги),
// Файлы (документы из описания, «Открыть» — окно документа task-about.js), Комментарии, История (поручения), внизу поле
// «Сказать Светлане» (комментарий к задаче + диктовка dictate.js; сердце — живой разговор со Светланой про задачу).
// Справа: главная кнопка (В фокус N мин — помидор kanban.js / Взять / Готово / Вернуть / Принять), свойства — Колонка, Срок,
// Приоритет, Роль (выбор роли v3, home.js), Метки, Исполнитель, Участники (кто поставил, агент), внизу «Поручить агенту».
// «Ещё» (···) — остальные действия прежнего окна: Взять в работу / Вернуть в список / Готово / Ответить в системе / Все задачи человека.
// Вариант 9b (карточка агента) — не здесь: нужен сервер.
// 01.11 (владелец: «Почему не открывается сразу? Окно»): ЛЮБАЯ карточка Накопителя открывает это окно сразу, без промежуточных.
// Карточки без своей задачи — extTask: «Решить» (d:<id>, вопрос сотрудника: кто ждёт, сколько дней, «Отвечено» и «Открыть задачу»
// в шапке), поручение агенту (j:<id>), закупка Альбины (b:<id>), пункт «Восстановления» (r:<id>) — минимальное окно с тем, что есть.
// Логика без DOM (mainAction, moreActions, peopleOf, aboutRows, stepsList, taskCardHtml) — tests/task_card_test.ts. Вёрстка — app/task-card.css.

import { aboutOf, docName, richHtml, stepsOf } from "./task-about.js";
import { plainTitle, titleHtml } from "./task-title.js";

export const TK_ICONS = {
  cols: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  svheart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  ext: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3"/>',
  sublist: '<path d="M13 5h8"/><path d="M13 12h8"/><path d="M13 19h8"/><path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/>',
};

/** Приоритет словами (как на карточке Накопителя, nakopitel.js PRL). */
export const PRIO_NAME = { p1: "Высокий", p2: "Средний", p3: "Обычный", p4: "Без приоритета" };
const OWNER_WHO = { claude: "Claude", together: "Вместе" };
const first = (n) => String(n || "").replace(/\(.*?\)/g, "").trim().split(/\s+/)[0] || "";

/**
 * Главная кнопка справа (одна на окно). t — задача normTask (app.js): { key, src, id, stage, status, raw }.
 * o: { focusMin } — длительность помидора (kanban.prefs().work).
 * → { attr | href, icon, text, aside? }
 */
export function mainAction(t, o = {}) {
  const r = t.raw || {};
  if (t.src === "s") return r.status === "wait" ? { attr: `data-sacc="${t.id}"`, icon: "check", text: "Принять" } : { href: r.url || "", icon: "ext", text: "Ответить в системе" };
  if (t.stage === "done") return { attr: 'data-tact="reopen"', icon: "undo", text: "Вернуть" };
  if (t.src === "w" && r.work_id) return { attr: `data-focus="${r.work_id}"`, icon: "timer", text: "В фокус", aside: o.focusMin ? `${o.focusMin} мин` : "" };
  if (t.stage === "work") return { attr: 'data-tact="done"', icon: "check", text: "Готово" };
  return { attr: 'data-tact="work"', icon: "playc", text: "Взять" };
}

/** Остальные действия прежнего окна — в меню «Ещё». → [{ attr | href, icon, text }] */
export function moreActions(t, o = {}) {
  const r = t.raw || {}, main = mainAction(t, o), out = [];
  const has = (a) => main.attr === a;
  if (t.src === "s") {
    if (r.status === "wait" && r.url) out.push({ href: r.url, icon: "ext", text: "Ответить в системе" });
    out.push({ attr: `data-person="${r.assignee || "Без исполнителя"}"`, icon: "user", text: "Все задачи: " + (first(r.assignee) || "без исполнителя") });
    return out;
  }
  if (t.stage === "done") return out;
  if (t.stage === "work") out.push({ attr: 'data-tact="list"', icon: t.src === "w" ? "inbox" : "user", text: t.src === "w" ? "Вернуть в список" : "Вернуть в личное" });
  else if (!has('data-tact="work"')) out.push({ attr: 'data-tact="work"', icon: "playc", text: "Взять в работу" });
  if (!has('data-tact="done"')) out.push({ attr: 'data-tact="done"', icon: "check", text: "Готово" });
  return out;
}

/** Исполнитель и участники. o: { job: { id, name, waiting } | null }. → { doer: { name, kind }, people: [{ name, kind, attr?, n? }] } */
export function peopleOf(t, o = {}) {
  const r = t.raw || {};
  let doer;
  if (t.src === "s") doer = { name: first(r.assignee) || "Без исполнителя", kind: "user" };
  else if (t.src === "w" && OWNER_WHO[r.owner]) doer = { name: OWNER_WHO[r.owner], kind: r.owner === "claude" ? "bot" : "users" };
  else doer = { name: "Владимир", kind: "own" };
  const people = [];
  if (t.src === "s" && r.creator && first(r.creator) !== doer.name) people.push({ name: first(r.creator), kind: /владимир|vladimir/i.test(r.creator) ? "own" : "user", label: "Поставил" });
  if (o.job) people.push({ name: o.job.name, kind: "bot", attr: `data-agjob="${o.job.id}"`, n: o.job.waiting || 0, label: "Агент" });
  return { doer, people };
}

/** Шаги-подзадачи: поле steps (строки или { text, done }) или список в описании (task-about.js stepsOf). */
export function stepsList(t) {
  const raw = Array.isArray(t.steps) && t.steps.length ? t.steps : stepsOf({ detail: t.desc });
  return raw.map((s) => (typeof s === "string" ? { text: s, done: false } : { text: String(s?.text ?? s?.title ?? ""), done: !!(s?.done || s?.status === "done") })).filter((s) => s.text);
}

const LIST_LINE = /^\s*(?:[-*•–]|\d{1,2}[.)])\s+\S/;
const STEPS_HEAD = /^\s*(?:шаги|план|что сделать|подзадачи)\s*:\s*$/i;
/**
 * «О задаче» строками: [{ id, icon, label, text, aside? }] — вступление без подписи, Что это / Что сделано / Что нужно от тебя,
 * и прежние поля окна: Почему (why), Готово, когда (done_when поручения), Итог (done_note / result поручения).
 */
export function aboutRows(t) {
  const r = t.raw || {};
  // шаги из списка в описании показаны «Подзадачами» — в тексте разделов их не повторяем
  const fromDesc = !(Array.isArray(t.steps) && t.steps.length) && stepsOf({ detail: t.desc }).length > 0;
  const desc = fromDesc ? String(t.desc || "").split("\n").filter((l) => !LIST_LINE.test(l) && !STEPS_HEAD.test(l)).join("\n") : t.desc;
  const a = aboutOf({ title: t.title, detail: desc, comments: [] });
  if (fromDesc) a.docs = aboutOf({ title: t.title, detail: t.desc, comments: [] }).docs;
  const rows = [];
  if (a.full_title) rows.push({ id: "full", icon: "", label: "", text: a.full_title });
  if (a.intro) rows.push({ id: "intro", icon: "", label: "", text: a.intro });
  if (a.what) rows.push({ id: "what", icon: "helpc", label: "Что это", text: a.what });
  if (a.did) rows.push({ id: "did", icon: "checkc", label: "Что сделано", text: a.did, aside: a.did_at || "" });
  if (a.need) rows.push({ id: "need", icon: "user", label: "Что нужно от тебя", text: a.need });
  if (r.why) rows.push({ id: "why", icon: "info", label: "Почему", text: String(r.why) });
  if (t.src === "s" && r.done_when) rows.push({ id: "when", icon: "target", label: "Готово, когда", text: String(r.done_when) });
  if (t.src === "s" && (r.done_note || r.result)) rows.push({ id: "res", icon: "flag", label: "Итог", text: String(r.done_note || r.result) });
  return { rows, docs: a.docs };
}

// ── карточки Накопителя без своей задачи → то же окно 9a (ключ d: / j: / b: / r:) ──
/** Ключ окна, которое не задача: d — «Решить», j — поручение агенту, b — закупка Альбины, r — пункт «Восстановления». */
export const EXT_COL = Object.freeze({ d: "Решить", j: "Ждёт других", b: "Закупки", r: "Восстановление" });
export const isExtKey = (key) => /^[djbr]:./.test(String(key || ""));
const ea = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ddFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit" });
const ddmm = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? ddFmt.format(new Date(t)) : ""; };
const daysAgo = (iso, now) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86_400_000)) : null; };
const JOB_OPEN = (j) => !["done", "cancelled"].includes(j.status);
const REST_BTN = { ck: "Рассказать день", q: "Ответить", brief: "Ответить на бриф", week: "Предложить план", weekend: "Спланировать выходные", h: "Исправить" };

/**
 * Модель окна 9a для карточки без своей задачи — того же вида, что normTask (app.js), плюс ext:
 * { col, main, alt: [кнопки рядом с главной], more: [меню «Ещё»], props: [{ k, icon, text, late?, who?, prio?, attr? }], rows, hist, say }.
 * x — пункт источника: d — «Ждут тебя» (waiting.js), j — поручение (agents.js), b — albina.cards(), r — recoveryCards().
 * o: { now, agentName(key), statusName(status), taskKey (ключ задачи поручения, если она на столе), when(iso) → строка }.
 * @param {string} key @param {any} x @param {any} [o] @returns {any}
 */
export function extTask(key, x, o = {}) {
  const src = String(key)[0], id = String(key).slice(2), now = o.now ?? Date.now();
  /** @type {any} */
  const base = { key, src, id, raw: x, title: "", desc: "", comments: [], due: null, prio: "p3", stage: "list", status: "", labels: [], project: EXT_COL[src] || "", steps: [], late: false };
  /** @type {any} */
  const ext = { col: EXT_COL[src] || "", main: null, alt: [], more: [], props: [], rows: [], hist: [], say: "" };
  if (src === "d") { // «Решить»: вопрос / просьба сотрудника — бывшее окно «Решить» целиком здесь
    const tg = x.source === "tg", days = daysAgo(x.since, now), text = String(x.text || x.line || "").trim();
    base.title = x.title || x.line || text; base.prio = x.urgent ? "p1" : "p3";
    if (text) ext.rows.push({ id: "need", icon: "user", label: "Что нужно от тебя", text });
    ext.rows.push({ id: "wait", icon: "hourglass", label: "Ждёт", text: [first(x.who) || "—", days != null ? `${days} дн.` : "", x.since ? `с ${ddmm(x.since)}` : ""].filter(Boolean).join(" · "), aside: x.why || "" });
    ext.main = { attr: `data-nkhide="${ea(x.id)}"`, icon: "check", text: "Отвечено" };
    if (x.url) ext.alt.push({ href: x.url, icon: "ext", text: tg ? "Открыть чат" : "Открыть задачу" });
    ext.props.push({ k: "Ждёт", who: { name: first(x.who) || "—", kind: "user" } });
    if (days != null) ext.props.push({ k: "Сколько", icon: "hourglass", text: `${days} дн.${x.since ? " · с " + ddmm(x.since) : ""}`, late: days >= 5 });
    if (x.why) ext.props.push({ k: "Причина", icon: "info", text: x.why });
    ext.props.push({ k: "Где", icon: tg ? "msgsq" : "ext", text: tg ? "Telegram" : "Рабочая система" });
    ext.props.push({ k: "Приоритет", prio: base.prio });
    ext.say = (tg ? "Ответ — в Telegram («Открыть чат»)." : "Ответ — в рабочей системе («Открыть задачу»).") + " «Отвечено» убирает вопрос из «Решить».";
  } else if (src === "j") { // поручение агенту
    const open = JOB_OPEN(x), n = Number(x.waiting) || 0, name = o.agentName?.(x.agent) || x.agent || "Агент";
    base.title = x.title || x.task_title || "Поручение агенту"; base.stage = open ? "list" : "done"; base.status = x.status || "";
    base.prio = n ? "p2" : "p3"; ext.col = n ? "Проверить" : "Ждёт других";
    base.steps = (x.steps || []).map((s) => ({ text: String(s?.t ?? s?.text ?? ""), done: !!s?.done })).filter((s) => s.text);
    if (x.goal) ext.rows.push({ id: "goal", icon: "target", label: "Результат", text: String(x.goal) });
    if (n && open) ext.rows.push({ id: "need", icon: "user", label: "Что нужно от тебя", text: `Ответить агенту: ${n} — вопросы и черновики в окне агента.` });
    if ((x.criteria || []).length) ext.rows.push({ id: "when", icon: "flag", label: "Готово, когда", text: x.criteria.map((c) => "- " + c).join("\n") });
    if ((x.findings || []).length) ext.rows.push({ id: "found", icon: "search", label: "Что найдено", text: x.findings.map((f) => f.text).join("\n") });
    ext.hist = (x.log || []).slice(-12).map((l) => ({ when: o.when ? o.when(l.at) : String(l.at || ""), text: `${l.who || "Система"}: ${l.text || ""}` }));
    const job = `data-agjob="${ea(x.id)}"`, st = (s) => `data-tjob="${ea(x.id)}:${s}"`;
    if (!open) ext.main = { attr: st("working"), icon: "undo", text: "Вернуть в работу" };
    else if (n) ext.main = { attr: job, icon: "msgsq", text: "Ответить агенту" };
    else ext.main = { attr: st("done"), icon: "check", text: "Готово" };
    if (open) {
      ext.more.push(x.status === "paused" ? { attr: st("working"), icon: "play", text: "Продолжить" } : { attr: st("paused"), icon: "pause", text: "Пауза" });
      if (n) ext.more.push({ attr: st("done"), icon: "check", text: "Готово" });
    }
    if (ext.main.attr !== job) ext.more.push({ attr: job, icon: "bot", text: "Окно агента" });
    ext.props.push({ k: "Агент", who: { name, kind: "bot" } });
    ext.props.push({ k: "Статус", icon: "clock", text: o.statusName?.(x.status) || x.status || "" });
    if (n) ext.props.push({ k: "Ждёт тебя", icon: "hourglass", text: String(n), late: true });
    if (o.taskKey) ext.props.push({ k: "Задача", icon: "inbox", text: "Открыть", attr: `data-card="${ea(o.taskKey)}"` });
    ext.say = "Комментарий агенту — в окне агента (меню «Ещё»).";
  } else if (src === "b") { // закупка Альбины
    base.title = x.title || "Закупка"; base.stage = x.closed ? "done" : "list"; base.prio = x.fresh ? "p1" : "p3";
    if (x.goal) ext.rows.push({ id: "what", icon: "helpc", label: "Что это", text: String(x.goal) });
    if (x.fresh) ext.rows.push({ id: "need", icon: "user", label: "Что нужно от тебя", text: `Новых ответов: ${x.fresh} — посмотреть в закупке.` });
    if (x.demo) ext.rows.push({ id: "demo", icon: "info", label: "Пример", text: "Витрина Альбины ещё не подключена — это пример." });
    ext.main = { attr: `data-asc="${ea(x.id)}"`, icon: "box", text: "Открыть закупку" };
    ext.props.push({ k: "Исполнитель", who: { name: "Альбина", kind: "bot" } });
    ext.props.push({ k: "Статус", icon: "clock", text: x.closed ? "закрыта" : "идёт" });
    ext.props.push({ k: "Отправлено", icon: "mail", text: String(x.sent ?? 0) });
    ext.props.push({ k: "Ответили", icon: "msgsq", text: String(x.replied ?? 0) + (x.fresh ? ` · новых ${x.fresh}` : ""), late: !!x.fresh });
    if (x.price) ext.props.push({ k: "Лучшая цена", icon: "tag", text: String(x.price) });
    ext.say = "Письма фирмам, ответы и разговор с Альбиной — в окне закупки.";
  } else if (src === "r") { // пункт «Восстановления»
    base.title = x.title || "Восстановление"; base.prio = x.prio || "p3"; base.due = x.due || null; base.stage = x.ok ? "done" : "list";
    if (x.why) ext.rows.push({ id: "why", icon: "info", label: "Почему", text: String(x.why) });
    if (x.next) ext.rows.push({ id: "next", icon: "right", label: "Первый шаг", text: String(x.next) });
    if (x.ring) ext.rows.push({ id: "ring", icon: "target", label: "Бриф", text: `${x.ring[0]} из ${x.ring[1]}` });
    const all = { attr: 'data-nkopen="rest"', icon: "right", text: "Всё «Восстановление»" };
    const m = /^([we]):(.+)$/.exec(String(x.id || ""));
    if (m) {
      const k = m[1] === "w" ? "week" : "weekend", it = ea(m[2]);
      ext.main = { attr: `data-rc="take" data-k="${k}" data-id="${it}"`, icon: "check", text: "Беру" };
      ext.more.push({ attr: `data-rc="other" data-k="${k}" data-id="${it}"`, icon: "shuffle", text: "Другое" }, all);
    } else {
      const kind = String(x.id || "").split(":")[0];
      ext.main = { ...all, text: x.ok ? "Открыть «Восстановление»" : REST_BTN[kind] || "Открыть «Восстановление»" };
    }
    ext.props.push({ k: "Состояние", icon: x.bad ? "info" : "clock", text: x.bad ? "не получается" : x.ok ? "сделано" : "ждёт", late: !!x.bad });
    ext.say = "Голосом и подробно — во «Восстановлении».";
  }
  return { ...base, ext };
}

const WHO_IC = { own: "crown", bot: "bot", user: "user", users: "users" };
const whoKind = (who) => (/^(ты|владимир|вова|вован)$/i.test(String(who || "").trim()) ? "own" : /claude|агент|ии$/i.test(String(who || "")) ? "bot" : "user");

/**
 * Окно задачи целиком (содержимое #layer). t — normTask; c — контекст:
 * { I, esc, col: имя колонки, nav: { prev, next }, focusMin, role: { ref, name, icon, role, sug } | null, job, docs: { [path]: {title}|false } | null | "off",
 *   dueText(t) → строка срока, dueInput: bool (личная — можно менять срок), prioEdit: bool, draft, hist: [{ when, text }], dept }
 */
export function taskCardHtml(t, c) {
  const { I, esc } = c, r = t.raw || {}, ext = t.ext || null, ro = t.src === "s" || !!ext;
  const main = ext ? ext.main : mainAction(t, c), more = ext ? ext.more : moreActions(t, c);
  const btn = (x, cls) => x.href ? `<a class="${cls}" href="${esc(x.href)}" target="_blank" rel="noopener noreferrer">${I(x.icon)}<span>${esc(x.text)}</span>${x.aside ? `<span class="tk-as">${esc(x.aside)}</span>` : ""}</a>`
    : `<button type="button" class="${cls}" ${x.attr}>${I(x.icon)}<span>${esc(x.text)}</span>${x.aside ? `<span class="tk-as">${esc(x.aside)}</span>` : ""}</button>`;
  const pname = PRIO_NAME[t.prio] || PRIO_NAME.p4;
  const done = t.stage === "done";

  // ── верхняя полоса ──
  const crumb = ro && !ext
    ? `${I("users", "dt")}<span class="dt">Сотрудники</span>${I("right", "tk-sep dt")}<b>${esc(first(r.assignee) || "Без исполнителя")}</b>`
    : `${I("inbox", "dt")}<span class="dt">Накопитель</span>${I("right", "tk-sep dt")}<b>${esc(c.col)}</b>`;
  const pill = ro && c.dept ? `<span class="tk-pill">${I("users")}<span>${esc(c.dept)}</span></span>` : "";
  const menu = more.length ? `<details class="tk-more"><summary class="tk-ib" aria-label="Ещё" title="Ещё">${I("more")}</summary>
      <div class="tk-menu" role="menu">${more.map((x) => btn(x, "tk-mi")).join("")}</div></details>` : "";
  const bar = `<header class="tk-bar">
      <button type="button" class="tk-ib ph" data-act="close-layer" aria-label="Назад">${I("left")}</button>
      <span class="tk-crumb">${crumb}</span>${pill}<span class="tk-sp"></span>
      <button type="button" class="tk-ib dt" data-cardnav="-1" aria-label="Предыдущая задача" title="Предыдущая (↑)"${c.nav?.prev ? "" : " disabled"}>${I("up")}</button>
      <button type="button" class="tk-ib dt" data-cardnav="1" aria-label="Следующая задача" title="Следующая (↓)"${c.nav?.next ? "" : " disabled"}>${I("down")}</button>
      ${menu}
      <button type="button" class="tk-ib dt" data-act="close-layer" aria-label="Закрыть" title="Закрыть (Esc)">${I("x")}</button></header>`;

  // ── заголовок ──
  const ck = ro ? `<span class="tk-ck ${t.prio} ro" role="img" aria-label="Приоритет: ${esc(pname)}"><span></span></span>`
    : `<button type="button" class="tk-ck ${t.prio}${done ? " on" : ""}" data-done="${esc(t.key)}" aria-label="${done ? "Вернуть из готовых" : "Готово"} · приоритет ${esc(pname.toLowerCase())}"><span>${done ? I("check") : ""}</span></button>`;
  const ttl = `<div class="tk-ttl${done ? " done" : ""}">${ck}<h1 data-dr="focus-title" title="${esc(plainTitle(t.title))}">${titleHtml(t.title, { I, esc })}</h1></div>`;

  // ── основная колонка ──
  const ab = ext ? { rows: ext.rows, docs: [] } : aboutRows(t);
  const rt = (x) => richHtml(x, esc);
  const blocks = [];
  blocks.push(`<section class="tk-blk tk-about" aria-label="О задаче">${ab.rows.length ? ab.rows.map((x) => x.label
    ? `<div class="tk-ab tk-ab-${x.id}">${I(x.icon)}<span class="tk-lb">${esc(x.label)}${x.aside ? `<span class="tk-n">${esc(x.aside)}</span>` : ""}</span><div class="tk-tx">${rt(x.text)}</div></div>`
    : `<div class="tk-ab tk-ab-${x.id} nl"><div class="tk-tx">${rt(x.text)}</div></div>`).join("")
    : `<p class="tk-none">Описания нет. Напиши Светлане ниже, что нужно.</p>`}</section>`);
  const steps = stepsList(t);
  if (steps.length) {
    const nd = steps.filter((s) => s.done).length;
    blocks.push(`<section class="tk-blk" aria-label="Подзадачи"><div class="tk-bh">${I("sublist")}<span>Подзадачи</span><span class="tk-n">${nd ? `${nd}/${steps.length}` : steps.length}</span></div>
      <div class="tk-rows">${steps.map((s) => `<div class="tk-row${s.done ? " done" : ""}"><span class="tk-sck${s.done ? " on" : ""}" aria-hidden="true"><span>${s.done ? I("check") : ""}</span></span><span class="tk-t">${esc(s.text)}</span></div>`).join("")}</div></section>`);
  }
  if (ab.docs.length) {
    const docs = c.docs && typeof c.docs === "object" ? c.docs : {};
    blocks.push(`<section class="tk-blk" aria-label="Файлы"><div class="tk-bh">${I("paperclip")}<span>Файлы</span><span class="tk-n">${ab.docs.length}</span></div>
      <div class="tk-rows">${ab.docs.map((p) => {
        const d = docs[p];
        return d ? `<button type="button" class="tk-row tk-file" data-kfdoc="${esc(p)}">${I("filetext")}<span class="tk-t">${esc(d.title || docName(p))}</span><span class="tk-m">Открыть</span></button>`
          : `<div class="tk-row tk-file off">${I("filetext")}<span class="tk-t">${esc(docName(p))}</span><span class="tk-m">${c.docs === null ? "проверяю" : "только на Маке"}</span></div>`;
      }).join("")}</div></section>`);
  }
  if (t.comments.length) {
    blocks.push(`<section class="tk-blk" aria-label="Комментарии"><div class="tk-bh">${I("msgsq")}<span>Комментарии</span><span class="tk-n">${t.comments.length}</span></div>
      <div class="tk-msgs">${t.comments.map((m) => {
        const k = whoKind(m.who);
        return `<div class="tk-msg"><span class="tk-av ${k}">${I(WHO_IC[k])}</span><div class="tk-mb"><div class="tk-mh"><span class="tk-nm">${esc(m.who === "Ты" ? "Владимир" : m.who || "Заметка")}</span>${m.when ? `<span class="tk-tm">${esc(m.when)}</span>` : ""}</div><div class="tk-tx">${rt(m.text)}</div></div></div>`;
      }).join("")}</div></section>`);
  }
  if (c.hist?.length) {
    blocks.push(`<section class="tk-blk" aria-label="История"><div class="tk-bh">${I("clock")}<span>История</span><span class="tk-n">${c.hist.length}</span></div>
      <div class="tk-hist">${c.hist.map((h) => `<div><span class="tk-tm">${esc(h.when)}</span><span>${esc(h.text)}</span></div>`).join("")}</div></section>`);
  }

  // ── поле внизу ──
  const say = ext ? (ext.say ? `<div class="tk-say tk-say-ro"><p class="tk-none">${esc(ext.say)}</p></div>` : "")
    : ro
    ? `<div class="tk-say tk-say-ro"><p class="tk-none">Комментарий и «готово» сотрудник видит в рабочей системе.</p>${r.url ? btn({ href: r.url, icon: "ext", text: "Ответить в системе" }, "tk-btn sec") : ""}</div>`
    : `<form class="tk-say" id="tk-say-f"><div class="tk-field">
        <button type="button" class="tk-ib tk-sv" data-tkvoice="1" aria-label="Говорить со Светланой про эту задачу" title="Говорить со Светланой">${I("svheart")}</button>
        <textarea id="tk-say" rows="1" maxlength="2000" placeholder="Сказать Светлане" aria-label="Сказать Светлане" data-grow>${esc(c.draft || "")}</textarea>
        <button type="button" class="tk-ib" data-dict-btn="tk-say" aria-label="Диктовать">${I("mic")}</button>
        <button class="tk-ib fill" id="tk-say-go" aria-label="Отправить">${I("arrowup")}</button></div></form>`;

  // ── свойства справа ──
  const prop = (k, v) => `<div class="tk-pr"><span class="tk-k">${k}</span><span class="tk-v">${v}</span></div>`;
  const due = c.dueInput
    ? `<label class="tk-date">${I("cal")}<input type="date" id="tk-due" value="${esc(t.due || "")}" aria-label="Срок"><span>${esc(c.dueText(t) || "Без срока")}</span></label>`
    : `${I("cal")}<span>${esc(c.dueText(t) || "Без срока")}</span>`;
  const prio = c.prioEdit
    ? `<span class="tk-prios" role="radiogroup" aria-label="Приоритет">${["p1", "p2", "p3", "p4"].map((p) => `<button type="button" class="tk-pc-b${t.prio === p ? " on" : ""}" data-prio="${p}" role="radio" aria-checked="${t.prio === p}" aria-label="${PRIO_NAME[p]}" title="${PRIO_NAME[p]}"><span class="tk-pc ${p}"></span></button>`).join("")}</span><span>${esc(pname)}</span>`
    : `<span class="tk-pc ${t.prio}" aria-hidden="true"></span><span>${esc(pname)}</span>`;
  const RC = { owner: "own", manager: "man", specialist: "spe", fde: "fde" };
  const role = c.role ? `<button type="button" class="tk-rb" data-v3role="${esc(c.role.ref)}" aria-label="Роль: ${esc(c.role.name)}${c.role.sug ? ", предложено" : ""}. Поменять"><span class="tk-ri ${RC[c.role.role] || "own"}${c.role.sug ? " sug" : ""}">${I(c.role.icon)}</span><span>${esc(c.role.name)}</span></button>` : "";
  const ppl = peopleOf(t, c);
  const chip = (p) => p.attr
    ? `<button type="button" class="tk-who" ${p.attr} title="${esc(p.label || "")}" aria-label="${esc((p.label ? p.label + ": " : "") + p.name)}"><span class="tk-av ${p.kind}">${I(WHO_IC[p.kind])}${p.n ? `<span class="tk-bdg">${p.n > 99 ? "99+" : p.n}</span>` : ""}</span><span data-dr="name">${esc(p.name)}</span></button>`
    : `<span class="tk-who" title="${esc(p.label || "")}"><span class="tk-av ${p.kind}">${I(WHO_IC[p.kind])}</span><span data-dr="name">${esc(p.name)}</span></span>`;
  const labels = t.labels.map((x) => `<span class="tk-lab">${esc(x)}</span>`).join("");
  const agent = !ro && !done && !c.job ? `<button type="button" class="tk-btn sec tk-agent" data-agassign="${esc(t.key)}">${I("bot")}<span>Поручить агенту</span></button>` : "";
  const extProp = (p) => prop(esc(p.k), p.who ? chip(p.who)
    : p.prio ? `<span class="tk-pc ${esc(p.prio)}" aria-hidden="true"></span><span>${esc(PRIO_NAME[p.prio] || "")}</span>`
    : p.attr ? `<button type="button" class="tk-who" ${p.attr}>${I(p.icon)}<span>${esc(p.text)}</span></button>`
    : `${I(p.icon)}<span${p.late ? ' class="tk-late"' : ""}>${esc(p.text)}</span>`);
  const props = ext ? [prop("Колонка", `${I("cols")}<span>${esc(c.col)}</span>`), ...(t.due ? [prop("Срок", due)] : []), ...ext.props.map(extProp)].join("") : "";
  const side = `<aside class="tk-side" aria-label="Свойства">
      ${btn(main, "tk-btn fill")}${ext ? ext.alt.map((x) => btn(x, "tk-btn sec")).join("") : ""}
      <div class="tk-props">${props ||`
        ${prop("Колонка", `${I(ro ? "user" : "cols")}<span>${esc(ro ? first(r.assignee) || "Без исполнителя" : c.col)}</span>`)}
        ${prop("Срок", due)}
        ${prop("Приоритет", prio)}
        ${role ? prop("Роль", role) : ""}
        ${labels ? prop("Метки", labels) : ""}
        ${prop("Исполнитель", chip(ppl.doer))}
        ${ppl.people.length ? prop("Участники", ppl.people.map(chip).join("")) : ""}`}
      </div>
      <span class="tk-sp dt"></span>${agent}</aside>`;

  return `<div class="tk-scrim" data-act="close-layer"></div>
    <div class="tk9" role="dialog" aria-modal="true" aria-label="Задача: ${esc(plainTitle(t.title))}">
      ${bar}${ttl}<div class="tk-main">${blocks.join("")}</div>${say}${side}</div>`;
}
