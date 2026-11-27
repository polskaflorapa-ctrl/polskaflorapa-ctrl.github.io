// CEOroom — «Накопитель», вид 3b (31.10, утверждён владельцем): канбан, колонки листаются вбок, как в Todoist.
// Макет-эталон: (закрытая папка)/redesign-apple/nakopitel/03b-kanban/mockup.html, правила карточки —
// (закрытая папка)/redesign-apple/nakopitel/kartochka-infografika.md, общие правила экрана — docs/design-rules.md.
// Правки 01.11 (отзыв владельца на тестовом сайте, (закрытая папка)/owner-feedback.md «Накопитель 3b на тестовом сайте»):
//   плотнее, как Todoist — карточка 80 px (заголовок 15/20 до 2 строк + ряд значков 20 px), шрифты 15/17/20;
//   перетаскивание мышью и пальцем между колонками «Мои»; «Сотрудники» — только прямые подчинённые (таблица LEADS),
//   их люди — внутри колонки руководителя; справа панель Фокусника по рисунку fokus-final (mockup.html там же);
//   легенда значков — одна строка, все значки одного размера.
// Вид 03c «лёгкий» (01.11, утверждён владельцем; рисунок (закрытая папка)/redesign-apple/nakopitel/03c-light/):
//   карточка — кружок состояния (пустой — не начато, наполовину — в работе, красный «!» — не получается; полный — сдано, проверить),
//   заголовок без значка-префикса, одна строка: исполнитель слева (только «Сотрудники»), срок справа (жёлтый — прошёл или сегодня);
//   без слов статуса, значка роли (выбор роли — при наведении), фона колонок; Фокусник — строки
//   «Важного» с одной причиной и «Взять» обводкой; тема — одна кнопка по кругу; легенда — 8 одноцветных значков.
//   Там же 01.11 (трекпад владельца): перерисовка сверкой без мигания (morph), колонки листаются плавно без прятанья и snap,
//   свайп у края доски не листает историю браузера, «Обновить» крутится и пишет «Обновлено ЧЧ:ММ» / «Не обновилось — нет связи».
// Правки 03.11 (владелец: «создал задачу "тест" — она падает в самый низ, листать некуда; "Ещё 15" — этого не должно быть»):
//   колонка показывается целиком, без «Ещё N» — карточки уходят вниз, страница листается до конца (список бесконечный);
//   только что созданная задача — первой в своей колонке: личные задачи моложе FRESH_MS — сверху, новее выше (на любом устройстве),
//   остальной порядок прежний; после «Добавить» доска листается к её колонке, страница — к карточке, карточка коротко подсвечивается (nk-hl).
//
// Два вида, переключатель «Мои / Сотрудники» виден всегда, «Все отделы» — фильтр по отделу (как чипы прежнего стола):
//   Мои — накопитель владельца: Входящие · Решить (бывшее «Ждут тебя») · В работе · Ждёт других · Проверить · Закупки (Альбина) ·
//         Общий список · Личное · Восстановление; под «В работе» — «Готово за сутки».
//   Сотрудники — колонка на руководителя (поручения ERP), в шапке оранжевый счётчик «срок прошёл»; на карточке «в работе» /
//         «не начато» и имя исполнителя, если это его человек.
// Карточка: кружок приоритета · заголовок до 2 строк (app/task-title.js) · один ряд значков (не больше 3) и значок роли справа
// (Собственник / Менеджер / Специалист / FDE; нажатие — выбор роли, app/home.js).
// Логика колонок (buildMine, buildPeople) — без DOM, проверки — tests/nakopitel_test.ts. Данные — те же, что у прежнего стола:
// рабочий накопитель createWorkSource (app/work-tasks.js), личные задачи, «Ждут тебя» (waiting.js), поручения сотрудникам (desk),
// агенты (agents.js), закупки Альбины (albina.js), Восстановление (recovery.js), роли (roles.js). Вёрстка — app/nakopitel.css.

import { itemsOf, ROLE_V3, ROLES_V3, suggestRole } from "./roles.js";
import { plainTitle } from "./task-title.js";
import { hmin, rankTasks } from "./fokusnik.js";
import { aboutOf, stepsOf } from "./task-about.js";

const DAY = 86_400_000;
const TZ = "Europe/Warsaw";
/** «Входящие» — новое за столько дней (не взято в работу); старше — «Общий список». */
export const INBOX_DAYS = 3;
/** Сколько только что созданная задача держится первой в своей колонке (03.11): сутки, дальше — обычный порядок. */
export const FRESH_MS = DAY;
const PR = { p1: 0, p2: 1, p3: 2, p4: 3 };

export const MINE_COLS = Object.freeze([
  { id: "inbox", name: "Входящие", drop: "list" },
  { id: "dec", name: "Решить" },
  { id: "go", name: "В работе", drop: "work" },
  { id: "wait", name: "Ждёт других" },
  { id: "chk", name: "Проверить" },
  { id: "buy", name: "Закупки" },
  { id: "all", name: "Общий список", drop: "list" },
  { id: "pers", name: "Личное", drop: "personal" },
  { id: "rest", name: "Восстановление" },
]);
/** Куда ведут прежние ссылки стола (data-jump с «Пункта управления» и боковой панели). */
export const JUMP = { wait: "dec", list: "all", work: "go", personal: "pers", recovery: "rest", agents: "chk", staff: "people" };

export const NK_ICONS = {
  playc: '<circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/>',
  filter: '<path d="M3 6h18"/><path d="M7 12h10"/><path d="M10 18h4"/>',
  coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  step: '<polyline points="15 10 20 15 15 20"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>',
};
const THEMES_NK = [["dark", "moon", "Тёмная"], ["warm", "half", "Средняя"], ["light", "sun", "Светлая"]];
const AGENT_IC = { albina: "box", svetlana: "msg", yt_scout: "video", focus: "target", chronicle: "scroll", oleg: "shield", shturman: "route", findir: "coins" };
export const agentIcon = (key) => AGENT_IC[key] || "bot";

