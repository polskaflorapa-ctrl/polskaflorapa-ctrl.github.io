// CEOroom v3 «Пункт управления»: роли задач, «почему эта» Фокусника, режим разработки, канбан «Задачи», тема, время по ролям.
// Ноу-хау Владимира 31.10 ((закрытая папка)/nou-hau-roli-i-fokus-2026-10-31.md): каждую задачу делаешь из одной роли —
// Собственник, Менеджер, Специалист, Forward Deployed Engineer (FDE, строит систему). Роль ставит владелец (task_role) или
// предлагает Фокусник по правилам (системное / код → fde, люди / контроль → manager, стратегия / деньги → owner).
// Тон Фокусника — без давления: «Не срочно — можешь не делать, но рекомендую: …» (никакого красного «срочно»).
// Только логика и данные, без DOM: вёрстка — app/home.js, проверки — tests/roles_test.ts. Сервер — owner-app-data/taskroles.ts,
// SQL — supabase/private/017_task_roles.sql (без 017 роли только предлагаются, время по ролям — 0).

import { areaOf, claudeBusy, colOf, hangLabel, waitLabel } from "./kanban.js";
import { splitTitle } from "./task-title.js";

export const ROLES_V3 = Object.freeze([
  { id: "owner", name: "Собственник", short: "Собственник", icon: "crown", about: "стратегия, планы, деньги" },
  { id: "manager", name: "Менеджер", short: "Менеджер", icon: "work", about: "люди, оргструктура, контроль" },
  { id: "specialist", name: "Специалист", short: "Специалист", icon: "clip", about: "работа в своей теме" },
  { id: "fde", name: "Forward Deployed Engineer", short: "FDE", icon: "code", about: "строит систему: код, агенты, процессы" },
]);
export const ROLE_V3 = Object.fromEntries(ROLES_V3.map((r) => [r.id, r]));
export const isRoleV3 = (v) => typeof v === "string" && Object.hasOwn(ROLE_V3, v);
/** Роли личных задач (005: specialist / manager / owner / recovery), которые совпадают с ролями v3. */
const PERSONAL_SAME = new Set(["owner", "manager", "specialist"]);

export const ROLE_ICONS = {
  crown: '<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>',
  clip: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  code: '<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>',
  half: '<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  box: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"/>',
  video: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  scroll: '<path d="M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/>',
  cpu: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
  building: '<rect width="16" height="20" x="4" y="2" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  checkc: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  hash: '<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/>',
  timer: '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  dots: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  arrowup: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  edit: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/>',
};

const DAY = 86_400_000;
const PR = { p1: 0, p2: 1, p3: 2, p4: 3 };

/** Ссылка задачи: «w<id>» — рабочий накопитель, «p<id>» — личная. */
export const refOf = (t) => (t?.source === "work" || t?.work_id ? "w" + t.work_id : "p" + t?.id);

// ── роль: метка владельца или правило Фокусника ──
// границы слов для кириллицы — через \p{L} (\b в JS понимает только латиницу)
const OWNER_RE = /стратег|(?<!\p{L})цел(?:ь|и|ей|ям)(?!\p{L})|(?<!\p{L})план(?:ы|а|ов)?(?!\p{L})|планир|бюджет|деньг|финанс|инвест|(?<!\p{L})цен[аыу](?!\p{L})|прибыл|выручк|налог|(?<!\p{L})банк|кредит|лизинг|покупк|купить|продать|франшиз|юрист|договор|аннекс|umow|автосалон|собственник|стоимост|(?<!\p{L})zus(?!\p{L})|(?<!\p{L})vat(?!\p{L})|księg|бухгалт|страхов|аренд|домен/iu;
const MANAGER_RE = /(?<!\p{L})паш[аеиу](?!\p{L})|кристин|maciej|мацей|(?<!\p{L})анн[аеыу](?!\p{L})|сотрудник|команд[аеыу]|поручи|контрол|спрос(?:и|ить)|нанять|найм|(?<!\p{L})hr(?!\p{L})|отдел|менеджер|(?<!\p{L})люд(?:и|ей|ям)(?!\p{L})|встреч|созвон|звонок|позвонить|ответить|оценк[аи] кода|регламент|обучен|бригад|ekip|руковод|актуально ли|делегир/iu;
const PERSON_RE = /^\s*(?:паш[аеиу]|кристин[аеыу]?|maciej|мацей|анн[аеыу]|ann[ay]|сотрудник\p{L}*)\s*:/iu;
const SPEC_RE = /оценк|осмотр|wycen|дерев|замер|выезд|дендро|arbor|снять видео|монтаж|ролик|написать текст|статью/i;

