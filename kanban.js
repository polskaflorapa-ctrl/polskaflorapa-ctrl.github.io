// CEOroom «Доска» + режим фокуса: одна задача за раз (слова Владимира 31.10 — (закрытая папка)/peregruz-fokus-2026-10-31.md).
// Задачи — рабочий накопитель owner_tasks (app/work-tasks.js, поле all: и задачи Claude, без записей решений).
// Чего в owner_tasks нет — «Ждёт меня (проверить)», прогресс, ссылки, группа, история и «написать главному чату» —
// приватные owner_task_focus / owner_task_events (supabase/private/016_task_focus.sql) через owner-app-data action focus_*.
// Пока 016 не выложен: доска работает (колонки по статусу, группа по заголовку), «написать главному чату» уходит строкой
// в done_note задачи (витрина owner-feed, op owner_task_update note) — ничего не теряется.
// Колонки: Новое (open) · В работе (in_progress) · Ждёт меня (stage review — главный чат просит проверить) · Готово (done за сутки).
// Группы: «Система» (CEOroom, ERP, агенты, Claude…) и «Компания» — по заголовку, главный чат может поправить (area).
// Режим фокуса — поверх всего, остальное скрыто: история, прогресс, ссылки, поле главному чату, «Готово / проверил»,
// «Вернуть в работу», «Выйти из фокуса». Таймер помидора: работа (20 мин) → пауза (5 мин), длительность — localStorage;
// в паузе и пока Claude делает задачу — «Пауза. Включи музыку, закрой глаза»: плеер CEOroom (music.js) и тёмный экран;
// «Мозг перегружен — пауза сейчас» — в любой момент. Без звука и без других задач в паузе.
// «Фокусник» (31.10): после «Готово / проверил» — ОДНА следующая задача (сначала «Ждёт меня», потом приоритет и возраст,
// без того, что сейчас делает Claude) и кнопки «Взять» / «Пауза». Списка нет. С 31.10 Фокусник — отдельный агент (app/fokusnik*.js):
// фокус сообщает ему «взял / готово / пауза / вернулся» через h.fokusLog — это след «предложил → решил» на его карточке.
// v3 (31.10, макет (закрытая папка)/redesign-apple/v3, экран Б): фокус — одна задача на весь экран, без меню и других задач:
// роль задачи (нажать — поменять), «О задаче» (описание целиком, разделы «Что это / Что сделал Claude / Что нужно от тебя»,
// документы из RAG — app/task-about.js), «Почему эта» (причины Фокусника без давления), «Что сделать» (только если в описании есть список),
// «Протестировать» (ссылки), «Написать Claude» (focus_comment), таймер-кольцо, Готово / Пауза / Выйти. Роль, причины,
// следующая задача и счётчик времени по ролям приходят из app/roles.js через h (roleInfo, pickRole, pickNext, track, untrack).
// Вёрстка экрана — app/home.css (#kfocus.v3f).
// Логика без DOM (areaOf, colOf, boardModel, historyOf, linksOf, stepsOf, pomo*) — tests/kanban_test.ts.

import { musicOn, playMorningMusic } from "./music.js";
import { plainTitle, titleHtml } from "./task-title.js";
import { taskContext } from "./voice-logic.js";
import { ABOUT_ICONS, aboutHtml, docRefs, docsMeta, openDoc, stepsOf, voiceLines, aboutOf } from "./task-about.js";

export { stepsOf };

export const KB_ICONS = {
  ...ABOUT_ICONS,
  kanban: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 7v7"/><path d="M12 7v4"/><path d="M16 7v9"/>',
  pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
  eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  gitpr: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" x2="6" y1="9" y2="21"/>',
  settings: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
};

const TZ = "Europe/Warsaw";
const DAY = 86_400_000;
export const AREA = { system: "Система", company: "Компания" };
export const COLS = [
  { id: "new", title: "Новое", icon: "inbox" },
  { id: "work", title: "В работе", icon: "play" },
  { id: "review", title: "Ждёт меня", sub: "проверить", icon: "eye" },
  { id: "done", title: "Готово", sub: "за сутки", icon: "check" },
];
const PR = { p1: 0, p2: 1, p3: 2, p4: 3 };
const GROUP_MAX = 30; // карточек в группе до «Ещё N»

// «Система»: строим систему (CEOroom, ERP/CRM, агенты, Claude, код, почта Светланы…); остальное — «Компания».
const SYS_RE = /ceoroom|\[core\]|\bcore\b|\berp\b|\bcrm\b|wydajno|agent|агент|светлан|альбин|owner-|claude|\bpr\b|\brag\b|бот\b|telegram|телеграм|сервер|supabase|летописец|дашборд|\bкод|функци|интеграц|kommo|систем|приложени|экран|codex|github|выкладк|деплой|\bии\b|\bai\b|ksef|psd2|\bapi\b|cloudflare/i;