// ── отдел задачи по тексту (те же слова, что KW в ERP owner-home.js; раньше — в app.js) ──
const KW = [
  ["sales", /\[(crm|продаж|sprzeda)|кристин|kristin|продаж|kommo|\bcrm\b|zadarma|менеджер/i],
  ["estimators", /\[(оценщ|\d*\s*штурман|wycen)|мачей|maciej|оценщик|штурман|осмотр|рапорт|пульт|стажёр/i],
  ["production", /\[(prod|производ|бригад|produk)|паш[аеиу]|paweł|pawel|бригад|производств|bandit|техпарк|механик|склад/i],
  ["finance", /\[(fin|финанс|учёт)|(?:^|[^а-яё])анн[аыеу](?![а-яё])|финанс|\bzus\b|ksef|бухгал|касс|сверк|каролин|karolin|кадр|персонал|найм|рекрут|rekrut/i],
  ["franchise", /александр[аеуы]?(?![а-яё])|aleksandra|школ|szkol|франшиз|franczyz/i],
];
export const deptOfText = (s) => (KW.find(([, re]) => re.test(String(s || ""))) || [""])[0];
/** Отдел своей задачи стола (заголовок + описание). */
export const taskDept = (t) => deptOfText(`${t?.title || ""} ${t?.detail ?? t?.description ?? ""}`);

// ── даты ──
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
/** День по Варшаве «YYYY-MM-DD» из ISO / мс. */
export const dayOf = (iso) => { const t = typeof iso === "number" ? iso : Date.parse(iso || ""); return Number.isFinite(t) ? dayFmt.format(new Date(t)) : null; };
const hmFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
/** Время по Варшаве «14:05». */
export const hhmmW = (ms) => hmFmt.format(new Date(ms));
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
const WD = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
/** Срок на карточке: «Сегодня», «Завтра», «пн» (в ближайшие 6 дней), иначе «3.11». */
export function dueText(d, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return "";
  if (d === today) return "Сегодня";
  if (today && d === addDays(today, 1)) return "Завтра";
  if (today && d > today && d <= addDays(today, 6)) return WD[new Date(d + "T12:00:00Z").getUTCDay()];
  return `${+d.slice(8, 10)}.${d.slice(5, 7)}`;
}
/** Сколько полных дней прошло (не меньше 0); нет даты — null. */
export const daysSince = (iso, now = Date.now()) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY)) : null; };
/** Одно слово имени: «Kristina A.» → «Kristina», «Vladimir (admin)» → «Vladimir». */
export const firstName = (n) => String(n || "").replace(/\(.*?\)/g, "").trim().split(/\s+/)[0] || "—";

// ── карточка (рисунок 03c «лёгкий», 01.11): кружок состояния · заголовок · одна строка «исполнитель слева, срок справа» ──
/** Состояние кружком: new — не начато (пустой), go — в работе (наполовину), bad — не получается (красный «!»),
 *  ok — сделано, ждёт проверки (полный). */
export const STATES = Object.freeze({ new: "не начато", go: "в работе", bad: "не получается", ok: "сделано, проверить" });
/** Срок на карточке: только если есть; late — срок прошёл или сегодня (жёлтый). */
export function dueOf(d, today, done = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return null;
  const late = !done && !!today && d <= today, text = dueText(d, today);
  return { text, late, label: (late && d < today ? "Срок был " : "Срок ") + text };
}
/** Карточки с ключом из fr (Map ключ → место) — вперёд в порядке fr; остальные не двигаются (сортировка устойчивая). */
const liftFresh = (cards, fr) => cards.map((c, i) => [fr.get(c.open?.key) ?? Infinity, i, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
const byPr = (a, b) => (PR[a.prio] ?? 3) - (PR[b.prio] ?? 3) || (a.day || "9").localeCompare(b.day || "9") || (a.at || "").localeCompare(b.at || "");
const roleRef = (x) => ({ id: x.role, ref: x.ref, sug: x.roleSrc === "rule" });
const roleRo = (title) => ({ id: suggestRole({ title }, "company").role, ref: null, sug: true });

/**
 * Колонки вида «Мои». src: { work: S.work ({tasks — MINE + «Безопасность», all}), personal: личные задачи стола, focus: данные доски 016,
 * roles: roles_board 017, wait: видимые пункты «Ждут тебя» | null, waitErr, jobs: поручения агентам | null, agentName(key),
 * jobFor(key) → поручение задачи | null, buys: закупки Альбины | null, rest: карточки Восстановления | null, staff: поручения сотрудникам,
 * today, now, dept: "" | id отдела, deptOf(t), fresh: [ключи задач, созданных сейчас на этом экране, новая — первой] }.
 * → { cols: [{ id, name, drop, n, cards, dot }], done: [карточки], order: { colId: [ключи задач] }, mine: число открытых своих }.
 * Каждая открытая своя задача (MINE + личные) — ровно в одной колонке.
 * @param {any} src @returns {any}
 */
export function buildMine(src) {
  const today = src.today, now = src.now ?? Date.now(), dept = src.dept || "", deptOf = src.deptOf || taskDept;
  const mine = new Set((src.work?.tasks || []).map((t) => t.id));
  const items = itemsOf(src.work?.all || [], src.personal || [], src.focus, src.roles)
    .filter((x) => x.kind === "personal" || mine.has(x.t.id) || x.col === "review" || (x.busy && x.col !== "done"));
  const inDept = (t) => !dept || deptOf(t) === dept;
  const col = Object.fromEntries(MINE_COLS.map((c) => [c.id, []]));
  const done = [];

  for (const x of items) {
    if (!inDept(x.t)) continue;
    const t = x.t, own = x.kind === "personal" || mine.has(t.id);
    const key = (x.kind === "work" ? "w:" : "p:") + t.id;
    const isDone = x.col === "done";
    const card = {
      id: key, open: { type: "card", key }, kind: "task",
      title: t.title, prio: t.priority || "p4", at: t.created_at || "", done: isDone, st: "new", who: "", day: t.due || null, due: dueOf(t.due, today, isDone),
      check: own ? { key } : null, drag: own && !isDone && x.col !== "review" && !x.busy, role: roleRef(x),
    };
    if (isDone) {
      if (own) { card.at = t.done_at || ""; done.push(card); }
      continue;
    }
    if (x.col === "review") { card.st = "ok"; col.chk.push(card); continue; }
    if (x.busy) { card.st = "go"; col.wait.push(card); continue; }
    if (x.col === "work") { card.st = "go"; col.go.push(card); }
    else if (x.kind === "personal") col.pers.push(card);
    else if ((daysSince(t.created_at, now) ?? 99) < INBOX_DAYS) col.inbox.push(card);
    else col.all.push(card);
  }

  // Решить — вопросы и просьбы сотрудников без твоего ответа (бывшее «Ждут тебя»)
  for (const it of src.wait || []) {
    if (dept && it.dept !== dept) continue;
    const title = it.title || it.line || it.text || "";
    col.dec.push({
      id: "wait:" + it.id, open: { type: "card", key: "d:" + it.id }, kind: "wait", title, prio: it.urgent ? "p1" : "p3", at: it.since || "",
      check: { wait: it.id }, role: roleRo(plainTitle(title)), st: "new", who: "", due: null, from: firstName(it.who), days: daysSince(it.since, now),
    });
  }
  // агенты: ждут тебя → «Проверить», работают → «Ждёт других»
  if (!dept) for (const j of src.jobs || []) {
    if (j.status === "done" || j.status === "cancelled") continue;
    const ref = j.task_ref ? items.find((x) => x.ref === j.task_ref) : null;
    const c = {
      id: "job:" + j.id, open: { type: "card", key: "j:" + j.id }, kind: "job", title: j.title || j.task_title || "", prio: j.waiting ? "p2" : "p3", at: j.updated_at || "",
      role: ref ? roleRef(ref) : roleRo(j.title || ""), st: j.waiting ? "ok" : "go", who: "", due: null, agent: src.agentName?.(j.agent) || j.agent,
    };
    (j.waiting ? col.chk : col.wait).push(c);
  }
  // сотрудник сдал поручение («ждёт приёмки») → «Проверить»
  for (const r of src.staff || []) {
    if (r.status !== "wait" || (dept && (r.dept || "other") !== dept)) continue;
    col.chk.push({
      id: "s:" + r.id, open: { type: "card", key: "s:" + r.id }, kind: "staff", title: r.title, prio: prioOf(r.priority), at: r.updated_at || "",
      role: roleRo(plainTitle(r.title)), st: "ok", who: "", day: dayOf(r.due_at), due: dueOf(dayOf(r.due_at), today), from: firstName(r.assignee),
    });
  }
  // Закупки — Альбина
  if (!dept) for (const b of src.buys || []) {
    col.buy.push({
      id: "buy:" + b.id, open: { type: "card", key: "b:" + b.id }, kind: "buy", title: b.title, prio: b.closed ? "p4" : b.fresh ? "p1" : "p3", done: !!b.closed, at: "",
      role: null, st: b.closed ? "ok" : b.sent > 0 ? "go" : "new", who: "", due: null,
    });
  }
  // Восстановление
  if (!dept) for (const r of src.rest || []) {
    col.rest.push({
      id: "rest:" + r.id, open: { type: "card", key: "r:" + r.id }, kind: "rest", title: r.title, prio: r.prio || "p3", at: "",
      role: null, st: r.bad ? "bad" : r.ok ? "ok" : r.ring && r.ring[0] > 0 ? "go" : "new", who: "", due: dueOf(r.due, today),
    });
  }

  for (const k of ["inbox", "go", "all", "pers"]) col[k].sort(byPr);
  col.dec.sort((a, b) => PR[a.prio] - PR[b.prio] || (a.at || "").localeCompare(b.at || ""));
  col.chk.sort((a, b) => (a.kind === "task" ? 0 : 1) - (b.kind === "task" ? 0 : 1) || byPr(a, b));
  col.wait.sort(byPr);
  col.buy.sort((a, b) => Number(a.done) - Number(b.done) || PR[a.prio] - PR[b.prio]);
  done.sort((a, b) => (b.at || "").localeCompare(a.at || ""));
  // 03.11: только что созданная задача — первой в своей колонке (свежее — выше), остальные — в прежнем порядке
  // свежие = созданные сейчас (src.fresh) + личные задачи моложе FRESH_MS по created_at, новее — выше
  const young = items.filter((x) => x.kind === "personal" && x.col !== "done" && now - Date.parse(x.t.created_at || "") < FRESH_MS)
    .sort((a, b) => String(b.t.created_at).localeCompare(String(a.t.created_at))).map((x) => "p:" + x.t.id);
  const fr = new Map([...new Set([...(src.fresh || []), ...young])].map((k, i) => [k, i]));
  if (fr.size) for (const k of Object.keys(col)) col[k] = liftFresh(col[k], fr);

  const cols = MINE_COLS.filter((c) => !dept || !["buy", "rest"].includes(c.id))
    .map((c) => ({ ...c, cards: col[c.id], n: col[c.id].length, dot: (c.id === "dec" || c.id === "chk") && col[c.id].length > 0 }));
  const order = Object.fromEntries(cols.map((c) => [c.id, c.cards.map((x) => x.open.key)]));
  order.done = done.map((x) => x.id);
  const mineOpen = col.inbox.length + col.go.length + col.all.length + col.pers.length
    + col.chk.filter((x) => x.kind === "task" && x.check).length + col.wait.filter((x) => x.kind === "task" && x.check).length;
  return { cols, done, order, mine: mineOpen };
}

const PRIO_IN = { urgent: "p1", high: "p2", monday: "p2", normal: "p3", medium: "p3", low: "p4", later: "p4", 1: "p1", 2: "p2", 3: "p3", 4: "p4" };
export const prioOf = (v) => (/^p[1-4]$/.test(String(v)) ? String(v) : PRIO_IN[String(v ?? "").toLowerCase()] || "p4");
const OPEN_ST = new Set(["new", "in_progress", "blocked", "wait"]);
/** Группа поручения, как прежний стол: ждёт приёмки → срок прошёл → в работе → не начато; закрытое — null. */
export function staffGroup(r, now = Date.now()) {
  if (r.status === "wait") return "wait";
  if (!OPEN_ST.has(r.status)) return null;
  if (r.due_at && Date.parse(r.due_at) < now) return "late";
  return r.status === "new" ? "new" : "work";
}
const GR = { wait: 0, late: 1, work: 2, new: 3 };

// ── кто кому подчинён: ОДНА таблица соответствия (01.11, отзыв владельца «только те, кем управляю напрямую») ──
// В рабочей базе (YOUR_WORK_PROJECT_REF) связи «руководитель → сотрудник» нет: org_units знает только руководителя отдела
// (Кристина — продажи, Maciej — оценка, Владимир — свои филиалы), profiles — роль и отдел (sales_head, estimators_head,
// production_head, finance + is_manager, co_owner, marketing_head). Проверено 01.11. Поэтому — таблица здесь.
// who — имя исполнителя в поручении (profiles.full_name), team — их люди; кого нет в таблице — к руководителю по отделу
// исполнителя; нет и отдела — колонка «Другие» (ничего не теряем).
export const LEADS = Object.freeze([
  { id: "maciej", name: "Мачей", who: ["Maciej"], dept: "estimators",
    team: ["Jakub", "Jakub A.", "Tomasz", "Tomasz P.", "Maciej T.", "Paweł T.", "Sasza", "Szymon J.", "Nikita (szkolenie)", "Maciej(test)KRK"] },
  { id: "kristina", name: "Кристина", who: ["Kristina K.", "Kristina A.", "Kristina"], dept: "sales",
    team: ["Dominika K.", "Yulia L.", "Angelina", "Illia I."] },
  { id: "pasha", name: "Паша", who: ["Paweł", "Pawel", "Паша"], dept: "production",
    team: ["Andrzej G.", "Andrzej", "Aleksandr A.", "Andrii S.", "Artem B.", "Cristian P.", "Dawid W.",
      "Oleksander K.", "Nazar Y.", "Pavlo R.", "Владислав Ч."] },
  { id: "anna", name: "Анна", who: ["Анна", "Аннa", "Anna"], dept: "finance", team: ["Karolina S."] },
  { id: "aleksandra", name: "Александра", who: ["Aleksandra K.", "Aleksandra"], dept: "franchise", team: [] },
  { id: "margarita", name: "Маргарита", who: ["Marharyta M.", "Marharyta", "Маргарита"], dept: "marketing", team: [] },
  // проект PF Serwis (автосервис, руководитель Даниил): колонка называется проектом — владелец 04.11 «нужен проект PF Serwis»
  { id: "daniil", name: "PF Serwis", who: ["Daniil", "Даниил"], dept: "serwis", team: [] },
]);
/** Поручения самому владельцу в рабочей системе — не «сотрудники». */
export const OWNER_NAMES = Object.freeze(["Vladimir (admin)", "Vladimir", "Владимир"]);
const DEPT_LEAD = { sales: "kristina", estimators: "maciej", production: "pasha", finance: "anna", franchise: "aleksandra", management: "aleksandra", marketing: "margarita", serwis: "daniil" };
const low = (s) => String(s || "").trim().toLowerCase();
/**
 * Руководитель исполнителя: { lead, self } — self = поручение самому руководителю; владелец → null; неизвестный без отдела →
 * { lead: null } (колонка «Другие»).
 * @param {string} assignee @param {string} [dept] @returns {{ lead: any, self: boolean } | null}
 */
export function leadOf(assignee, dept = "") {
  const a = low(assignee);
  if (OWNER_NAMES.some((n) => low(n) === a)) return null;
  const own = LEADS.find((l) => l.who.some((n) => low(n) === a));
  if (own) return { lead: own, self: true };
  const boss = LEADS.find((l) => l.team.some((n) => low(n) === a)) || LEADS.find((l) => l.id === DEPT_LEAD[dept]);
  // без исполнителя, но с отделом (метка проекта, напр. PF Serwis) — задача руководителя отдела, не «Другие»
  if (!a && boss) return { lead: boss, self: true };
  return { lead: boss || null, self: false };
}

/**
 * Вид «Сотрудники»: колонка на прямого подчинённого владельца (руководителя, таблица LEADS); поручения их людей — в колонке
 * руководителя с пометкой исполнителя. Пустые колонки руководителей видны (без фильтра отдела); «Другие» — только если есть.
 * → { cols: [{ id, person, name, dept, n, late, cards }], order, total }
 * @param {any[]} staff @param {any} [opt] @returns {any}
 */
export function buildPeople(staff, { dept = "", today, now = Date.now() } = {}) {
  const by = new Map(LEADS.map((l) => [l.id, { lead: l, list: [] }]));
  const other = { lead: null, list: [] };
  for (const r of staff || []) {
    const g = staffGroup(r, now); if (!g) continue;
    if (dept && (r.dept || "other") !== dept) continue;
    const lo = leadOf(r.assignee || "", r.dept || ""); if (!lo) continue;
    (lo.lead ? by.get(lo.lead.id) : other).list.push({ r, g, self: lo.self });
  }
  const groups = [...by.values(), other].filter((p) => p.list.length || (!dept && p.lead));
  const cols = groups.map((p) => {
    p.list.sort((a, b) => GR[a.g] - GR[b.g] || (a.r.due_at || "9").localeCompare(b.r.due_at || "9") || PR[prioOf(a.r.priority)] - PR[prioOf(b.r.priority)]);
    const cards = p.list.map(({ r, g, self }) => ({
      id: "s:" + r.id, open: { type: "card", key: "s:" + r.id }, kind: "staff", title: r.title, prio: prioOf(r.priority), at: r.updated_at || "",
      role: roleRo(plainTitle(r.title)),
      st: g === "wait" ? "ok" : r.status === "blocked" ? "bad" : r.status === "new" ? "new" : "go",
      who: self ? "" : firstName(r.assignee || "—"), due: dueOf(dayOf(r.due_at), today, false),
    }));
    const person = p.lead ? p.lead.who[0] : "";
    return { id: "p:" + (p.lead?.id || "other"), lead: p.lead?.id || "", person, name: p.lead?.name || "Другие", dept: p.lead?.dept || "other",
      n: cards.length, late: p.list.filter((x) => x.g === "late").length, cards };
  });
  return { cols, order: Object.fromEntries(cols.map((c) => [c.id, c.cards.map((x) => x.id)])), total: cols.reduce((a, c) => a + c.n, 0) };
}

/** Число задач по отделам для меню «Все отделы»: свои (по тексту) + поручения (по исполнителю).
 * @param {any[]} depts @param {any[]} mineTasks @param {any[]} staff @param {(t: any) => string} [deptOf] @param {number} [now] @returns {Record<string, number>} */
export function deptCounts(depts, mineTasks, staff, deptOf = taskDept, now = Date.now()) {
  const n = Object.fromEntries((depts || []).map((d) => [d.id, 0]));
  for (const t of mineTasks || []) { const d = deptOf(t); if (d in n) n[d]++; }
  for (const r of staff || []) { if (!staffGroup(r, now)) continue; const d = r.dept || "other"; if (d in n) n[d]++; }
  return n;
}

// ── панель Фокусника справа (рисунок fokus-final утверждён 31.10 ночь): «Сегодня» — время по ролям, ниже 3 задачи ──
// Выбор — тот же rankTasks (app/fokusnik.js), что у «Сейчас» на Пункте управления; здесь только подача. Без «≈ zł» и без
// других блоков под задачами (01.11: «кто ждёт», «агенты сделали» — расфокус).
const WHY_SHORT = {
  review: () => "Claude закончил — проверить", day_role: () => "роль дня", priority: (p) => (p.w >= 20 ? "отмечена важной" : "приоритет отмечен"),
  due: (p) => p.short,
};
/** «Почему эта» одной строкой: причины по весу, без фраз «ждёт тебя» (на экране она — один раз максимум). */
export function whyText(parts, nodesc = false) {
  const xs = (parts || []).filter((p) => p.w > 0).sort((a, b) => b.w - a.w).map((p) => (WHY_SHORT[p.id] || (() => p.short))(p));
  if (nodesc) xs.push("нет описания");
  const s = xs.join(" · ") || "следующая из открытых";
  return s.charAt(0).toLocaleUpperCase("ru") + s.slice(1);
}
/** Первый шаг: первая строка списка шагов, иначе первая фраза «что нужно от тебя»; нет — пусто (не выдумываем). */
export function firstStep(t) {
  const s = stepsOf(t)[0];
  if (s) return s;
  const need = aboutOf(t).need.split(/\n+/)[0].trim();
  return need.length > 160 ? need.split(/(?<=[.!?])\s/)[0] : need;
}
/**
 * Три задачи Фокусника с места skip (по кругу). → [{ x, workId, ref, title, role, why, step }].
 * @param {any[]} items @param {{ dayRole?: string|null, today?: string, now?: number }} ctx @param {number} [skip]
 */
export function fokusPick(items, ctx = {}, skip = 0) {
  const r = rankTasks(items, ctx);
  if (!r.length) return [];
  const k = ((skip % r.length) + r.length) % r.length;
  return Array.from({ length: Math.min(3, r.length) }, (_, i) => r[(k + i) % r.length]).map((c) => ({
    x: c.x, workId: c.x.t.work_id, ref: c.x.ref, title: c.x.t.title, role: c.x.role, why: whyText(c.parts, c.nodesc), step: c.nodesc ? "" : firstStep(c.x.t),
  }));
}

// ── перерисовка без мигания (01.11, владелец: карточки «загораются» при обновлении) ──
// Новая разметка сверяется с той, что уже на экране: узлы с тем же data-k (колонка, карточка, кнопка) остаются на месте,
// меняются только текст и атрибуты, которые стали другими. Новая карточка в уже открытой колонке получает класс nk-new —
// короткий сдвиг ≤150 мс без прозрачности; остальные не мигают. Инлайн-стиль (style) не трогаем: его ставит sync()
// (колонка за краем доски) и перетаскивание. Только DOM-узлы, без библиотек.
const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute("data-k") : null);
const sameNode = (a, b) => a.nodeType === b.nodeType && (a.nodeType !== 1 || (a.tagName === b.tagName && keyOf(a) === keyOf(b)));
/** a — узел на экране, b — новый (из template); a становится как b. */
export function morph(a, b) {
  for (const at of [...a.attributes]) if (at.name !== "style" && !b.hasAttribute(at.name)) a.removeAttribute(at.name);
  for (const at of [...b.attributes]) if (at.name !== "style" && a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
  if (b.hasAttribute("style") && a.getAttribute("style") !== b.getAttribute("style")) a.setAttribute("style", b.getAttribute("style"));
  morphKids(a, b);
}
function morphKids(a, b) {
  const old = [...a.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains("nk-ghost")));
  const byKey = new Map();
  for (const n of old) { const k = keyOf(n); if (k) byKey.set(n.tagName + "|" + k, n); }
  const used = new Set();
  let i = 0, ref = a.firstChild;
  for (const nb of [...b.childNodes]) {
    const k = keyOf(nb);
    let hit = null;
    if (k) hit = byKey.get(nb.tagName + "|" + k) || null;
    else {
      while (i < old.length && (used.has(old[i]) || keyOf(old[i]))) i++;
      if (i < old.length && sameNode(old[i], nb)) hit = old[i++];
    }
    if (hit && used.has(hit)) hit = null;
    if (hit) {
      used.add(hit);
      if (hit.nodeType === 1) morph(hit, nb); else if (hit.nodeValue !== nb.nodeValue) hit.nodeValue = nb.nodeValue;
      if (hit === ref) ref = ref.nextSibling; else a.insertBefore(hit, ref);
    } else {
      if (nb.nodeType === 1 && nb.classList.contains("nk-card")) nb.classList.add("nk-new");
      a.insertBefore(nb, ref);
    }
  }
  for (const n of old) if (!used.has(n)) n.remove();
}

// ════════════════ экран ════════════════
/**
 * h: { I, esc, store?, src: () => данные для buildMine (без dept/deptOf), staff: () => поручения, depts: () => отделы,
 *      staffState: () => { loading, error }, workNote: () => строка про накопитель | "", waitNote: () => строка | "",
 *      alerts: () => html красных строк (почта, YouTube), theme: () => id, hideWait(id),
 *      restBody: () => html, restBind(), addTask(form) → Promise<созданная задача | false>, closeLayer(), repaint(), today: () => день }
 */
export function createNakopitel(h) {
  const { I, esc } = h;
  const store = h.store ?? (() => { try { return globalThis.localStorage; } catch { return null; } })();
  const lget = (k, d = "") => { try { return store?.getItem("ceoroom." + k) ?? d; } catch { return d; } };
  const lset = (k, v) => { try { store?.setItem("ceoroom." + k, v); } catch { /* приватный режим */ } };
  const V = {
    view: lget("nkview") === "people" ? "people" : "mine", dept: lget("chip"), showDone: false, deptOpen: false,
    sl: { mine: 0, people: 0 }, jump: null, sheet: null, order: {}, add: null, busy: false, fk: 0,
    rl: { st: "", at: 0 }, // кнопка «Обновить» (01.11): busy — значок крутится; ok — «Обновлено ЧЧ:ММ» на 6 с; bad — красная строка
    fresh: [], go: null, hl: null, // 03.11: созданные сейчас (новая — первой), к какой карточке листать после «Добавить», подсветка
  };
  // созданные на этом экране [{ k: ключ карточки, at: мс }] — первыми, даже если created_at с сервера не пришёл
  const freshKeys = () => { const now = Date.now(); V.fresh = V.fresh.filter((x) => now - x.at < FRESH_MS); return V.fresh.map((x) => x.k); };
  function markFresh(key) {
    V.fresh = [{ k: key, at: Date.now() }, ...V.fresh.filter((x) => x.k !== key)].slice(0, 20);
    V.go = key; V.hl = { key, until: Date.now() + 2400 };
    setTimeout(() => { if (V.hl?.key === key) { V.hl = null; h.repaint(); } }, 2500);
  }

  // ── карточка (рисунок 03c): кружок состояния · заголовок до 2 строк без значка-префикса · одна строка: исполнитель слева
  // (только «Сотрудники»), срок справа (только если есть; жёлтый — прошёл или сегодня). Значок роли — только при наведении. ──
  const RCLS = { owner: "own", manager: "man", specialist: "spe", fde: "fde" };
  const PRL = { p1: "высокий", p2: "средний", p3: "обычный", p4: "без приоритета" };
  const ST_SVG = {
    new: '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2"/>',
    go: '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 5a5 5 0 0 1 0 10z" fill="currentColor"/>',
    bad: '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 6v4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="13.6" r="1.2" fill="currentColor"/>',
    ok: '<circle cx="10" cy="10" r="9" fill="currentColor"/><path d="m6.2 10.3 2.5 2.5 5-5" fill="none" stroke="var(--nk-card)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  };
  const stSvg = (st) => `<svg viewBox="0 0 20 20" aria-hidden="true">${ST_SVG[st] || ST_SVG.new}</svg>`;
  function roleHtml(r) {
    if (!r?.ref) return "";
    const ro = ROLE_V3[r.id]; if (!ro) return "";
    const name = ro.name + (r.sug ? " (предложено)" : "");
    return `<button class="nk-rb" data-v3role="${esc(r.ref)}" title="${esc(name)}" aria-label="Роль: ${esc(name)}. Поменять">${I(ro.icon)}</button>`;
  }
  function check(c) {
    const st = c.done ? "ok" : c.st || "new", lbl = c.done ? "сделано" : STATES[st] || STATES.new;
    const cls = `nk-ck st-${st}${c.done ? " on" : ""}`;
    if (c.check?.key) return `<button class="${cls}" data-done="${esc(c.check.key)}" title="${esc(lbl)}" aria-label="${c.done ? "Вернуть из готовых" : "Готово"} · сейчас: ${esc(lbl)}">${stSvg(st)}</button>`;
    if (c.check?.wait) return `<button class="${cls}" data-nkhide="${esc(c.check.wait)}" title="${esc(lbl)}" aria-label="Отвечено · сейчас: ${esc(lbl)}">${stSvg(st)}</button>`;
    return `<span class="${cls} ro" role="img" title="${esc(lbl)}" aria-label="${esc(lbl)}">${stSvg(st)}</span>`;
  }
  function cardHtml(c) {
    // 01.11 (владелец: «Почему не открывается сразу? Окно»): любая карточка — сразу окно задачи 9a (#task/<ключ>), без промежуточных окон
    const t = plainTitle(c.title), d = c.due;
    const hl = V.hl && V.hl.key === c.open.key && Date.now() < V.hl.until;
    return `<article class="nk-card${c.done ? " done" : ""}${hl ? " nk-hl" : ""}" data-dr="card" data-k="${esc(c.id)}" data-card="${esc(c.open.key)}" tabindex="0"${c.drag ? ` data-drag="${esc(c.open.key)}"` : ""} aria-label="${esc(t)}">
      ${check(c)}<span class="nk-tt" title="${esc(t)}">${esc(t)}</span>
      <div class="nk-meta">${c.who ? `<span class="nk-who" data-dr="name">${esc(c.who)}</span>` : ""}${d ? `<span class="nk-due${d.late ? " late" : ""}" aria-label="${esc(d.label)}">${esc(d.text)}</span>` : ""}</div>${roleHtml(c.role)}</article>`;
  }
  // ── колонка: без фона; шапка — имя, число, оранжевый счётчик «срок прошёл»; карточки — все, без «Ещё N» (03.11) ──
  function colHtml(c, i, people) {
    const shown = c.cards;
    const nm = people && c.person
      ? `<button class="nk-nm nk-pn" data-person="${esc(c.person)}" data-dr="name" aria-label="Все задачи: ${esc(c.name)}" title="Все задачи и дашборды отдела">${esc(c.name)}</button>`
      : `<span class="nk-nm" data-dr="${people ? "name" : "section"}">${esc(c.name)}</span>`;
    const hd = `${nm}<span class="nk-n">${c.n}</span>${people && c.late ? `<span class="nk-badge" data-dr="badge" aria-label="Срок прошёл: ${c.late}">${c.late > 99 ? "99+" : c.late}</span>` : ""}`;
    const note = !people && c.id === "dec" ? h.waitNote() : !people && (c.id === "inbox" || c.id === "all") ? h.workNote() : "";
    const empty = people ? "Поручений нет." : { inbox: "Пусто.", dec: "Никто ничего не ждёт.", go: "Ничего не взято в работу.", wait: "Никого не ждём.", chk: "Проверять нечего.", buy: "Закупок нет.", all: "Пусто.", pers: "Личных задач нет.", rest: "Загружаю…" }[c.id] || "Пусто.";
    let foot = "";
    if (!people && c.id === "go" && V.doneN) foot += `<button class="nk-more" data-k="done" data-nkdone="1" title="Готово за сутки" aria-expanded="${V.showDone}">Готово<span class="nk-cnt">${V.doneN}</span>${I(V.showDone ? "up" : "down")}</button>${V.showDone ? `<div class="nk-cards" data-k="donelist">${V.done.map(cardHtml).join("")}</div>` : ""}`;
    if (!people && c.id === "dec" && h.hiddenWait()) foot += `<button class="nk-more" data-k="unhide" data-act="wait-unhide" title="Вернуть пункты, отмеченные «Отвечено»">Вернуть скрытые<span class="nk-cnt">${h.hiddenWait()}</span>${I("undo")}</button>`;
    if (!people && c.id === "wait" && h.agentsOn()) foot += `<button class="nk-more" data-k="agents" data-jump="agents">Все агенты${I("right")}</button>`; // → кабинет «Агенты» (app/agents.js)
    if (!people && c.id === "rest" && c.cards.length) foot += `<button class="nk-more" data-k="rest" data-nksheet="rest">Открыть${I("right")}</button>`;
    return `<section class="nk-col" data-k="${esc(c.id)}" data-col="${esc(c.id)}"${c.drop ? ` data-drop="${c.drop}"` : ""} aria-label="${esc(c.name)}" data-i="${i}">
      <div class="nk-chd">${hd}</div>
      ${note ? `<p class="nk-note">${esc(note)}</p>` : ""}
      <div class="nk-cards" data-k="cards">${shown.map(cardHtml).join("") || (note ? "" : `<p class="nk-note">${esc(empty)}</p>`)}</div>${foot}</section>`;
  }

  // ── панель Фокусника (рисунок 03c): «Сегодня» — одноцветные кольца ролей и время в один ряд; «Важное» — строки
  // (название, одна причина, «Взять» обводкой); «Другую». ──
  function rolesToday(mins) {
    const total = ROLES_V3.reduce((a, r) => a + (Number(mins?.[r.id]) || 0), 0), R = 14, L = 2 * Math.PI * R;
    const one = (r) => {
      const v = Math.max(0, Number(mins?.[r.id]) || 0), f = total ? v / total : 0, lbl = `${r.name}: ${hmin(v)} сегодня`;
      return `<span class="nk-rr" role="img" aria-label="${esc(lbl)}" title="${esc(lbl)}"><span class="nk-rrg"><svg class="nk-rg" viewBox="0 0 32 32" aria-hidden="true"><circle class="tr" cx="16" cy="16" r="${R}"/>${f > 0 ? `<circle class="vl" cx="16" cy="16" r="${R}" stroke-dasharray="${(L * f).toFixed(2)} ${L.toFixed(2)}"/>` : ""}</svg>${I(r.icon)}</span><span class="nk-num">${hmin(v)}</span></span>`;
    };
    return { total, html: ROLES_V3.map(one).join("") };
  }
  function fkPanel(people) {
    const f = h.fokus?.(); if (!f) return "";
    const rt = rolesToday(f.minutes);
    const pick = fokusPick(f.items || [], { dayRole: f.dayRole || null, today: f.today, now: Date.now() }, V.fk);
    V.fkFirst = pick[0]?.x || null;
    const row = (p) => {
      const t = plainTitle(p.title), why = String(p.why || "").split(" · ")[0];
      return `<div class="nk-fr" data-k="fk:${esc(p.workId)}">
        <button class="nk-frt" data-card="w:w${esc(p.workId)}" data-dr="focus-title" title="${esc(t)}">${esc(t)}</button>
        <button class="nk-take" data-nktake="${esc(p.workId)}" aria-label="Взять: ${esc(t)}">Взять</button>
        <span class="nk-why" data-dr="text">${esc(why)}</span></div>`;
    };
    const body = pick.length ? `<div class="nk-f3" data-k="f3">${pick.map(row).join("")}</div>
        ${pick.length > 1 || (f.total || 0) > 1 ? `<button class="nk-other" data-k="other" data-nkfk="next">${I("shuffle")}<span>Другую</span></button>` : ""}`
      : `<p class="nk-note">${f.connected === false ? "Накопитель сейчас не ответил. Обновлю сам." : f.loading ? "Загружаю задачи…" : "Свободно: всё, что ждало, разобрано."}</p>`;
    return `<aside class="nk-fk${people ? " dt" : ""}" data-k="fk" aria-label="Сегодня и три важные задачи">
      <div class="nk-fh"><h2 data-dr="section">Сегодня</h2><span class="nk-sum">${f.rolesOn === false ? "нет данных" : hmin(rt.total)}</span></div>
      <div class="nk-rt" role="group" aria-label="Время по ролям сегодня">${rt.html}</div>
      <div class="nk-fsep" aria-hidden="true"></div>
      <div class="nk-fh nk-fh2"><h2 data-dr="section"><span class="dt">Важное</span><span class="ph">Сейчас</span></h2></div>
      <p class="nk-calm" data-dr="text">По долгому эффекту и срокам</p>
      ${body}</aside>`;
  }

  function model() {
    const depts = h.depts() || [];
    if (V.dept && !depts.some((d) => d.id === V.dept)) V.dept = "";
    const src = h.src(), staff = h.staff() || [];
    const mineM = buildMine({ ...src, staff, dept: V.dept, deptOf: taskDept, fresh: freshKeys() });
    const peopleM = buildPeople(staff, { dept: V.dept, today: src.today, now: src.now });
    return { mineM, peopleM, depts, staff, src };
  }

  /** opt.embed — Накопитель внутри главной (app/home3.js, рисунок glavnaya-v3): без «назад», темы, панели Фокусника и легенды. */
  function view(opt = {}) {
    const emb = !!opt.embed;
    const { mineM, peopleM, depts, staff, src } = model();
    const people = V.view === "people";
    V.done = mineM.done; V.doneN = mineM.done.length;
    V.order = people ? peopleM.order : mineM.order;
    const st = h.staffState();
    const cols = people ? peopleM.cols : mineM.cols;
    const seg = (id, label, n) => `<button role="tab" aria-selected="${V.view === id}" class="${V.view === id ? "on" : ""}" data-nkview="${id}">${label}<span class="nk-cnt">${n ?? ""}</span></button>`;
    const whose = `${seg("mine", "Мои", mineM.mine)}${seg("people", "Сотрудники", st.connected ? peopleM.total : null)}`;
    const counts = deptCounts(depts, [...(src.work?.tasks || []).filter((t) => t.status !== "done"), ...(src.personal || []).filter((t) => t.status !== "done")], staff, taskDept, src.now);
    const dname = V.dept ? depts.find((d) => d.id === V.dept)?.name || "" : "";
    const deptMenu = V.deptOpen ? `<div class="nk-menu" role="menu" aria-label="Отделы">${[["", "Все отделы", null], ...depts.filter((d) => d.id !== "other" || counts.other).map((d) => [d.id, d.name, counts[d.id]])]
      .map(([id, nm, n]) => `<button role="menuitemradio" aria-checked="${V.dept === id}" data-nkdept="${esc(id)}"><span>${esc(nm)}</span>${n != null ? `<span class="nk-cnt">${n}</span>` : ""}${V.dept === id ? I("check") : ""}</button>`).join("")}</div>` : "";
    // тема — одна кнопка: нажатие переключает по кругу Тёмная → Средняя → Светлая (рисунок 03c)
    const th = THEMES_NK.find((t) => t[0] === h.theme()) || THEMES_NK[0], nx = THEMES_NK[(THEMES_NK.indexOf(th) + 1) % THEMES_NK.length];
    const themeBtn = `<button class="nk-ib dt" data-v3theme="${nx[0]}" aria-label="Тема: ${th[2]}. Поменять на «${nx[2]}»" title="Тема: ${th[2]}">${I(th[1])}</button>`;
    let body;
    if (people && !st.connected) body = `<p class="nk-note nk-wide">${esc(st.loading ? "Загружаю поручения…" : `Рабочая система сейчас не ответила${st.error ? " (" + st.error + ")" : ""}. Обновлю сам.`)}</p>`;
    else if (people && !cols.length) body = `<p class="nk-note nk-wide">${V.dept ? "В этом отделе поручений нет." : "Поручений сотрудникам нет."}</p>`;
    else body = cols.map((c, i) => colHtml(c, i, people)).join("");
    const chips = cols.map((c, i) => `<button class="nk-chip" role="tab" data-k="${esc(c.id)}" data-nkcol="${i}">${esc(c.name)}${(people ? c.late : c.dot) ? `<span class="nk-dot" aria-label="есть что посмотреть"></span>` : ""}</button>`).join("");
    // легенда (03c): одна строка, 8 одноцветных значков одного размера — роли ×4 | состояния ×3 | срок
    const lg = (icn, nm, full = "") => `<span class="nk-lg"${full ? ` title="${esc(full)}"` : ""}><span class="nk-lc" aria-hidden="true">${icn}</span>${nm}</span>`;
    return `<div class="nk${emb ? " nk-emb" : ""}"><div class="nk-wrap">
      <header class="nk-top">
        ${emb ? `<span class="nk-hi" aria-hidden="true">${I("inbox")}</span><h2 class="nk-h2" data-dr="section">Накопитель</h2>`
          : `<button class="nk-ib nk-back" data-go="home" aria-label="Пункт управления" title="Пункт управления">${I("left")}</button>
        <h1 data-dr="title">Накопитель</h1>`}
        <div class="nk-seg nk-whose dt" role="tablist" aria-label="Чьи задачи">${whose}</div>
        <div class="nk-dd"><button class="nk-btn ghost dt" data-nkdeptopen="1" aria-haspopup="menu" aria-expanded="${V.deptOpen}">${I("filter")}<span>${esc(dname || "Все отделы")}</span>${I("down")}</button>
          <button class="nk-ib ph${V.dept ? " on" : ""}" data-nkdeptopen="1" aria-haspopup="menu" aria-expanded="${V.deptOpen}" aria-label="Отделы: ${esc(dname || "все")}">${I("filter")}</button>${deptMenu}</div>
        <span class="nk-sp"></span>
        ${V.rl.st === "ok" ? `<span class="nk-rl dt" role="status">Обновлено ${esc(hhmmW(V.rl.at))}</span>` : V.rl.st === "bad" ? `<span class="nk-rl bad dt" role="status">Не обновилось — нет связи</span>` : ""}
        <button class="nk-ib dt${V.rl.st === "busy" ? " busy" : ""}" data-act="reload" aria-label="${V.rl.st === "busy" ? "Обновляю…" : "Обновить"}" title="Обновить"${V.rl.st === "busy" ? " disabled" : ""}>${I("refresh")}</button>
        ${emb ? "" : themeBtn}
        <button class="nk-btn fill dt" data-nk="add:">${I("plus")}<span>Задача</span></button>
        <button class="nk-ib fill ph" data-nk="add:" aria-label="Добавить задачу">${I("plus")}</button>
      </header>
      <div class="nk-seg nk-whose ph" role="tablist" aria-label="Чьи задачи">${whose}</div>
      ${V.dept ? `<p class="nk-focus">${I("target")}<span>Только отдел «${esc(dname)}»</span><button class="nk-link" data-nkdept="">Все отделы</button></p>` : emb ? "" : h.alerts()}
      <div class="nk-colnav dt"><div class="nk-chips" role="tablist" aria-label="Колонки">${chips}</div><span class="nk-sp"></span>
        <button class="nk-ib" data-nkstep="-1" aria-label="Колонки левее">${I("left")}</button><button class="nk-ib" data-nkstep="1" aria-label="Колонки правее">${I("right")}</button></div>
      <div class="nk-main">
        ${emb ? "" : fkPanel(people)}
        <div class="nk-bw"><div class="nk-dots ph" aria-hidden="true">${cols.map(() => "<i></i>").join("")}</div>
        <div class="nk-board" id="nk-board" data-dr-hscroll>${body}</div></div>
      </div>
      ${emb ? "" : `<footer class="nk-legend dt" aria-label="Что значат значки">${ROLES_V3.map((r) => lg(I(r.icon), r.id === "fde" ? "FDE" : r.name, r.id === "fde" ? "Forward Deployed Engineer" : "")).join("")}
        <span class="nk-sep" aria-hidden="true"></span>${lg(stSvg("new"), STATES.new)}${lg(stSvg("go"), STATES.go)}${lg(`<span class="st-bad">${stSvg("bad")}</span>`, STATES.bad)}
        <span class="nk-sep" aria-hidden="true"></span>${lg(`<span class="late">${I("cal")}</span>`, "срок прошёл или сегодня")}</footer>`}
    </div></div>`;
  }

  // ── после отрисовки: прокрутка доски, подсветка колонок, точки ──
  function bind() {
    const b = document.getElementById("nk-board"); if (!b) return;
    if (V.jump != null) {
      const el = b.querySelector(`[data-col="${V.jump}"]`); V.jump = null;
      if (el) V.sl[V.view] = el.offsetLeft - b.firstElementChild.offsetLeft;
    }
    b.scrollLeft = V.sl[V.view] || 0;
    b.onscroll = () => { V.sl[V.view] = b.scrollLeft; sync(); };
    if (V.go) goFresh(b);
    sync();
    if (V.sheet) refreshSheet();
  }
  /** 03.11: после «Добавить» — к новой карточке: доска вбок к её колонке, страница вниз / вверх до карточки. */
  function goFresh(b) {
    const card = b.querySelector(`.nk-card[data-card="${CSS.escape(V.go)}"]`);
    if (!card) {
      // не видна из-за фильтра отдела — один раз показать все отделы, иначе бросить
      if (V.dept) { V.dept = ""; lset("chip", ""); setTimeout(() => h.repaint(), 0); } else V.go = null;
      return;
    }
    V.go = null;
    const col = card.closest(".nk-col"); if (!col) return;
    // вбок: колонка — к левому краю доски; у конца доски туда не долистать — тогда с ближайшей колонки слева,
    // чтобы и новая, и соседняя были видны целиком (а не срезанный край)
    const base = b.firstElementChild.offsetLeft, max = b.scrollWidth - b.clientWidth, at = col.offsetLeft - base;
    let left = at;
    if (at > max) {
      const right = at + col.offsetWidth;
      const starts = [...b.querySelectorAll(".nk-col")].map((c) => c.offsetLeft - base).filter((s) => s <= max && right - s <= b.clientWidth);
      left = starts.length ? Math.max(...starts) : max;
    }
    V.sl[V.view] = left; b.scrollLeft = left;
    // вниз / вверх: карточка не в верхних двух третях экрана — шапка её колонки к верху страницы
    const m = b.closest(".main");
    if (!m) { card.scrollIntoView({ block: "nearest" }); return; }
    const r = card.getBoundingClientRect(), mr = m.getBoundingClientRect();
    if (r.top < mr.top || r.bottom > mr.top + mr.height * 0.66) m.scrollTop += (col.querySelector(".nk-chd") || card).getBoundingClientRect().top - mr.top - 8;
  }
  function sync() {
    const b = document.getElementById("nk-board"); if (!b) return;
    const br = b.getBoundingClientRect(), cols = [...b.querySelectorAll(".nk-col")];
    const chips = [...document.querySelectorAll(".nk-chip")], dots = [...document.querySelectorAll(".nk-dots i")];
    const pad = parseFloat(getComputedStyle(b).paddingLeft) || 0;
    let first = -1;
    // 01.11 (владелец, трекпад): колонки НЕ прячутся, когда край доски их срезает — листаются плавно, по пикселю, как в Todoist.
    // Подсветка имени — у колонки, видной больше чем наполовину.
    cols.forEach((c, i) => {
      const r = c.getBoundingClientRect(), seen = Math.min(r.right, br.right) - Math.max(r.left, br.left + pad), vis = seen > r.width / 2;
      // колонку целиком за краем доски не рисуем (её не видно; без этого и проверка экрана, и диктор видят «скрытое»);
      // срезанную краем — рисуем всегда: первый же пиксель въезжает сразу (scroll приходит до отрисовки кадра)
      c.style.visibility = r.right <= br.left || r.left >= br.right ? "hidden" : "";
      chips[i]?.classList.toggle("on", vis); chips[i]?.setAttribute("aria-selected", String(vis));
      if (vis && first < 0) first = i;
    });
    if (first < 0) first = cols.findIndex((c) => c.getBoundingClientRect().right > br.left + pad + 8);
    dots.forEach((d, i) => d.classList.toggle("on", i === first));
    const pv = document.querySelector('[data-nkstep="-1"]'), nx = document.querySelector('[data-nkstep="1"]');
    if (pv) pv.disabled = b.scrollLeft < 4;
    if (nx) nx.disabled = b.scrollLeft + b.clientWidth >= b.scrollWidth - 4;
  }
  function scrollToCol(i) {
    const b = document.getElementById("nk-board"), c = b?.querySelectorAll(".nk-col")[i];
    if (c) b.scrollTo({ left: c.offsetLeft - b.firstElementChild.offsetLeft, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  function step(dir) {
    const b = document.getElementById("nk-board"), c = b?.querySelector(".nk-col"); if (!c) return;
    const gap = parseFloat(getComputedStyle(b).columnGap) || 16;
    b.scrollBy({ left: dir * (c.offsetWidth + gap), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  // ── перетаскивание карточки мышью и пальцем (01.11): «Мои» — между колонками состояний. Что можно и куда — h.dropAct
  // (то же правило и то же действие taskAct, что у прежнего стола: «Входящие» / «Общий список» / «Личное» ↔ «В работе»).
  // Мышь — после сдвига на 6 px; палец — долгое нажатие 350 мс (иначе это прокрутка). У края доски — прокрутка вбок.
  // «Сотрудники» не перетаскиваются: переназначить поручение в рабочей системе нечем (в витрине owner-feed такой операции нет).
  const D = { st: null, on: false, ghost: null, over: null, raf: 0, x: 0, y: 0, eat: 0 };
  const boardEl = () => document.getElementById("nk-board");
  function dropAt(x, y) {
    const el = document.elementFromPoint(x, y)?.closest?.(".nk-col[data-drop]");
    return el && h.dropAct?.(D.st.key, el.dataset.drop) ? el : null;
  }
  function dBegin() {
    const c = D.st.card, r = c.getBoundingClientRect();
    D.on = true; D.dx = D.st.x - r.left; D.dy = D.st.y - r.top;
    const g = c.cloneNode(true); g.className = "nk-card nk-ghost"; g.removeAttribute("tabindex"); g.removeAttribute("data-card"); g.setAttribute("aria-hidden", "true");
    g.style.width = r.width + "px"; document.querySelector(".nk")?.appendChild(g); D.ghost = g;
    c.classList.add("dragging"); boardEl()?.classList.add("dnd");
    try { navigator.vibrate?.(8); } catch { /* нет вибрации */ }
    dMove(D.st.x, D.st.y); D.raf = requestAnimationFrame(dEdge);
  }
  function dMove(x, y) {
    D.x = x; D.y = y;
    if (D.ghost) D.ghost.style.transform = `translate(${x - D.dx}px,${y - D.dy}px) rotate(1.5deg)`;
    const z = dropAt(x, y);
    if (z !== D.over) { D.over?.classList.remove("over"); z?.classList.add("over"); D.over = z; }
  }
  function dEdge() { // у края доски — листать колонки (на телефоне видна одна)
    if (!D.on) return;
    const b = boardEl();
    if (b) { const r = b.getBoundingClientRect(), e = Math.min(56, r.width / 6); if (D.x < r.left + e) b.scrollLeft -= 14; else if (D.x > r.right - e) b.scrollLeft += 14; }
    const m = document.getElementById("main");
    if (m) { if (D.y < 64) m.scrollTop -= 12; else if (D.y > innerHeight - 64) m.scrollTop += 12; }
    dMove(D.x, D.y); D.raf = requestAnimationFrame(dEdge);
  }
  function dEnd(drop) {
    clearTimeout(D.st?.timer); cancelAnimationFrame(D.raf);
    const st = D.st, z = drop && D.on ? D.over : null, was = D.on;
    D.ghost?.remove(); D.ghost = null; D.over?.classList.remove("over"); D.over = null;
    st?.card.classList.remove("dragging"); boardEl()?.classList.remove("dnd");
    D.st = null; D.on = false;
    if (was) D.eat = Date.now(); // клик после перетаскивания не открывает карточку
    if (z) { const act = h.dropAct?.(st.key, z.dataset.drop); if (act) h.move?.(st.key, act); }
  }
  if (typeof document !== "undefined" && !globalThis.__nkDrag) {
    globalThis.__nkDrag = true;
    document.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || D.st) return;
      const c = e.target.closest?.(".nk-card[data-drag]"); if (!c || e.target.closest("button,a,input")) return;
      D.st = { key: c.dataset.drag, card: c, x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse", id: e.pointerId };
      if (D.st.touch) D.st.timer = setTimeout(() => { if (D.st && !D.on) dBegin(); }, 350);
    });
    document.addEventListener("pointermove", (e) => {
      if (!D.st || e.pointerId !== D.st.id) return;
      const far = Math.hypot(e.clientX - D.st.x, e.clientY - D.st.y);
      if (!D.on) {
        if (D.st.touch) { if (far > 8) dEnd(false); return; } // палец поехал раньше — это прокрутка
        if (far < 6) return;
        dBegin();
      }
      e.preventDefault(); dMove(e.clientX, e.clientY);
    });
    document.addEventListener("pointerup", (e) => { if (D.st && e.pointerId === D.st.id) dEnd(true); });
    document.addEventListener("pointercancel", (e) => { if (D.st && e.pointerId === D.st.id && !D.on) dEnd(false); });
    document.addEventListener("touchmove", (e) => { if (!D.on) return; e.preventDefault(); const t = e.touches[0]; if (t) dMove(t.clientX, t.clientY); }, { passive: false });
    document.addEventListener("touchend", (e) => { if (D.on) { const t = e.changedTouches[0]; if (t) dMove(t.clientX, t.clientY); dEnd(true); } });
    document.addEventListener("contextmenu", (e) => { if (D.st?.touch) e.preventDefault(); });
    document.addEventListener("click", (e) => { if (Date.now() - D.eat < 400 && e.target.closest?.(".nk")) { e.stopPropagation(); e.preventDefault(); } }, true);
    document.addEventListener("keydown", (e) => { if (D.on && e.key === "Escape") dEnd(false); });
    addEventListener("resize", () => sync());
    // трекпад (01.11, владелец): свайп вбок по доске у последней колонки уводил браузер «назад / вперёд» — у края доски свайп гасим
    // (вместе с overscroll-behavior-x в app/nakopitel.css). 04.11 (владелец: «вбок ничего не листается»): свайп вбок над шапкой,
    // навигатором колонок, полями и легендой Накопителя листает ту же доску, а не пропадает. Вертикаль и щипок — всегда браузеру.
    document.addEventListener("wheel", (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      const nk = e.target.closest?.(".nk"); if (!nk || e.target.closest("input,textarea,select")) return;
      const b = nk.querySelector(".nk-board");
      if (!b) { e.preventDefault(); return; }
      const max = b.scrollWidth - b.clientWidth, can = (e.deltaX < 0 && b.scrollLeft > 0) || (e.deltaX > 0 && b.scrollLeft < max - 1);
      if (b.contains(e.target) && can) return; // над доской — листает сам браузер
      e.preventDefault();
      if (can) b.scrollLeft += e.deltaX * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? b.clientWidth : 1);
    }, { passive: false });
  }

  // ── окна поверх (#layer): Восстановление целиком, Все агенты, новая задача. Карточки — только окно задачи 9a ──
  function layer() { return document.getElementById("layer"); }
  function sheetWrap(title, inner, cls = "") {
    return `<div class="mscrim" data-act="close-layer"></div><div class="nk-sheet ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="nk-sh-h"><h2>${esc(title)}</h2><button class="nk-ib" data-act="close-layer" aria-label="Закрыть">${I("x")}</button></div><div class="nk-sh-b">${inner}</div></div>`;
  }
  function addSheet() {
    const a = V.add;
    const chip = (attr, on, label, inner) => `<button type="button" class="nk-chip2${on ? " on" : ""}" ${attr} aria-pressed="${on}" aria-label="${esc(label)}">${inner}</button>`;
    return sheetWrap("Новая задача", `<form id="nk-add" class="nk-form" autocomplete="off">
      <input id="nk-add-t" maxlength="300" placeholder="Название задачи" aria-label="Название задачи" value="${esc(a.title)}">
      <textarea id="nk-add-d" rows="3" maxlength="4000" placeholder="Описание" aria-label="Описание">${esc(a.detail)}</textarea>
      <div class="nk-row">${chip('data-nkadd="due:"', !a.due, "Без срока", "Без срока")}${chip('data-nkadd="due:today"', a.due === "today", "Сегодня", I("cal") + "Сегодня")}${chip('data-nkadd="due:tomorrow"', a.due === "tomorrow", "Завтра", "Завтра")}</div>
      <div class="nk-row">${["p1", "p2", "p3", "p4"].map((p) => chip(`data-nkadd="prio:${p}"`, a.prio === p, "Приоритет: " + PRL[p], `<span class="nk-pr ${p}"><span></span></span>`)).join("")}
</div>
      <div class="nk-row">${ROLES_V3.map((r) => chip(`data-nkadd="role:${r.id}"`, a.role === r.id, "Роль: " + r.name, `<span class="nk-ri ${RCLS[r.id]}">${I(r.icon)}</span>`)).join("")}</div>
      <div class="nk-row">${chip('data-nkadd="where:list"', a.where === "list", "В «Личное»", I("user") + "Личное")}${chip('data-nkadd="where:work"', a.where === "work", "Сразу в работу", I("playc") + "В работу")}
        <span class="nk-sp"></span><button class="nk-btn fill" id="nk-add-go"${V.busy ? " disabled" : ""}>${I("plus")}<span>Добавить</span></button></div></form>`, "add");
  }
  function refreshSheet() {
    const l = layer(); if (!l || !V.sheet) return;
    const k = V.sheet.kind;
    if (k === "add") return; // форма не перерисовывается сама: не стираем набранное
    if (k === "rest") { const sc = l.querySelector(".nk-sh-b")?.scrollTop; l.innerHTML = sheetWrap("Восстановление", h.restBody(), "wide"); if (sc) l.querySelector(".nk-sh-b").scrollTop = sc; h.restBind(); }
  }
  function openSheet(kind, id = null) {
    if (kind === "add") V.add = V.add || { title: "", detail: "", due: "", prio: "p4", role: "", where: "list" };
    V.sheet = { kind, id };
    const l = layer(); if (!l) return;
    if (kind === "add") { l.innerHTML = addSheet(); bindAdd(); document.getElementById("nk-add-t")?.focus(); }
    else refreshSheet();
  }
  function syncAdd() {
    if (!V.add) return;
    const t = document.getElementById("nk-add-t"), d = document.getElementById("nk-add-d");
    if (t) V.add.title = t.value; if (d) V.add.detail = d.value;
  }
  function bindAdd() {
    const f = document.getElementById("nk-add"); if (!f) return;
    f.oninput = syncAdd;
    f.onsubmit = async (e) => {
      e.preventDefault(); syncAdd();
      if (!V.add.title.trim() || V.busy) { document.getElementById("nk-add-t")?.focus(); return; }
      V.busy = true; const go = document.getElementById("nk-add-go"); if (go) go.disabled = true;
      const ok = await h.addTask({ ...V.add, title: V.add.title.trim(), detail: V.add.detail.trim() });
      V.busy = false;
      if (ok) {
        // 03.11: новая — первой в своей колонке; вид «Мои», доска листается к ней, страница — к карточке, карточка подсвечивается
        if (ok.id != null) { markFresh("p:" + ok.id); if (V.view !== "mine") { V.view = "mine"; lset("nkview", "mine"); } }
        V.add = null; h.closeLayer(); h.repaint();
      } else if (go) go.disabled = false;
    };
  }

  /** Клик → true, если обработан. */
  function onClick(e) {
    const inLayer = e.target.closest?.("#layer");
    if (inLayer) {
      const a = e.target.closest("[data-nkadd],[data-nkhide]");
      if (a?.dataset.nkadd && V.sheet?.kind === "add") {
        syncAdd(); const [k, v] = a.dataset.nkadd.split(":");
        V.add[k] = k === "role" && V.add.role === v ? "" : v;
        layer().innerHTML = addSheet(); bindAdd(); return true;
      }
      if (a?.dataset.nkhide) { h.hideWait(a.dataset.nkhide); V.sheet = null; h.closeLayer(); h.repaint(); return true; }
      return false;
    }
    if (!e.target.closest?.(".nk")) return false;
    const b = e.target.closest("[data-nkview],[data-nkdeptopen],[data-nkdept],[data-nkcol],[data-nkstep],[data-nkdone],[data-nksheet],[data-nkhide],[data-nk],[data-nktake],[data-nkfk]");
    if (!b) { if (V.deptOpen) { V.deptOpen = false; h.repaint(); return true; } return false; }
    const d = b.dataset;
    if (d.nkview) { V.view = d.nkview; lset("nkview", V.view); V.deptOpen = false; h.repaint(); return true; }
    if (d.nkdeptopen) { V.deptOpen = !V.deptOpen; h.repaint(); if (V.deptOpen) document.querySelector(".nk-menu button")?.focus(); return true; }
    if (d.nkdept !== undefined) { V.dept = d.nkdept; lset("chip", V.dept); V.deptOpen = false; V.sl = { mine: 0, people: 0 }; h.repaint(); return true; }
    if (V.deptOpen) { V.deptOpen = false; h.repaint(); }
    if (d.nkcol) { scrollToCol(+d.nkcol); return true; }
    if (d.nkstep) { step(+d.nkstep); return true; }
    if (d.nkdone) { V.showDone = !V.showDone; h.repaint(); return true; }
    if (d.nksheet) { openSheet(d.nksheet); return true; }
    if (d.nkhide) { h.hideWait(d.nkhide); h.repaint(); return true; }
    if (d.nk) { openNk(d.nk); return true; }
    if (d.nktake) { h.take?.(+d.nktake); return true; }
    if (d.nkfk) { if (V.fkFirst) h.fkSkip?.(V.fkFirst); V.fk++; h.repaint(); return true; }
    return false;
  }
  function openNk(v) { if (v.startsWith("add:")) openSheet("add"); } // карточки — data-card (окно задачи 9a, app.js openCard)
  function onKey(e) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "");
    if (V.deptOpen && e.key === "Escape") { V.deptOpen = false; h.repaint(); return true; }
    if (layer()?.innerHTML) return false;
    if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && /^[qй]$/i.test(e.key)) { e.preventDefault(); openSheet("add"); return true; }
    if (!typing && e.key === "Enter" && e.target?.dataset?.nk) { e.preventDefault(); openNk(e.target.dataset.nk); return true; }
    return false;
  }
  /** Нарисовать Накопитель в host: первый раз — целиком, дальше — сверкой (morph), без мигания карточек. */
  function paint(host) {
    const html = view(), cur = host.firstElementChild;
    if (!cur || !cur.classList.contains("nk") || host.childElementCount !== 1) { host.innerHTML = html; return; }
    const tpl = document.createElement("template"); tpl.innerHTML = html.trim();
    const next = tpl.content.firstElementChild;
    if (next) morph(cur, next); else host.innerHTML = html;
  }
  /** «Обновить» (01.11, владелец: «нажал — и непонятно, что было»): p — обещание загрузки, true = всё пришло. */
  function reloading(p) {
    if (V.rl.st === "busy") return;
    V.rl = { st: "busy", at: 0 }; h.repaint();
    Promise.resolve(p).then((ok) => ok !== false, () => false).then((ok) => {
      V.rl = { st: ok ? "ok" : "bad", at: Date.now() }; h.repaint();
      if (ok) { const at = V.rl.at; setTimeout(() => { if (V.rl.at === at && V.rl.st === "ok") { V.rl = { st: "", at: 0 }; h.repaint(); } }, 6000); }
    });
  }
  return {
    view, paint, bind, reloading, onClick, onKey, sync, order: () => V.order,
    /** Прежняя ссылка стола (data-jump) → колонка или вид «Сотрудники» («Агенты» — кабинет, app.js). */
    jump(id) {
      const to = JUMP[id] || id;
      if (to === "people") { V.view = "people"; lset("nkview", "people"); return; }
      V.view = "mine"; lset("nkview", "mine");
      V.jump = to;
    },
    afterJump() { if (V.openAfter) { const k = V.openAfter; V.openAfter = null; openSheet(k); } },
    sheet: () => V.sheet, closeSheet: () => { V.sheet = null; },
    openSheet,
  };
}