/** Роль по правилам: системное / код → fde; деньги и стратегия → owner; люди и контроль → manager; работа в теме → specialist. */
// префикс «[Люди]», «[Паша]», «[Оценщики]», «[Кадры]»… — задача про людей (31.10: такие уходили в FDE и попадали в режим разработки)
const PEOPLE_TAG_RE = /^(?:люди|сотрудник|кадры|команд|персонал|hr(?!\p{L})|менеджер|бригад|brygad|оценщик|паш|паве|pawe|мачей|maciej|кристин|kristin|анн|ann[ay](?!\p{L})|александр|aleksandr|богдан|данил)/iu;
// про людей и оценщиков в тексте: оценка работы человека, руководитель, контроль, найм — не FDE, если нет постройки системы
// (имя человека в тексте системной задачи само по себе не делает её «про людей»: «правка Кристины в CRM» — это код)
const PEOPLE_RE = /оценк[аиу]\s+(?:его|её|ее|их|работы)|руководител\p{L}*\s+(?:оценщик|отдел|бригад|филиал)|проконтрол|нанять|найм|уволи|расста[её]м|испытательн|самостоятельн|ставк[уаи]\s/iu;
// FDE — только постройка системы: код, агенты, CEOroom, приложение
const BUILD_RE = /(?<!\p{L})код(?!\p{L})|приложени|экран|(?<!\p{L})(?:core|crm|erp|api|rag|ии|ai)(?!\p{L})|ceoroom|функци|интеграц|(?<!\p{L})бот|деплой|выкладк|supabase|github|дашборд|кнопк|уведомл|счётчик|видео|хранени|автоотправ|миграц|regex|\.ts(?!\p{L})|(?<!\p{L})тз(?!\p{L})/iu;

export function suggestRole(t, area) {
  const { text, tags } = splitTitle(t?.title);
  const s = `${text} ${t?.project || ""}`;
  // «[Люди] Паша: …», «[Оценщики] …» — задача про людей, даже в области «Система» и со словами про код и агентов
  if (tags.some((g) => PEOPLE_TAG_RE.test(g))) return { role: "manager", why: "люди и контроль" };
  // «Паша: …», «Кристина: …» — задача про человека (контроль, оценка работы), даже если в ней слова про код и агентов
  if (PERSON_RE.test(text)) return { role: "manager", why: "люди и контроль" };
  if (area === "system") {
    // в «Системе» про людей и оценщиков без постройки системы — управление, не FDE
    if (PEOPLE_RE.test(text) && !BUILD_RE.test(text)) return { role: "manager", why: "люди и контроль" };
    return { role: "fde", why: "системная задача: код, агенты, CEOroom" };
  }
  if (OWNER_RE.test(s)) return { role: "owner", why: "деньги, стратегия, договоры" };
  if (MANAGER_RE.test(s)) return { role: "manager", why: "люди и контроль" };
  if (SPEC_RE.test(s)) return { role: "specialist", why: "работа в своей теме" };
  return { role: "manager", why: "по умолчанию — управление компанией" };
}
/** Роль задачи: метка владельца (017) → роль личной задачи (005) → правило. src: owner | claude | rule. */
export function roleOf(t, area, roles) {
  const own = roles?.tasks?.[refOf(t)];
  if (own && isRoleV3(own.role)) return { role: own.role, src: own.by === "claude" ? "claude" : "owner", why: "" };
  if (t?.source !== "work" && PERSONAL_SAME.has(t?.role)) return { role: t.role, src: "owner", why: "" };
  const s = suggestRole(t, area);
  return { role: s.role, src: "rule", why: s.why };
}