/** Группа задачи: главный чат поправил (focus.area) → она; задача Claude или «системные» слова в заголовке → system. */
export function areaOf(t, f) {
  if (f?.area === "system" || f?.area === "company") return f.area;
  return t.owner === "claude" || SYS_RE.test(`${t.title || ""} ${t.project || ""}`) ? "system" : "company";
}
/** Колонка: done → Готово; stage review → Ждёт меня; in_progress → В работе; иначе Новое. */
export function colOf(t, f) {
  if (t.status === "done") return "done";
  if (f?.stage === "review") return "review";
  return t.status === "in_progress" ? "work" : "new";
}
/** Сколько висит: «сегодня», «1 дн», «12 дн». */
export function hangLabel(fromIso, now = Date.now()) {
  const a = Date.parse(fromIso || "");
  if (!Number.isFinite(a)) return "";
  const d = Math.floor(Math.max(0, now - a) / DAY);
  return d === 0 ? "сегодня" : `${d} дн`;
}
/** Сколько ждёт проверки: «20 мин», «3 ч», «2 дн». */
export function waitLabel(fromIso, now = Date.now()) {
  const a = Date.parse(fromIso || "");
  if (!Number.isFinite(a)) return "";
  const m = Math.max(0, Math.round((now - a) / 60_000));
  return m < 60 ? `${m} мин` : m < 48 * 60 ? `${Math.floor(m / 60)} ч` : `${Math.floor(m / 1440)} дн`;
}

/**
 * Доска: tasks — задачи стола (work-tasks.js toDeskTask), focus — { tasks: {id: Focus}, unanswered: {id: n} }.
 * filter: "" | "system" | "company". → { cols: [{ ...COL, n, groups: [{ area, title, tasks }] }], areas: { system, company } }.
 * Порядок: «Готово» — свежие сверху; остальные — приоритет, потом дольше висит выше.
 */
export function boardModel(tasks, focus, filter = "") {
  const ft = focus?.tasks || {}, un = focus?.unanswered || {};
  const items = (tasks || []).map((t) => {
    const f = ft[t.work_id] || null;
    return { t, f, area: areaOf(t, f), col: colOf(t, f), unanswered: un[t.work_id] || 0 };
  });
  const areas = { system: 0, company: 0 };
  for (const x of items) if (x.col !== "done") areas[x.area]++;
  const shown = items.filter((x) => !filter || x.area === filter);
  const byAge = (a, b) => (a.t.created_at || "").localeCompare(b.t.created_at || "");
  const sort = (col) => col === "done"
    ? (a, b) => (b.t.done_at || "").localeCompare(a.t.done_at || "")
    : col === "review" ? (a, b) => (a.f?.stage_at || "").localeCompare(b.f?.stage_at || "")
    : (a, b) => (PR[a.t.priority] ?? 3) - (PR[b.t.priority] ?? 3) || byAge(a, b);
  const cols = COLS.map((c) => {
    const inCol = shown.filter((x) => x.col === c.id).sort(sort(c.id));
    const groups = (filter ? [filter] : ["system", "company"]).map((a) => ({ area: a, title: AREA[a], tasks: inCol.filter((x) => x.area === a) }))
      .filter((g) => g.tasks.length);
    return { ...c, n: inCol.length, groups };
  });
  return { cols, areas, review: items.filter((x) => x.col === "review").length };
}

/**
 * Одна метка карточки (стиль виджетов Apple: заголовок + одна метка, без мелких строк). Важнее — раньше:
 * ждёт ответа главного чата → проверить (сколько ждёт) → готово → прогресс → срочно (P1) → сколько висит.
 * → { text, tone: crit|warn|ok|info|"" }
 */
export function cardLabel(x, now = Date.now()) {
  if (x.unanswered) return { text: "ждёт ответа", tone: "crit" };
  if (x.col === "review") return { text: "проверить" + (x.f?.stage_at ? " · " + waitLabel(x.f.stage_at, now) : ""), tone: "warn" };
  if (x.col === "done") return { text: "готово", tone: "ok" };
  if (x.f?.progress != null) return { text: `${x.f.progress}%`, tone: "info" };
  if (x.t.priority === "p1") return { text: "срочно", tone: "crit" };
  const d = hangLabel(x.t.created_at, now);
  return { text: d === "сегодня" ? "сегодня" : "висит " + d, tone: "" };
}