/**
 * Одна модель задачи для экранов v3. work — S.work.all (рабочий накопитель), personal — личные задачи (owner_personal_tasks),
 * focus — данные доски 016 ({ tasks, unanswered }), roles — roles_board 017.
 * → [{ t, f, ref, kind: work|personal, area, col: new|work|review|done, busy, role, roleSrc, roleWhy, unanswered }]
 */
export function itemsOf(work, personal, focus, roles) {
  const ft = focus?.tasks || {}, un = focus?.unanswered || {};
  const out = [];
  for (const t of work || []) {
    const f = ft[t.work_id] || null, area = areaOf(t, f), r = roleOf(t, area, roles);
    out.push({ t, f, ref: refOf(t), kind: "work", area, col: colOf(t, f), busy: claudeBusy(t, f), role: r.role, roleSrc: r.src, roleWhy: r.why, unanswered: un[t.work_id] || 0 });
  }
  for (const t of personal || []) {
    if (t?.source === "work") continue;
    const area = areaOf(t, null), r = roleOf(t, area, roles);
    const col = t.status === "done" ? "done" : t.status === "in_progress" ? "work" : "new";
    out.push({ t, f: null, ref: refOf(t), kind: "personal", area, col, busy: false, role: r.role, roleSrc: r.src, roleWhy: r.why, unanswered: 0 });
  }
  return out;
}

// ── «почему эта» ──
const MON = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
export const dueLabel = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") ? `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}` : "");
/**
 * Причины, почему Фокусник предлагает эту задачу. Без давления: ни «срочно», ни красного.
 * → [{ icon, text (для экрана фокуса), short (для одной строки) }]
 */
export function reasonsOf(x, dayRole, today, now = Date.now()) {
  const out = [];
  if (x.col === "review") {
    const w = x.f?.stage_at ? waitLabel(x.f.stage_at, now) : "";
    out.push({ icon: "eye", text: "Claude закончил — нужна твоя проверка" + (w ? ` (ждёт ${w})` : ""), short: "ждёт твоей проверки" });
  } else {
    const h = hangLabel(x.t.created_at, now);
    if (h && h !== "сегодня") out.push({ icon: "hourglass", text: `Ждёт тебя ${h.replace(" дн", "")} дн`, short: `ждёт тебя ${h}` });
  }
  if (x.t.due && today && x.t.due <= today) {
    out.push(x.t.due < today ? { icon: "cal", text: `Срок был ${dueLabel(x.t.due)}`, short: `срок был ${dueLabel(x.t.due)}` } : { icon: "cal", text: "Срок сегодня", short: "срок сегодня" });
  }
  if (dayRole && x.role === dayRole) out.push({ icon: ROLE_V3[dayRole].icon, text: `Сегодня роль дня — ${ROLE_V3[dayRole].name}`, short: "роль дня", role: dayRole });
  if (x.t.priority === "p1" || x.t.priority === "p2") out.push({ icon: "flag", text: "Ты отметил её как важную", short: "важная" });
  if (!out.length) out.push({ icon: "listc", text: "Самая давняя из открытых", short: "самая давняя из открытых" });
  return out;
}
export const CALM = "Не срочно — можешь не делать, но рекомендую";
/** Одна строка «почему эта» для «Сейчас — одна задача». */
export const whyLine = (reasons) => `${CALM}: ${reasons.map((r) => r.short).join(" · ")}`;

const todayWarsaw = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
/**
 * Фокусник: кандидаты по порядку. Только рабочий накопитель (режим фокуса работает с ним), без закрытых и того, что делает Claude.
 * Сначала «ждёт проверки», потом задачи роли дня, потом срок сегодня или уже был, потом приоритет, потом дольше висит.
 * Порядок показан простыми словами на карточке Фокусника (app/fokusnik.js PASSPORT.pick) — менять вместе.
 */
/** @param {any[]} items @param {string | null} dayRole @param {string | null} [exceptRef] @param {string} [today] */
export function candidates(items, dayRole, exceptRef = null, today = todayWarsaw()) {
  const c = (items || []).filter((x) => x.kind === "work" && x.col !== "done" && !x.busy && x.ref !== exceptRef);
  const due = (x) => (x.t.due && x.t.due <= today ? 1 : 0);
  return c.sort((a, b) => (b.col === "review") - (a.col === "review") || (dayRole ? (b.role === dayRole) - (a.role === dayRole) : 0)
    || due(b) - due(a) || (PR[a.t.priority] ?? 3) - (PR[b.t.priority] ?? 3) || (a.t.created_at || "").localeCompare(b.t.created_at || ""));
}
/** «Сейчас — одна задача»: skip — сколько раз нажали «Другую» (по кругу). @param {any[]} items @param {string | null} dayRole @param {number} [skip] @param {string | null} [exceptRef] */
export function pickNow(items, dayRole, skip = 0, exceptRef = null) {
  const c = candidates(items, dayRole, exceptRef);
  return c.length ? c[((skip % c.length) + c.length) % c.length] : null;
}

// ── режим разработки (FDE): 3–5 задач ──
export const DEV_MAX = 5;
export const DEV_STAT = {
  review: { text: "Ждёт проверки", icon: "eye", tone: "orange" },
  busy: { text: "Claude делает", icon: "loader", tone: "accent" },
  work: { text: "В работе", icon: "play", tone: "accent" },
  done: { text: "Готово", icon: "checkc", tone: "green" },
  new: { text: "Новая", icon: "inbox", tone: "" },
};
export const devStat = (x) => (x.col === "review" ? "review" : x.col === "done" ? "done" : x.busy ? "busy" : x.col === "work" ? "work" : "new");
/** Полоса режима разработки: задачи роли FDE рабочего накопителя. Ждут проверки → Claude делает → в работе → готово за сутки; меньше 3 — добираем новыми. */
export function devStrip(items, now = Date.now()) {
  const fde = (items || []).filter((x) => x.kind === "work" && x.role === "fde");
  const rank = { review: 0, busy: 1, work: 2, done: 3 };
  const act = fde.filter((x) => devStat(x) !== "new" && (x.col !== "done" || now - Date.parse(x.t.done_at || "") < DAY))
    .sort((a, b) => rank[devStat(a)] - rank[devStat(b)] || (PR[a.t.priority] ?? 3) - (PR[b.t.priority] ?? 3) || (a.t.created_at || "").localeCompare(b.t.created_at || ""));
  const live = act.filter((x) => x.col !== "done"), done = act.filter((x) => x.col === "done");
  let strip = [...live, ...done].slice(0, DEV_MAX);
  if (strip.length < 3) {
    const fresh = fde.filter((x) => devStat(x) === "new").sort((a, b) => (PR[a.t.priority] ?? 3) - (PR[b.t.priority] ?? 3) || (a.t.created_at || "").localeCompare(b.t.created_at || ""));
    strip = [...live, ...fresh.slice(0, 3 - strip.length), ...done].slice(0, DEV_MAX);
  }
  return strip.map((x) => ({ ...x, stat: devStat(x) }));
}
/** Где ты остановился: последний комментарий владельца, последний ответ Claude (из owner_task_events), что дальше. */
export function whereStopped(events, stat) {
  const ev = events || [];
  const mine = [...ev].reverse().find((e) => e.who === "owner" && e.kind === "comment") || null;
  const claude = [...ev].reverse().find((e) => e.who === "claude" && (e.kind === "comment" || e.kind === "progress")) || null;
  const next = stat === "review" ? "Принять или дать правки" : stat === "busy" ? "Claude делает — пока проверь другую задачу" : stat === "done" ? "Готово — можно убрать из полосы" : "Дай Claude первый комментарий";
  return { mine, claude, next };
}
/** Что сделал Claude: последние сообщения и прогресс Claude по задаче (до 3, новые сверху). */
export const claudeDid = (events) => (events || []).filter((e) => e.who === "claude" && (e.kind === "comment" || e.kind === "progress" || e.kind === "status")).slice(-3).reverse();