// ── ссылки ──
const URL_RE = /https?:\/\/[^\s<>"'`]+/g;
const PR_RE = /github\.com\/[^/\s]+\/([^/\s]+)\/pull\/(\d+)/i;
/** Ссылки задачи: от главного чата (focus.links) + найденные в описании, заметках и ответе. «Протестировать» — первыми. */
export function linksOf(t, f) {
  const out = [], seen = new Set();
  const add = (l) => { if (!l?.url || seen.has(l.url) || !/^https?:\/\//i.test(l.url)) return; seen.add(l.url); out.push(l); };
  for (const l of f?.links || []) add(l);
  const text = [t.detail, t.answer, ...(t.comments || []).map((c) => c.text)].filter(Boolean).join("\n");
  for (const m of text.matchAll(URL_RE)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, "");
    const pr = PR_RE.exec(url);
    add(pr ? { label: `PR #${pr[2]} · ${pr[1]}`, url, kind: "pr" } : { label: url.replace(/^https?:\/\//, "").slice(0, 60), url, kind: "link" });
  }
  const rank = { test: 0, pr: 1, doc: 2, link: 3 };
  return out.sort((a, b) => (rank[a.kind] ?? 3) - (rank[b.kind] ?? 3));
}

// ── что сделать ── шаги только из списка в описании: app/task-about.js stepsOf (нет списка — блока нет)

// ── история ──
const fmtParts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
function warsaw(ms) {
  const p = {};
  for (const x of fmtParts.formatToParts(new Date(ms))) if (x.type !== "literal") p[x.type] = x.value;
  return p;
}
/** Время для истории: «31.10 14:05» по Варшаве. */
export function whenLabel(iso) {
  const ms = Date.parse(iso || "");
  if (!Number.isFinite(ms)) return "";
  const p = warsaw(ms);
  return `${p.day}.${p.month} ${p.hour}:${p.minute}`;
}
/** «ДД.ММ ЧЧ:ММ» (Варшава, без года) из done_note → ISO. Год — как у ref; дата позже ref больше чем на 2 дня — прошлый год. */
export function noteIso(at, refIso) {
  const m = /^(\d{2})\.(\d{2})(?:\s+(\d{2}):(\d{2}))?$/.exec(String(at || "").trim());
  if (!m) return null;
  const ref = Number.isFinite(Date.parse(refIso || "")) ? Date.parse(refIso) : Date.now();
  const make = (y) => {
    const guess = Date.UTC(y, +m[2] - 1, +m[1], +(m[3] || 12), +(m[4] || 0));
    const p = warsaw(guess), shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    return guess - (shown - guess);
  };
  let ms = make(new Date(ref).getUTCFullYear());
  if (ms > ref + 2 * DAY) ms = make(new Date(ref).getUTCFullYear() - 1);
  return new Date(ms).toISOString();
}
const whoOf = (w) => (!w ? "Заметка" : /^владимир/i.test(w) ? "Ты" : w);

/**
 * История задачи: создана → заметки done_note (по порядку; без даты — время предыдущей) → события 016 → закрыта.
 * → [{ at, when, who, kind: sys|note|comment|status|progress|link, text, pending }] по времени (pending — главный чат ещё не ответил).
 */
export function historyOf(t, events, nowIso = new Date().toISOString()) {
  const out = [];
  if (t.created_at) out.push({ at: t.created_at, who: "Система", kind: "sys", text: "Задача создана" });
  let last = t.created_at || nowIso;
  for (const c of t.comments || []) {
    const at = (c.at && noteIso(c.at, t.updated_at || nowIso)) || last;
    last = at;
    out.push({ at, who: whoOf(c.who), kind: "note", text: c.text });
  }
  for (const e of events || []) {
    out.push({ at: e.created_at, who: e.who === "owner" ? "Ты" : "Главный чат", kind: e.kind, text: e.body,
      pending: e.who === "owner" && e.kind === "comment" && !e.answered_at, mine: e.who === "owner" });
  }
  if (t.status === "done" && t.done_at) out.push({ at: t.done_at, who: "Система", kind: "sys", text: "Закрыта" });
  return out.map((x, i) => ({ ...x, i })).sort((a, b) => a.at.localeCompare(b.at) || a.i - b.i)
    .map(({ i: _i, ...x }) => ({ ...x, when: whenLabel(x.at), pending: !!x.pending }));
}

// ── помидор ──
export const POMO_KEY = "ceoroom.pomo";
export const FOCUS_KEY = "ceoroom.kfocus";
export const POMO_DEFAULT = Object.freeze({ work: 20, rest: 5 });
const clampMin = (v, lo, hi, d) => (Number.isInteger(+v) && +v >= lo && +v <= hi ? +v : d);
/** Длительности из localStorage: работа 5..90 мин (20), пауза 1..30 мин (5). */
export function loadPomo(store = globalThis.localStorage) {
  try {
    const o = JSON.parse(store?.getItem(POMO_KEY) || "{}") || {};
    return { work: clampMin(o.work, 5, 90, POMO_DEFAULT.work), rest: clampMin(o.rest, 1, 30, POMO_DEFAULT.rest) };
  } catch { return { ...POMO_DEFAULT }; }
}
export function savePomo(p, store = globalThis.localStorage) {
  const v = { work: clampMin(p?.work, 5, 90, POMO_DEFAULT.work), rest: clampMin(p?.rest, 1, 30, POMO_DEFAULT.rest) };
  try { store?.setItem(POMO_KEY, JSON.stringify(v)); } catch { /* приватный режим */ }
  return v;
}
/** Где сейчас помидор: { phase: work|rest, left (сек, ≥0), over } — over: фаза кончилась (работа → пора паузу; пауза → вернуться). */
export function pomoNow(st, prefs, now = Date.now()) {
  const phase = st?.phase === "rest" ? "rest" : "work";
  const len = (phase === "rest" ? prefs.rest : prefs.work) * 60;
  const gone = Math.max(0, Math.floor((now - (Number(st?.at) || now)) / 1000));
  return { phase, left: Math.max(0, len - gone), over: gone >= len };
}
export const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
/** Сохранённый фокус: { id, since, pomo: {phase, at} } | null. */
export function loadFocusState(store = globalThis.localStorage) {
  try {
    const o = JSON.parse(store?.getItem(FOCUS_KEY) || "null");
    if (!o || !Number.isSafeInteger(o.id) || o.id <= 0) return null;
    const st = { id: o.id, since: Number(o.since) || Date.now(), pomo: { phase: o.pomo?.phase === "rest" ? "rest" : "work", at: Number(o.pomo?.at) || Date.now() } };
    return Number.isSafeInteger(o.next) && o.next >= 0 ? { ...st, next: o.next } : st; // next: предложение Фокусника (0 — нечего)
  } catch { return null; }
}
export function saveFocusState(st, store = globalThis.localStorage) {
  try { if (st) store?.setItem(FOCUS_KEY, JSON.stringify(st)); else store?.removeItem(FOCUS_KEY); } catch { /* приватный режим */ }
}
/** Задачу делает Claude и ждём: в работе, группа «Система», не «ждёт меня». */
export const claudeBusy = (t, f) => t.status === "in_progress" && f?.stage !== "review" && areaOf(t, f) === "system";

/**
 * «Фокусник»: ОДНА следующая задача после «Готово / проверил». Сначала «Ждёт меня» (проверить может только владелец),
 * потом приоритет, потом дольше висит. Не предлагает закрытые, только что сделанную и те, что сейчас делает Claude.
 */
/** @param {any[]} tasks @param {any} focus @param {number | null} [exceptId] */
export function pickNext(tasks, focus, exceptId = null) {
  const ft = focus?.tasks || {};
  const c = (tasks || []).map((t) => ({ t, f: ft[t.work_id] || null }))
    .filter(({ t, f }) => t.work_id !== exceptId && t.status !== "done" && !claudeBusy(t, f));
  c.sort((a, b) => (colOf(b.t, b.f) === "review") - (colOf(a.t, a.f) === "review") || (PR[a.t.priority] ?? 3) - (PR[b.t.priority] ?? 3)
    || (a.t.created_at || "").localeCompare(b.t.created_at || ""));
  return c[0]?.t || null;
}

// ── сеть ──
export async function loadBoardFocus(api, fresh = false) {
  try { return (await api("owner-app-data", { action: "focus_board", fresh })).focus; }
  catch (e) { return { connected: false, error: e.message }; }
}

// ════════════════ экран ════════════════
/**
 * h: { api, I, esc, toast, errText, work: () => S.work (loadWorkTasks), onTask(deskTask), repaint(), isOpen: () => вкладка «Доска» открыта,
 *      store?: localStorage }.
 */
export function createKanban(h) {
  const store = h.store ?? (() => { try { return globalThis.localStorage; } catch { return null; } })();
  const K = {
    focus: null, focusAt: 0, filter: "", tab: "new", more: {}, restored: false,
    f: loadFocusState(store), det: {}, docs: { id: 0, map: null }, ev: null, evErr: null, sending: false, prefs: loadPomo(store), setOpen: false, timer: null,
  };
  try { K.filter = store?.getItem("ceoroom.kbfilter") || ""; K.tab = store?.getItem("ceoroom.kbtab") || "new"; } catch { /* нет хранилища */ }
  const { I, esc } = h;
  const tasks = () => h.work()?.all || [];
  const taskOf = (id) => tasks().find((t) => t.work_id === id) || null;
  const focusOf = (id) => K.focus?.tasks?.[id] || null;

  async function load(fresh = false) {
    if (!fresh && Date.now() - K.focusAt < 60_000 && K.focus) return;
    K.focusAt = Date.now();
    K.focus = await loadBoardFocus(h.api, fresh);
    if (h.isOpen()) h.repaint();
    if (K.f) paint();
  }
  const reviewCount = () => (h.work()?.connected ? boardModel(tasks(), K.focus).review : 0);

  // ── доска ──
  function card(x, now) {
    const t = x.t, l = cardLabel(x, now);
    return `<article class="kb-c${x.col === "review" ? " rv" : ""}${x.col === "done" ? " done" : ""}" data-kb="${t.work_id}" tabindex="0" role="button" aria-label="Фокус: ${esc(plainTitle(t.title))}">
      <span class="kb-ic">${I(x.area === "system" ? "spark" : "work")}</span><div class="kb-t">${titleHtml(t.title, { I, esc })}</div>
      <div class="kb-f"><span class="kb-l${l.tone ? " " + l.tone : ""}">${esc(l.text)}</span>${roleTag(t)}</div></article>`;
  }
  // метка роли на карточке: «FDE» / «Менеджер»; роль предложил Фокусник — пунктир и «предложено» для диктора; нажатие — выбрать роль
  function roleTag(t) {
    const r = t.status === "done" ? null : h.roleInfo?.(t);
    if (!r) return "";
    return `<button class="kb-r ro-${esc(r.role)}${r.src === "rule" ? " sug" : ""}" type="button" data-kbrole="${t.work_id}" aria-label="Роль: ${esc(r.name)}${r.src === "rule" ? ", предложено" : ""}. Поменять" title="${esc(r.name)}${r.src === "rule" ? " · предложено" : ""}">${I(r.icon)}<span>${esc(r.short)}</span></button>`;
  }
  function view() {
    const w = h.work();
    if (!w) return `<section class="view"><div class="bwrap"><div class="bempty"><span class="spin"></span> Загружаю задачи…</div></div></section>`;
    const now = Date.now(), m = boardModel(tasks(), K.focus, K.filter);
    const tab = COLS.some((c) => c.id === K.tab) ? K.tab : "new";
    const off = K.focus && !K.focus.connected
      ? `<div class="kb-note">${I("unplug")}<span>История и «ждёт меня» — после выкладки 016</span></div>` : "";
    const body = (c) => {
      if (!w.connected) return c.id === "new" ? `<div class="hint"><span class="hi">${I("unplug")}</span><div class="tx"><div class="v">Накопитель сейчас не ответил</div><div class="s">Код: ${esc(w.error || "нет данных")}. Нажми «Обновить» через минуту.</div></div></div>` : "";
      if (!c.groups.length) return `<div class="bempty">${c.id === "review" ? "Ничего не ждёт проверки." : c.id === "done" ? "За сутки ничего не закрыто." : "Пусто."}</div>`;
      return c.groups.map((g) => {
        const k = c.id + ":" + g.area, lim = K.more[k] ? Infinity : GROUP_MAX;
        const rest = g.tasks.length - Math.min(lim, g.tasks.length);
        return `<div class="kb-g"><h4>${esc(g.title)}<em>${g.tasks.length}</em></h4><div class="kb-tiles">${g.tasks.slice(0, lim).map((x) => card(x, now)).join("")}</div>
          ${rest > 0 ? `<button class="kb-more" data-kbmore="${esc(k)}">Ещё ${rest}</button>` : ""}</div>`;
      }).join("");
    };
    const chip = (v, l, n) => `<button class="oh-chip" role="tab" data-kbf="${v}" aria-selected="${K.filter === v}">${l}<em>${n}</em></button>`;
    return `<section class="view kb"><div class="bwrap">
      <div class="bhead kb-h"><h2>Доска</h2><span class="sub">одна задача за раз</span></div>
      <div class="oh-chips" role="tablist" aria-label="Группы">${chip("", "Все", m.areas.system + m.areas.company)}${chip("system", "Система", m.areas.system)}${chip("company", "Компания", m.areas.company)}</div>
      ${off}
      <div class="oh-tabs kb-tabs" role="tablist">${m.cols.map((c) => `<button role="tab" data-kbtab="${c.id}" aria-pressed="${tab === c.id}">${esc(c.title)}<em>${c.n}</em></button>`).join("")}</div>
      <div class="board kb-board" data-tab="${tab}">${m.cols.map((c) => `<section class="bcol kb-col kb-${c.id}" data-tab="${c.id}">
        <header class="bcol-h"><h3>${esc(c.title)}</h3><span class="n">${c.n}</span></header>
        <div class="bcol-b" data-scroll="kb-${c.id}">${body(c)}</div></section>`).join("")}</div></div></section>`;
  }

  // ── фокус ──
  function openFocus(id) {
    if (!taskOf(id)) return;
    const now = Date.now();
    // новая задача — новый отсчёт фокуса; помидор идёт дальше (пауза не сбрасывается сменой задачи)
    if (K.f?.id !== id || K.f.next !== undefined) K.f = { id, since: now, pomo: K.f?.pomo || { phase: "work", at: now } };
    saveFocusState(K.f, store);
    K.ev = null; K.evErr = null; K.setOpen = false;
    paint(); loadEvents(id); loadDocs(id); tick();
    clearInterval(K.timer); K.timer = setInterval(tick, 1000);
  }
  function exitFocus() {
    clearInterval(K.timer); K.timer = null; h.untrack?.();
    K.f = null; saveFocusState(null, store);
    document.getElementById("kfocus")?.remove();
    document.body.classList.remove("kf-on");
    h.repaint();
  }
  /** Снова открыть фокус после перезагрузки (задача ещё есть на доске). Один раз за сессию. */
  function restore() {
    if (K.restored || !K.f || !h.work()?.connected) return;
    K.restored = true;
    if (K.f.next !== undefined) { paint(); tick(); clearInterval(K.timer); K.timer = setInterval(tick, 1000); }
    else if (taskOf(K.f.id)) openFocus(K.f.id); else { K.f = null; saveFocusState(null, store); }
  }
  /** Какие документы задачи есть в базе (RAG) — один запрос на задачу; ответ кэшируется в task-about.js. */
  async function loadDocs(id) {
    const t = taskOf(id); if (!t) return;
    const a = aboutOf(t), paths = docRefs(t.detail, ...a.notes.map((n) => n.text));
    if (!paths.length) { K.docs = { id, map: {} }; return; }
    K.docs = { id, map: null };
    const map = await docsMeta(h.api, paths);
    if (K.f?.id !== id) return;
    K.docs = { id, map }; paint();
  }
  async function loadEvents(id) {
    try {
      const j = await h.api("owner-app-data", { action: "focus_task", id });
      if (K.f?.id !== id) return;
      K.ev = j.events || [];
      if (j.focus && K.focus?.tasks) K.focus.tasks[id] = j.focus;
      K.evErr = j.connected === false ? "not_deployed" : null;
    } catch (e) { if (K.f?.id === id) { K.ev = []; K.evErr = e.message; } }
    paint();
  }
  function setPhase(phase) {
    if (!K.f) return;
    K.f.pomo = { phase, at: Date.now() }; saveFocusState(K.f, store); paint(); tick();
  }
  function tick() {
    if (!K.f) return;
    const p = pomoNow(K.f.pomo, K.prefs);
    if (p.phase === "work" && p.over) { setPhase("rest"); return; } // работа кончилась — пауза сама, без звука
    document.querySelectorAll("#kfocus [data-kf-clock]").forEach((el) => { el.textContent = mmss(p.left); });
    const ring = document.querySelector("#kfocus [data-kf-ring]");
    if (ring) ring.style.setProperty("--p", Math.round((p.left / ((p.phase === "rest" ? K.prefs.rest : K.prefs.work) * 60)) * 100) + "%");
    const rl = document.getElementById("kf-rest-left");
    if (rl) rl.textContent = p.over ? "Пауза закончилась" : `ещё ${mmss(p.left)}`;
    const rb = document.getElementById("kf-rest-back");
    if (rb && p.over) rb.textContent = "Вернуться к задаче";
    const mb = document.querySelector("#kfocus [data-kf=music]");
    if (mb) mb.hidden = musicOn();
    syncTrack();
  }
  /** Трекер времени по ролям (roles.js createTracker через h): идёт только фаза «работа» открытой задачи. */
  function syncTrack() {
    if (!h.track) return;
    const t = K.f && K.f.next === undefined ? taskOf(K.f.id) : null;
    if (t && pomoNow(K.f.pomo, K.prefs).phase === "work") h.track(t, "focus"); else h.untrack?.();
  }
  function paint() {
    if (!K.f) return;
    const t = taskOf(K.f.id);
    let el = document.getElementById("kfocus");
    if (!t && K.f.next === undefined) { exitFocus(); return; }
    if (!el) { el = document.createElement("div"); el.id = "kfocus"; document.body.appendChild(el); }
    document.body.classList.add("kf-on");
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Фокус на задаче");
    if (K.f.next !== undefined) { paintNext(el, pomoNow(K.f.pomo, K.prefs)); return; }
    const keepScroll = el.querySelector(".kf-b")?.scrollTop, draft = document.getElementById("kf-msg")?.value || "";
    const f = focusOf(t.work_id), col = colOf(t, f);
    const p = pomoNow(K.f.pomo, K.prefs), links = linksOf(t, f), hist = K.ev ? historyOf(t, K.ev) : null;
    const busy = claudeBusy(t, f);
    // роль и «почему эта» — из app/roles.js через h.roleInfo (без него — только группа)
    const info = h.roleInfo?.(t) || null;
    const roleBtn = info ? `<button class="rchip ro-${esc(info.role)}" data-kf="role" aria-label="Роль задачи: ${esc(info.name)}. Поменять">${I(info.icon)}<span>${esc(info.name)}</span></button>${info.src === "rule" ? `<span class="fo-sug">предложил Фокусник</span>` : ""}` : "";
    const reasons = info?.reasons?.length ? info.reasons : [{ icon: "listc", text: `${AREA[areaOf(t, f)]} · ${COLS.find((c) => c.id === col).title}` }];
    const steps = stepsOf(t);
    const histHtml = !hist ? `<div class="bempty"><span class="spin"></span></div>`
      : `<ol class="kf-hist">${hist.map((x) => `<li class="k-${x.kind}${x.mine ? " me" : ""}"><span class="w">${esc(x.when)}</span><span class="who">${esc(x.who)}</span>
        <div class="tx">${esc(x.text)}${x.pending ? `<span class="ui-pill warn">ждёт ответа</span>` : ""}</div></li>`).join("") || `<li class="k-sys"><div class="tx">Пока пусто.</div></li>`}</ol>`;
    const pend = hist ? hist.filter((x) => x.pending).length : 0;
    const det = (k, title, inner) => `<details class="kf-more" data-kd="${k}"${K.det[k] ? " open" : ""}><summary><span>${title}</span>${I("down")}</summary><div class="kf-more-b">${inner}</div></details>`;
    const set = K.setOpen ? `<form class="kf-set" id="kf-set"><label>Работа<input type="number" min="5" max="90" id="kf-w" value="${K.prefs.work}"><span>мин</span></label>
      <label>Пауза<input type="number" min="1" max="30" id="kf-r" value="${K.prefs.rest}"><span>мин</span></label><button class="btn3 pri">Сохранить</button></form>` : "";
    const len = (p.phase === "rest" ? K.prefs.rest : K.prefs.work) * 60;
    const done = t.status === "done" ? "" : `<button class="btn3 ok" data-kf="checked">${I("check")}<span>${col === "review" ? "Принять" : "Готово"}</span></button>`;
    const rework = col === "review" || t.status === "done" ? `<button class="btn3 sec" data-kf="rework">${I("undo")}<span>${col === "review" ? "Правки" : "Вернуть в работу"}</span></button>` : "";
    // «Говорить» — голосовой разговор со Светланой про эту задачу (voice.js, owner-voice session.task)
    const talk = h.openVoice ? `<button class="btn3 sec" data-kf="voice" aria-label="Говорить со Светланой про эту задачу">${I("voice")}<span>Говорить</span></button>` : "";
    el.className = "kf v3 v3f" + (p.phase === "rest" ? " resting" : "");
    el.innerHTML = `<div class="kf-b"><div class="fo">
      <div class="fo-main">
        <div class="fo-ph-top ph"><button class="btn3 ter" data-kf="exit">${I("x")}<span>Выйти</span></button>
          <span class="tpill">${I("timer")}<span class="tt" data-kf-clock>${mmss(p.left)}</span><span class="t2">${K.prefs.work} / ${K.prefs.rest}</span></span></div>
        <h1 class="fo-t" data-dr="focus-title" title="${esc(plainTitle(t.title))}">${titleHtml(t.title, { I, esc })}</h1>
        <div class="frole">${roleBtn}</div>
        <div class="fo-acts ph">${done}<button class="btn3 sec" data-kf="rest">${I("pause")}<span>Пауза</span></button>${talk}</div>
        ${aboutHtml(t, { I, esc, docs: K.docs.id === t.work_id ? K.docs.map : null })}
        ${busy ? `<section class="card note" data-box><div class="ch">${I("loader")}<span>Делает Claude</span></div><p class="fo-p">Пока ждёшь — пауза: включи музыку, закрой глаза.</p></section>` : ""}
        <section class="card" data-box><div class="ch">${I("info")}<span>Почему эта</span></div>
          <div class="reasons">${reasons.map((r) => `<span class="${r.role ? "ro-" + esc(r.role) : ""}">${I(r.icon, r.role ? "rcol" : "")}<span>${esc(r.text)}</span></span>`).join("")}</div>
          ${info?.calm ? `<p class="fo-calm">${esc(info.calm)}</p>` : ""}</section>
        ${steps.length ? `<section class="card" data-box><div class="ch">${I("clip")}<span>Что сделать</span></div>
          <ol class="steps">${steps.map((s, i) => `<li><b>${i + 1}</b><span>${esc(s)}</span></li>`).join("")}</ol></section>` : ""}
        <section class="card links" data-box><div class="ch">${I("monitor")}<span>Протестировать</span></div>
          ${links.length ? links.map((l) => `<a class="lk" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${I(l.kind === "pr" ? "gitpr" : l.kind === "test" ? "monitor" : "link")}<span class="lt">${esc(l.kind === "test" ? (l.label || "Протестировать") : l.label)}</span></a>`).join("")
            : `<p class="fo-p t2">Ссылок пока нет — Claude добавит, когда будет что проверить.</p>`}</section>
        <form class="ask" id="kf-form" data-box>${I("msg")}<textarea id="kf-msg" rows="1" maxlength="4000" placeholder="Написать Claude" aria-label="Сообщение Claude" data-grow>${esc(draft)}</textarea>
          <button class="send" id="kf-send" aria-label="Отправить Claude"${K.sending ? " disabled" : ""}>${I("arrowup")}</button></form>
        ${det("hist", `История${hist ? ` · ${hist.length}` : ""}${pend ? ` · ждёт ответа ${pend}` : ""}`, histHtml)}
        <div class="fo-acts ph fo-acts2">${rework}</div>
      </div>
      <aside class="fo-side dt" data-box>
        <div class="ch">${I("timer")}<span>${p.phase === "rest" ? "Пауза" : "Работа"} ${K.prefs.work} / ${K.prefs.rest}</span><button class="ib3" data-kf="set" aria-label="Длительность работы и паузы">${I("settings")}</button></div>
        ${set}
        <div class="ring" data-kf-ring style="--p:${Math.round((p.left / len) * 100)}%"><div class="in"><div class="t" data-kf-clock>${mmss(p.left)}</div><div class="l">${p.phase === "rest" ? "пауза" : "осталось"}</div></div></div>
        ${done.replace('class="btn3 ok"', 'class="btn3 ok wide"')}
        <button class="btn3 sec wide" data-kf="rest">${I("pause")}<span>Пауза</span></button>
        ${talk.replace('class="btn3 sec"', 'class="btn3 sec wide"')}
        ${rework.replace('class="btn3 sec"', 'class="btn3 sec wide"')}
        <button class="btn3 ter wide" data-kf="exit">${I("x")}<span>Выйти</span></button>
      </aside>
    </div></div>${restHtml(p)}`;
    if (keepScroll) el.querySelector(".kf-b").scrollTop = keepScroll;
    el.querySelectorAll("details[data-kd]").forEach((d) => { d.ontoggle = () => { K.det[d.dataset.kd] = d.open; }; });
    const fm = document.getElementById("kf-form"), ta = document.getElementById("kf-msg");
    if (ta.value) { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, Math.round(innerHeight * 0.4)) + "px"; } // длинная диктовка видна целиком
    ta.onkeydown = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); fm.requestSubmit(); } };
    fm.onsubmit = (e) => { e.preventDefault(); send(); };
    const sf = document.getElementById("kf-set");
    if (sf) sf.onsubmit = (e) => {
      e.preventDefault();
      K.prefs = savePomo({ work: Math.round(+document.getElementById("kf-w").value), rest: Math.round(+document.getElementById("kf-r").value) }, store);
      K.setOpen = false; paint(); tick();
    };
  }
  /** Контекст задачи для разговора со Светланой: заголовок, шаги, история (что уже загружено). */
  function voiceTask(t) {
    return taskContext(t.title, voiceLines(t), K.ev ? historyOf(t, K.ev).filter((x) => x.kind !== "sys") : []);
  }
  /** «Фокусник»: после «Готово» — одна следующая задача, «Взять» / «Пауза». Списка нет. */
  function showNext(doneId) {
    const n = h.pickNext ? h.pickNext(doneId) : pickNext(tasks(), K.focus, doneId);
    K.f = { ...K.f, id: doneId, next: n ? n.work_id : 0 };
    saveFocusState(K.f, store); h.untrack?.(); paint();
  }
  function paintNext(el, p) {
    const n = K.f.next ? taskOf(K.f.next) : null;
    const info = n ? h.roleInfo?.(n) || null : null;
    el.className = "kf v3 v3f" + (p.phase === "rest" ? " resting" : "");
    el.innerHTML = `<div class="kf-b"><div class="fo-next">
        <div class="fo-nx-k">${I("target")}<span>Фокусник</span></div>
        ${n ? `<h2 class="fo-nx-h">Следующая задача</h2>
          <article class="card fo-nx-c" data-box>${info ? `<div class="frole"><span class="rchip ro-${esc(info.role)}">${I(info.icon)}<span>${esc(info.name)}</span></span></div>` : ""}
            <h1 class="fo-t">${titleHtml(n.title, { I, esc })}</h1>${info?.line ? `<p class="fo-calm">${esc(info.line)}</p>` : ""}</article>
          <div class="fo-row"><button class="btn3 pri" data-kf="take">${I("play")}<span>Взять</span></button><button class="btn3 sec" data-kf="rest">${I("pause")}<span>Пауза</span></button><button class="btn3 ter" data-kf="exit">${I("x")}<span>Выйти</span></button></div>`
        : `<h2 class="fo-nx-h">Всё, что ждало тебя, разобрано.</h2><p class="fo-p t2">Остальное сейчас делает Claude. Пауза: включи музыку, закрой глаза.</p>
          <div class="fo-row"><button class="btn3 pri" data-kf="rest">${I("pause")}<span>Пауза</span></button><button class="btn3 ter" data-kf="exit">${I("x")}<span>Выйти</span></button></div>`}
      </div></div>${restHtml(p)}`;
  }
  function restHtml(p) {
    return p.phase === "rest" ? `<div class="kf-rest" role="alertdialog" aria-label="Пауза">
      <div class="kf-rest-in"><h2>Пауза</h2><p>Включи музыку, закрой глаза.</p><div class="kf-rest-t" id="kf-rest-left">${p.over ? "Пауза закончилась" : `ещё ${mmss(p.left)}`}</div>
      <div class="kf-rest-a"><button class="btn3 pri" data-kf="music"${musicOn() ? " hidden" : ""}>${I("music")}<span>Включить музыку</span></button>
      <button class="btn3 sec" data-kf="back" id="kf-rest-back">${p.over ? "Вернуться к задаче" : "Вернуться раньше"}</button></div></div></div>` : "";
  }
  async function send() {
    const ta = document.getElementById("kf-msg"), body = ta?.value.trim(), id = K.f?.id;
    if (!body || !id || K.sending) return;
    K.sending = true; paint();
    try {
      const j = await h.api("owner-app-data", { action: "focus_comment", id, body });
      if (j.event) { K.ev = [...(K.ev || []), j.event]; if (K.focus?.unanswered) K.focus.unanswered[id] = (K.focus.unanswered[id] || 0) + 1; }
      if (j.task) h.onTask(j.task);
      const el = document.getElementById("kf-msg"); if (el) el.value = "";
      h.toast("Отправлено Claude");
    } catch (e) { h.toast(h.errText(e)); }
    K.sending = false; paint();
  }
  async function act(op) {
    const id = K.f?.id, t = taskOf(id); if (!t) return;
    const note = document.getElementById("kf-msg")?.value.trim() || null;
    const btns = document.querySelectorAll("#kfocus .kf-acts button"); btns.forEach((b) => { b.disabled = true; });
    try {
      const j = await h.api("owner-app-data", { action: "focus_act", id, op, ...(note ? { note } : {}) });
      if (j.task) h.onTask(j.task);
      if (K.focus?.tasks) { if (j.focus) K.focus.tasks[id] = j.focus; else if (K.focus.tasks[id]) K.focus.tasks[id] = { ...K.focus.tasks[id], stage: null }; }
      if (j.events) K.ev = j.events;
      const el = document.getElementById("kf-msg"); if (el) el.value = "";
      h.toast(op === "checked" ? "Готово: " + t.title : "Вернул в работу: " + t.title);
      h.onAct?.();
      if (op === "checked") { h.fokusLog?.("done", t); showNext(id); return; } // одна задача за раз: проверил — Фокусник предлагает одну следующую
    } catch (e) { h.toast(h.errText(e)); }
    paint();
  }

  // клики и клавиши «Доски» и фокуса — свои (карточка — не кнопка, общий обработчик app.js её не видит)
  function onClick(e) {
    const doc = e.target.closest?.("[data-kfdoc]");
    if (doc && doc.closest("#kfocus")) { openDoc(h, doc.dataset.kfdoc); return true; }
    const kf = e.target.closest?.("[data-kf]");
    if (kf && kf.closest("#kfocus")) {
      const a = kf.dataset.kf;
      if (a === "exit") exitFocus();
      else if (a === "rest") { h.fokusLog?.("rest", taskOf(K.f?.id)); setPhase("rest"); if (!musicOn()) playMorningMusic({ I: h.I, onChange: tick }); }
      else if (a === "music") { playMorningMusic({ I: h.I, onChange: tick }); kf.hidden = true; }
      else if (a === "back") { h.fokusLog?.("back", taskOf(K.f?.id)); setPhase("work"); }
      else if (a === "take" && K.f?.next) { const n = K.f.next; h.fokusLog?.("take", taskOf(n)); K.f.pomo = { phase: "work", at: Date.now() }; openFocus(n); }
      else if (a === "set") { K.setOpen = !K.setOpen; paint(); }
      else if (a === "role") { const t = taskOf(K.f?.id); if (t) h.pickRole?.(t); }
      else if (a === "voice") { const t = taskOf(K.f?.id); if (t) h.openVoice?.(voiceTask(t)); }
      else if (a === "checked" || a === "rework") act(a);
      return true;
    }
    if (e.target.closest?.("#kfocus")) return true;
    const kr = e.target.closest?.("[data-kbrole]");
    if (kr) { const t = taskOf(+kr.dataset.kbrole); if (t) h.pickRole?.(t); return true; }
    const c = e.target.closest?.("[data-kb],[data-kbf],[data-kbtab],[data-kbmore]");
    if (!c) return false;
    const d = c.dataset;
    if (d.kb) openFocus(+d.kb);
    else if (d.kbf !== undefined) { K.filter = d.kbf; try { store?.setItem("ceoroom.kbfilter", K.filter); } catch { /* */ } h.repaint(); }
    else if (d.kbtab) { K.tab = d.kbtab; try { store?.setItem("ceoroom.kbtab", K.tab); } catch { /* */ } h.repaint(); }
    else if (d.kbmore) { K.more[d.kbmore] = true; h.repaint(); }
    return true;
  }
  function onKey(e) {
    if (K.f) return true; // в фокусе горячие клавиши стола не работают
    const id = e.target?.dataset?.kb;
    if (id && e.key === "Enter") { openFocus(+id); return true; }
    return false;
  }

  return {
    view, load, restore, openFocus, exitFocus, onClick, onKey, reviewCount,
    active: () => !!K.f, refresh: () => { if (K.f) paint(); },
    focusData: () => K.focus, prefs: () => K.prefs, current: () => (K.f && K.f.next === undefined ? K.f.id : null),
    setPrefs: (p) => { K.prefs = savePomo(p, store); if (K.f) { paint(); tick(); } return K.prefs; }, // нормы помидора с карточки Фокусника
  };
}