// ── канбан «Задачи» (Система / Компания): Входящие · В работе · Ждёт других · Готово ──
export const BOARD_COLS = [
  { id: "inbox", title: "Входящие" },
  { id: "work", title: "В работе" },
  { id: "others", title: "Ждёт других" },
  { id: "done", title: "Готово" },
];
export const boardColOf = (x) => (x.col === "done" ? "done" : x.busy ? "others" : x.col === "work" || x.col === "review" ? "work" : "inbox");
/** filter: { area: "" | "system" | "company", role: "" | owner | manager | specialist | fde }. */
export function tasksBoard(items, filter = {}) {
  const shown = (items || []).filter((x) => (!filter.area || x.area === filter.area) && (!filter.role || x.role === filter.role));
  const byPr = (a, b) => (PR[a.t.priority] ?? 3) - (PR[b.t.priority] ?? 3) || (a.t.created_at || "").localeCompare(b.t.created_at || "");
  const cols = BOARD_COLS.map((c) => {
    const xs = shown.filter((x) => boardColOf(x) === c.id);
    xs.sort(c.id === "done" ? (a, b) => (b.t.done_at || "").localeCompare(a.t.done_at || "")
      : c.id === "work" ? (a, b) => (b.col === "review") - (a.col === "review") || byPr(a, b) : byPr);
    return { ...c, items: xs, n: xs.length };
  });
  const open = (items || []).filter((x) => x.col !== "done");
  const count = (pred) => open.filter(pred).length;
  return {
    cols, n: shown.filter((x) => x.col !== "done").length,
    areas: { "": open.length, system: count((x) => x.area === "system"), company: count((x) => x.area === "company") },
    roles: Object.fromEntries(ROLES_V3.map((r) => [r.id, count((x) => x.role === r.id && (!filter.area || x.area === filter.area))])),
  };
}
/** Проекты для быстрого добавления: из открытых задач (как метка «[CRM]» в начале заголовка рабочего накопителя). */
export function projectsOf(items) {
  const s = new Set();
  for (const x of items || []) { const m = /^\[([^\]]{1,24})\]/.exec(x.t.title || ""); if (m) s.add(m[1].trim()); }
  return [...s].sort((a, b) => a.localeCompare(b, "ru")).slice(0, 30);
}
/** Быстрое добавление → тело task_create (личная задача) + роль v3 отдельно (task_role после создания). */
export function quickTask(q, today) {
  const title0 = String(q?.title || "").replace(/\s+/g, " ").trim();
  if (!title0) return null;
  const project = String(q?.project || "").trim();
  const title = (project && !title0.startsWith("[") ? `[${project}] ` : "") + title0;
  if (title.length > 300) return null;
  const due = q?.due === "today" ? today : q?.due === "tomorrow" ? addDay(today, 1) : /^\d{4}-\d{2}-\d{2}$/.test(q?.due || "") ? q.due : null;
  /** @type {Record<string, any>} */
  const body = { action: "task_create", title, priority: PR[q?.prio] !== undefined ? q.prio : "p4", ...(due ? { due } : {}) };
  if (PERSONAL_SAME.has(q?.role)) body.role = q.role;
  return { body, role: isRoleV3(q?.role) ? q.role : null };
}
const addDay = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);

// ── время по ролям ──
/** «1:10» из минут. */
export const fmtMin = (m) => { const v = Math.max(0, Math.round(Number(m) || 0)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`; };
/** Полоса «Роль дня»: сегменты по ролям (только с временем > 0). Нет времени — пустая полоса (0, без выдумки). */
export function roleBar(minutes) {
  const segs = ROLES_V3.map((r) => ({ id: r.id, min: Math.max(0, Number(minutes?.[r.id]) || 0) })).filter((s) => s.min > 0);
  return { segs, total: segs.reduce((a, s) => a + s.min, 0) };
}

// ── тема: Светлая / Средняя / Тёмная ──
export const THEMES = Object.freeze([
  { id: "light", name: "Светлая", icon: "sun", color: "#f2f2f7" },
  { id: "warm", name: "Средняя", icon: "half", color: "#d6cfc4" },
  { id: "dark", name: "Тёмная", icon: "moon", color: "#000000" },
]);
export const THEME_KEY = "ceoroom.theme";
export function loadTheme(store = globalThis.localStorage) {
  try { const v = store?.getItem(THEME_KEY); return THEMES.some((t) => t.id === v) ? v : "dark"; } catch { return "dark"; }
}
export function saveTheme(id, store = globalThis.localStorage) {
  const v = THEMES.some((t) => t.id === id) ? id : "dark";
  try { store?.setItem(THEME_KEY, v); } catch { /* приватный режим */ }
  return v;
}
/** Тема на <html data-theme> + цвет строки состояния телефона. */
export function applyTheme(id, doc = globalThis.document) {
  if (!doc?.documentElement) return;
  doc.documentElement.dataset.theme = id;
  const th = THEMES.find((t) => t.id === id);
  doc.querySelectorAll?.('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", th?.color || "#000000"));
}

// ── отрезки времени помидора в задаче (owner-app-data focus_time) ──
export const SEG_FLUSH_MS = 2 * 60_000; // отправка раз в 2 мин: закрытая вкладка теряет не больше 2 минут
export const SEG_SPLIT_MS = 2.5 * 3_600_000; // сервер не берёт отрезки длиннее 3 ч — режем раньше
/**
 * Счётчик времени: start(ref, role, source) — пошла работа в задаче; stop() — пауза / выход / готово.
 * Отправляет тот же отрезок повторно (seg), сервер продлевает его. Без 017 (501 not_deployed) молча перестаёт слать.
 */
export function createTracker({ api, now = () => Date.now(), uuid = () => globalThis.crypto.randomUUID(), onFlush = () => {} }) {
  let cur = null, off = false;
  async function flush(final = false) {
    if (!cur) return;
    const c = cur, end = now();
    c.sent = end;
    if (final) cur = null;
    if (off || end - c.start < 15_000) return; // меньше 15 секунд не считаем
    try {
      await api("owner-app-data", { action: "focus_time", seg: c.seg, ref: c.ref, role: c.role, source: c.source, start: new Date(c.start).toISOString(), end: new Date(end).toISOString() });
      onFlush();
    } catch (e) { if (e?.message === "not_deployed") off = true; }
  }
  function start(ref, role, source = "focus") {
    if (cur && cur.ref === ref && cur.role === role && cur.source === source) return;
    if (cur) flush(true);
    cur = { seg: uuid(), ref, role, source, start: now(), sent: now() };
  }
  function stop() { if (cur) flush(true); }
  function tick() {
    if (!cur) return;
    const t = now();
    if (t - cur.start > SEG_SPLIT_MS) { const { ref, role, source } = cur; flush(true); start(ref, role, source); return; }
    if (t - cur.sent >= SEG_FLUSH_MS) flush(false);
  }
  return { start, stop, tick, active: () => (cur ? { ref: cur.ref, role: cur.role, source: cur.source } : null), disabled: () => off };
}

export async function loadRoles(api) {
  try { return (await api("owner-app-data", { action: "roles_board" })).roles || { connected: false, error: "нет данных" }; }
  catch (e) { return { connected: false, error: e.message }; }
}
