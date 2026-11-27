// «Фокусник» — агент зоны «энергия и фокус» владельца (owner_tasks №473). Решения Владимира 31.10:
//   (закрытая папка)/peregruz-fokus-2026-10-31.md — одна задача в конкретное время, помидор 20/5, пока Claude делает
//     задачу — новую не берёшь (пауза с музыкой), почувствовал перегрузку — «включи музыку»; агент отдельный, видна его логика;
//   (закрытая папка)/nou-hau-roli-i-fokus-2026-10-31.md — роли, тон без давления: «не срочно — можешь не делать, но рекомендую»;
//   (закрытая папка)/formula-agenta-2026-10-31.md + proverka-agenta-chek-list-2026-10-31.md — паспорт (PASSPORT ниже),
//     ответственный человек (Владимир), след «агент предложил → человек решил» (owner_fokus_log, traceOf).
// Только логика и данные, без DOM и сети: экран — app/fokusnik-view.js, проверки — tests/fokusnik_test.ts.
// Сервер — owner-app-data/fokusnik.ts, SQL — supabase/private/020_fokusnik.sql (без 020 Фокусник работает, но журнал
// и «Светлане» не пишутся, а «подряд» / «переключения» / «дней подряд» считаются только по отрезкам помидора из 017).

import { CALM, dueLabel } from "./roles.js";
import { splitTitle } from "./task-title.js";
import { hasDescription } from "./task-about.js";

/** Пометка задачи без описания (что это / что сделано / что нужно от тебя) — в «почему эта» и на карточке Фокусника. */
export const NO_DESC = "нет описания";

export const FOKUS_ICONS = {
  minus: '<path d="M5 12h14"/>',
  layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
};

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const TZ = "Europe/Warsaw";

// ── настройки (kv 'fokus_settings'; правит владелец на карточке Фокусника) ──
/** Пороги перегруза — предложение по словам Владимира 31.10, решает он (вопрос на карточке). */
export const FOKUS_DEFAULTS = Object.freeze({ max_work: 3, max_work_fde: 5, max_switch: 4, max_streak: 90, max_days: 6, gap: 15 });
export const FOKUS_LIMITS = Object.freeze({
  max_work: [1, 10, 1], max_work_fde: [2, 10, 1], max_switch: [2, 20, 1], max_streak: [30, 240, 15], max_days: [3, 21, 1], gap: [5, 60, 5],
});
const clampTo = (v, [lo, hi], d) => (Number.isInteger(+v) && +v >= lo && +v <= hi ? +v : d);
/** Настройки из базы → всегда полные и в пределах. */
export function settingsOf(raw) {
  const o = raw && typeof raw === "object" ? raw : {};
  return Object.fromEntries(Object.keys(FOKUS_DEFAULTS).map((k) => [k, clampTo(o[k], FOKUS_LIMITS[k], FOKUS_DEFAULTS[k])]));
}
/** Шаг стрелки «−» / «+» для настройки k. */
export function stepSetting(s, k, dir) {
  const [lo, hi, st] = FOKUS_LIMITS[k] || [0, 0, 1];
  const v = Math.min(hi, Math.max(lo, (Number(s?.[k]) || FOKUS_DEFAULTS[k]) + (dir < 0 ? -st : st)));
  return { ...settingsOf(s), [k]: v };
}

// ── дни и время по Варшаве ──
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
/** ISO / мс → «YYYY-MM-DD» по Варшаве. */
export const dayOf = (t) => { const ms = typeof t === "number" ? t : Date.parse(t || ""); return Number.isFinite(ms) ? dayFmt.format(new Date(ms)) : ""; };
const prevDay = (d) => new Date(Date.parse(d + "T12:00:00Z") - DAY).toISOString().slice(0, 10);
const hmFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** «18:20» по Варшаве. */
export const hm = (t) => { const ms = Date.parse(t || ""); return Number.isFinite(ms) ? hmFmt.format(new Date(ms)) : ""; };
/** «1:10» из минут. */
export const hmin = (m) => { const v = Math.max(0, Math.round(Number(m) || 0)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`; };

// ── нагрузка ──
/**
 * Сколько работаешь без настоящего перерыва: отрезки помидора (owner_task_time) + твои действия (комментарии Claude, «Взять»,
 * «Готово») — одна цепочка, пока промежуток между ними не больше gap минут (пауза помидора 5 мин цепочку не рвёт).
 * Последнее действие было больше gap минут назад — ты отдыхаешь, 0. Смотрим не дальше 12 часов назад.
 */
export function streakMin(segs, acts, now, gap = FOKUS_DEFAULTS.gap) {
  const g = gap * MIN, from = now - 12 * HOUR;
  const iv = [];
  for (const s of segs || []) { const a = Date.parse(s?.started_at), z = Date.parse(s?.ended_at); if (Number.isFinite(a) && Number.isFinite(z) && z >= from) iv.push([Math.max(a, from), Math.min(z, now)]); }
  for (const t of acts || []) { const a = Date.parse(t); if (Number.isFinite(a) && a >= from && a <= now) iv.push([a, a]); }
  if (!iv.length) return 0;
  iv.sort((p, q) => p[1] - q[1]);
  let start = iv[iv.length - 1][0], end = iv[iv.length - 1][1];
  if (now - end > g) return 0;
  for (let i = iv.length - 2; i >= 0; i--) {
    if (iv[i][1] < start - g) break;
    start = Math.min(start, iv[i][0]);
  }
  return Math.max(0, Math.round((now - start) / MIN));
}
/** Переключения между задачами за последний час: сколько раз сменилась задача в отрезках помидора и в «Взять». */
export function switchesHour(segs, log, now) {
  const from = now - HOUR, pts = [];
  for (const s of segs || []) { const a = Date.parse(s?.started_at), z = Date.parse(s?.ended_at); if (s?.ref && Number.isFinite(a) && z >= from) pts.push([a, s.ref]); }
  for (const l of log || []) { const a = Date.parse(l?.at); if (l?.kind === "take" && l.ref && a >= from && a <= now) pts.push([a, l.ref]); }
  pts.sort((p, q) => p[0] - q[0]);
  let n = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i][1] !== pts[i - 1][1]) n++;
  return n;
}
/** Дней подряд с работой (сегодня или со вчера, если сегодня ещё не начинал). days — «YYYY-MM-DD». */
export function daysInRow(days, today) {
  const set = new Set(days || []);
  let d = set.has(today) ? today : prevDay(today), n = 0;
  while (set.has(d) && n < 400) { n++; d = prevDay(d); }
  return n;
}
/** Минуты в фокусе сегодня (отрезки помидора, по Варшаве). */
export function todayMin(segs, today) {
  let ms = 0;
  for (const s of segs || []) { const a = Date.parse(s?.started_at), z = Date.parse(s?.ended_at); if (Number.isFinite(a) && z > a && dayOf(z) === today) ms += z - a; }
  return Math.round(ms / MIN);
}
/** В руках у тебя сейчас: «Ждёт твоей проверки» и «В работе», кроме того, что сейчас делает Claude (это его очередь, не твоя). */
export const inWorkOf = (items) => (items || []).filter((x) => x.col === "review" || (x.col === "work" && !x.busy)).length;

/**
 * Нагрузка. input: { items, segs, acts, log, days, today, now, settings, dayRole, recovery, connected }.
 * → { level: 0 норма | 1 мягкий совет | 2 пауза, signals: [{ id, icon, value, shown, limit, over, caption }], advice, line, ...цифры }.
 * Пауза (2): работаешь без перерыва дольше max_streak или два сигнала сразу. Тон — без давления (CALM).
 */
export function fokusLoad(input) {
  const s = settingsOf(input?.settings), now = input?.now ?? Date.now(), today = input?.today || dayOf(now);
  const fde = input?.dayRole === "fde";
  const known = input?.connected !== false; // без данных журнала не выдумываем «подряд» и «дней подряд»
  const work = inWorkOf(input?.items), workMax = fde ? s.max_work_fde : s.max_work;
  const sw = switchesHour(input?.segs, input?.log, now);
  const streak = streakMin(input?.segs, [...(input?.acts || []), ...(input?.log || []).filter((l) => ["take", "done", "back"].includes(l?.kind)).map((l) => l.at)], now, s.gap);
  const days = daysInRow(input?.days, today);
  const rec = Number.isFinite(input?.recovery) ? input.recovery : null;
  const signals = [
    { id: "work", icon: "layers", value: work, shown: String(work), limit: workMax, over: work > workMax, caption: "В работе", note: `норма ${workMax}` },
    { id: "switch", icon: "repeat", value: sw, shown: String(sw), limit: s.max_switch, over: sw > s.max_switch, caption: "Смены за час", note: `норма ${s.max_switch}` },
    { id: "streak", icon: "timer", value: streak, shown: hmin(streak), limit: s.max_streak, over: streak >= s.max_streak, caption: "Без паузы", note: `норма ${hmin(s.max_streak)}` },
    { id: "days", icon: "cal", value: days, shown: known ? String(days) : "—", limit: s.max_days, over: known && days >= s.max_days, caption: "Дней подряд", note: known ? `норма ${s.max_days}` : "нет данных" },
  ];
  const lowRec = rec != null && rec < 40;
  const overN = signals.filter((x) => x.over).length + (lowRec ? 1 : 0);
  const level = signals[2].over || overN >= 2 ? 2 : overN ? 1 : 0;
  const top = signals.find((x) => x.over && x.id === "streak") || signals.find((x) => x.over) || null;
  const why = {
    streak: `работаешь ${hmin(streak)} без паузы`,
    work: `в работе ${work} задач${work % 10 === 1 && work % 100 !== 11 ? "а" : work % 10 >= 2 && work % 10 <= 4 && (work % 100 < 12 || work % 100 > 14) ? "и" : ""} при норме ${workMax}`,
    switch: `за час ${sw} раз переключился между задачами`,
    days: `${days} ${days % 10 === 1 && days % 100 !== 11 ? "день" : days % 10 >= 2 && days % 10 <= 4 && (days % 100 < 12 || days % 100 > 14) ? "дня" : "дней"} подряд без выходного`,
  };
  const reasons = signals.filter((x) => x.over).map((x) => why[x.id]);
  if (lowRec) reasons.push(`восстановление ${rec} %`);
  const advice = level === 2 ? "пять минут пауза: музыка, глаза закрыты"
    : top?.id === "work" ? "сначала закончи одну, потом бери новую"
    : top?.id === "switch" ? "доведи эту задачу до конца, не прыгай"
    : top?.id === "days" ? "запланируй день без работы"
    : lowRec ? "сегодня полегче: одна задача, без новых" : "";
  const line = level ? `${CALM}: ${advice}${reasons.length ? " — " + reasons.join(", ") : ""}.` : "Нагрузка в норме.";
  return { level, signals, reasons, advice, line, work, workMax, switches: sw, streak, days, today_min: todayMin(input?.segs, today), recovery: rec, fde };
}

// ── «Сейчас — одна задача» ──
/** Заголовок без служебного префикса «[CRM] …» → { title, project }. */
export function cleanTitle(s) {
  // одна функция заголовка на всё приложение (app/task-title.js): префиксы «[…]», эмодзи, метки маскировки
  const { text, tags } = splitTitle(s);
  return { title: text, project: tags[0] || "" };
}
/**
 * Выбор задачи — ОДНА функция с явными весами: экран берёт только { x, score, parts, why } — модель меняется без переделки экрана.
 * Что такое «важное» — слова Владимира 31.10–01.11 ((закрытая папка)/vazhnost-zadach-2026-10-31.md,
 * koncepciya-ceoroom-2026-11-01.html раздел 4): долгий эффект для компании (Парето 20/80), сроки и последствия. НЕ «деньги завтра»:
 * злотых в весах нет совсем (вес «Деньги» из исследования fokusnik-chto-vazhno-2026-10-31.md не берём), слова «zł», «выручка»
 * вес не меняют. Кто ждёт твоего решения и где горит срок — Фокусник поднимает сам.
 * Возраст сам вес не добавляет: давняя задача без живого срока (старше stale_days) уходит вниз, а не наверх.
 */
export const FOKUS_WEIGHTS = Object.freeze({
  review: 1000, day_role: 100, due: 60, due_tomorrow: 50, due_week: 20, waiting: 40, goal: 20, p1: 30, p2: 20, p3: 10,
  due_fresh_days: 14, stale_days: 60,
});
const DAY_MS = DAY;
/** Дней от today до дня d («YYYY-MM-DD…»): завтра — 1, вчера — −1; нет даты — null. */
const daysTo = (d, today) => {
  const a = Date.parse(String(d || "").slice(0, 10) + "T12:00:00Z"), b = Date.parse(today + "T12:00:00Z");
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((a - b) / DAY_MS) : null;
};
// «не сейчас» (владелец 01.11): такие задачи стоят ниже всех остальных, какой бы ни был вес.
//   Человек из списка «не сейчас» (пример механизма): исключение — срок сегодня, завтра или только что прошёл. Ищем по заголовку.
const HOLD_RE = /(?<!\p{L})(?:примерфамилия)(?!\p{L})/iu; // заполнить настройкой
//   Вопросы отдела продаж (скидки, уступки по цене) — не задачи собственника: только когда роль дня «Специалист» (оценщик).
const SALES_RE = /скидк|знижк|уступк|(?<!\p{L})(?:rabat|upust)\p{L}*|(?:согласовать|разрешить|подтвердить)\s+цен|цен[аыу]\s+для\s+клиент/iu;
// «человек ждёт твоего решения»: в заголовке человек и решение по нему (решение по человеку, ответ)
const WHO_RE = /(?<!\p{L})(?:мачей|мачею|мачея|мацей\p{L}*|maciej\p{L}*|кристин\p{L}*|kristin\p{L}*|анн[аеыу]|ann[ay]|александр\p{L}*|aleksandr\p{L}*|томаш\p{L}*|tomasz\p{L}*|якуб|якубу|якуба|jakub\p{L}*|доминик\p{L}*|dominik\p{L}*|шимон\p{L}*|szymon\p{L}*|сотрудник\p{L}*|оценщик\p{L}*|бригадир\p{L}*)(?!\p{L})/iu;
const DECIDE_RE = /решени|решить|(?<!\p{L})ответ|согласов|утверд|подтверд|испытательн|(?<!\p{L})ставк|контракт|(?<!\p{L})дать(?!\p{L})/iu;
/** Пометки «не сейчас»: { hold_person, sales } — почему задача ниже остальных (или null). */
export function holdOf(x, ctx = {}, W = FOKUS_WEIGHTS) {
  const title = String(x?.t?.title || ""), today = ctx.today || dayOf(ctx.now ?? Date.now());
  const dd = daysTo(x?.t?.due, today), hot = dd != null && dd >= -W.due_fresh_days && dd <= 1;
  if (HOLD_RE.test(title) && !hot) return { id: "hold_person", short: "задачи этого человека — не сейчас" };
  if (SALES_RE.test(title) && ctx.dayRole !== "specialist") return { id: "sales", short: "вопрос отдела продаж — в роли «Специалист»" };
  return null;
}
/** Давняя без живого срока: создана больше stale_days назад, срока нет или он прошёл давно. Проверка Claude давней не бывает. */
export function isStale(x, ctx = {}, W = FOKUS_WEIGHTS) {
  if (x?.col === "review") return false;
  const now = ctx.now ?? Date.now(), today = ctx.today || dayOf(now), t = x?.t || {};
  const dd = daysTo(t.due, today);
  if (dd != null && dd >= -W.due_fresh_days) return false;
  const c = Date.parse(t.created_at || "");
  return Number.isFinite(c) && now - c > W.stale_days * DAY_MS;
}
/** Вес одной задачи: { score, parts: [{ id, w, short }] } — parts с w > 0 и есть «почему эта». */
export function scoreTask(x, ctx = {}, W = FOKUS_WEIGHTS) {
  const parts = [], t = x?.t || {}, now = ctx.now ?? Date.now(), today = ctx.today || dayOf(now);
  if (x?.col === "review") parts.push({ id: "review", w: W.review, short: "ждёт твоей проверки" });
  if (ctx.dayRole && x?.role === ctx.dayRole) parts.push({ id: "day_role", w: W.day_role, short: "роль дня" });
  // срок: прошёл недавно или сегодня → полный вес, завтра → почти полный, на неделе → немного; прошёл давно — не «горит»
  const dd = daysTo(t.due, today);
  if (dd != null && dd >= -W.due_fresh_days && dd <= 7) {
    parts.push(dd < 0 ? { id: "due", w: W.due, short: `срок был ${dueLabel(t.due)}` } : dd === 0 ? { id: "due", w: W.due, short: "срок сегодня" }
      : dd === 1 ? { id: "due", w: W.due_tomorrow, short: "срок завтра" } : { id: "due", w: W.due_week, short: `срок ${dueLabel(t.due)}` });
  }
  const { text } = splitTitle(t.title);
  if (WHO_RE.test(text) && DECIDE_RE.test(text)) parts.push({ id: "waiting", w: W.waiting, short: "человек ждёт твоего решения" });
  if (t.category === "goal") parts.push({ id: "goal", w: W.goal, short: "цель компании" });
  const pw = { p1: W.p1, p2: W.p2, p3: W.p3 }[t.priority] || 0;
  if (pw) parts.push({ id: "priority", w: pw, short: t.priority === "p3" ? "приоритет отмечен" : "важная" });
  return { score: Math.round(parts.reduce((a, p) => a + p.w, 0) * 10) / 10, parts };
}
/** Одна строка «почему эта»: без давления, причины по весу (старшие — первыми). */
export const whyOf = (parts) => `${CALM}: ${(parts || []).filter((p) => p.w > 0).sort((a, b) => b.w - a.w).map((p) => p.short).join(" · ") || "следующая из открытых"}`;
/**
 * Кандидаты по весу: только рабочий накопитель, без закрытых, без того, что делает Claude, без exceptRef.
 * Ниже всех — «не сейчас» (hold: человек из списка, продажи без роли «Специалист»), над ними — давние без живого срока (stale), над ними —
 * задачи без описания (правило docs/design-rules.md, раздел 10: пометка «нет описания» в хвосте why), сверху — остальные по весу.
 * Равный вес — новее выше (возраст сам не поднимает). → [{ x, score, parts, why, nodesc, stale, hold }].
 */
export function rankTasks(items, ctx = {}, W = FOKUS_WEIGHTS) {
  return (items || []).filter((x) => x.kind === "work" && x.col !== "done" && !x.busy && x.ref !== ctx.exceptRef)
    .map((x) => {
      const s = scoreTask(x, ctx, W), nodesc = !hasDescription(x.t), hold = holdOf(x, ctx, W), stale = isStale(x, ctx, W);
      return { x, score: s.score, parts: s.parts, why: whyOf(s.parts) + (hold ? ` · ${hold.short}` : "") + (nodesc ? ` · ${NO_DESC}` : ""), nodesc, stale, hold };
    })
    .sort((a, b) => !!a.hold - !!b.hold || a.stale - b.stale || a.nodesc - b.nodesc || b.score - a.score
      || (b.x.t.created_at || "").localeCompare(a.x.t.created_at || ""));
}

/**
 * Что Фокусник показывает сейчас — ровно одно. input: { items, dayRole, skip, load, taken: {ref, at} | null, snooze: {pause, wait}, now }.
 *   pause — перегруз (level 2) и ты не нажал «Продолжить» в последние 20 минут;
 *   wait  — задачу, которую ты взял, сейчас делает Claude (обычный режим; в роли дня FDE можно держать 3–5 задач — правило не действует);
 *   task  — одна задача (rankTasks: проверка → роль дня → срок → кто ждёт решения → цель → приоритет; «не сейчас» и давние — внизу);
 *   empty — нечего предложить.
 */
export function fokusNow(input) {
  const now = input?.now ?? Date.now(), sn = input?.snooze || {}, items = input?.items || [];
  if (input?.load?.level === 2 && !(sn.pause > now)) return { kind: "pause" };
  const tk = input?.taken;
  if (input?.dayRole !== "fde" && tk?.ref && now - (Number(tk.at) || 0) < 4 * HOUR && !(sn.wait > now)) {
    const x = items.find((i) => i.ref === tk.ref);
    if (x && x.busy) return { kind: "wait", x };
  }
  const r = rankTasks(items, { dayRole: input?.dayRole ?? null, today: input?.today, now }, input?.weights);
  if (!r.length) return { kind: "empty" };
  const k = r[(((input?.skip || 0) % r.length) + r.length) % r.length]; // «Другую» — следующая по весу, по кругу
  return { kind: "task", x: k.x, score: k.score, parts: k.parts, why: k.why, total: r.length };
}
export const SNOOZE_MS = 20 * MIN;

// ── журнал: «Фокусник предложил → ты решил» ──
export const LOG_KINDS = ["offer", "take", "skip", "done", "rest", "back", "pause_offer", "pause_yes", "pause_no", "wait", "wait_skip"];
const DECIDE = { take: "взял", skip: "другую", pause_yes: "пауза", pause_no: "продолжил", wait_skip: "взял другую", rest: "пауза" };
/**
 * След решений: каждое предложение (offer / pause_offer / wait) и что ты сделал после — до следующего предложения.
 * log — старые сверху или как угодно (сортируем). → новые сверху: [{ at, kind, ref, title, decision: текст | null }].
 */
export function traceOf(log) {
  const xs = (log || []).filter((l) => l && LOG_KINDS.includes(l.kind)).slice().sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const out = [];
  for (const l of xs) {
    if (l.kind === "offer" || l.kind === "pause_offer" || l.kind === "wait") { out.push({ at: l.at, kind: l.kind, ref: l.ref || null, title: l.title || "", decision: null }); continue; }
    const last = out[out.length - 1];
    if (!last || last.decision) continue;
    if (last.kind === "offer" && (l.kind === "take" || l.kind === "skip") && (!l.ref || !last.ref || l.ref === last.ref)) last.decision = DECIDE[l.kind];
    else if (last.kind === "pause_offer" && (l.kind === "pause_yes" || l.kind === "pause_no" || l.kind === "rest")) last.decision = DECIDE[l.kind];
    else if (last.kind === "wait" && (l.kind === "wait_skip" || l.kind === "rest" || l.kind === "pause_yes")) last.decision = DECIDE[l.kind];
  }
  return out.reverse();
}
/** Цифры следа: сколько предложил, сколько взял, «другую», паузы, без ответа (метрики паспорта). */
export function traceStats(trace) {
  const t = trace || [], offers = t.filter((x) => x.kind === "offer");
  return {
    offers: offers.length, taken: offers.filter((x) => x.decision === "взял").length, skipped: offers.filter((x) => x.decision === "другую").length,
    pauses: t.filter((x) => x.kind === "pause_offer").length, paused: t.filter((x) => x.kind === "pause_offer" && x.decision === "пауза").length,
    open: t.filter((x) => !x.decision).length,
  };
}
/** Писать ли новое предложение в журнал: другая задача / другой вид, или прошло больше часа с прошлого такого же. */
export function shouldLog(prev, cur, now) {
  if (!cur) return false;
  if (!prev || prev.kind !== cur.kind || (prev.ref || null) !== (cur.ref || null)) return true;
  return now - (Number(prev.at) || 0) > HOUR;
}

// ── для Светланы (owner_fokus_state) ──
/** Строка состояния на день: Светлана читает её в разговоре (видит перегруз, напоминает). Без давления. */
export function svetlanaState(load, now, nowCard) {
  const tail = nowCard?.kind === "task" && nowCard.x ? `; советует задачу «${cleanTitle(nowCard.x.t?.title).title.slice(0, 80)}»`
    : nowCard?.kind === "wait" ? "; Claude делает его задачу — советует паузу с музыкой" : "";
  const line = `Фокусник: ${load.level === 2 ? "перегруз — " + load.reasons.join(", ") + ", предложил паузу с музыкой"
    : load.level === 1 ? "мягкий сигнал — " + load.reasons.join(", ") : "нагрузка в норме"}; сегодня в фокусе ${hmin(load.today_min)}${tail}.`;
  return {
    level: load.level, line: line.slice(0, 400),
    data: { in_work: load.work, work_max: load.workMax, switches_hour: load.switches, streak_min: load.streak, days_row: load.days, today_min: load.today_min,
      recovery: load.recovery, now: nowCard?.kind || null, at: new Date(now).toISOString() },
  };
}
/** Отправлять ли состояние: изменился уровень / что советует, или прошло 10 минут. */
export function stateChanged(prev, cur, now) {
  if (!prev) return true;
  return prev.level !== cur.level || prev.now !== cur.data.now || now - (prev.at || 0) > 10 * MIN;
}

// ── паспорт агента (формула 31.10: 16 пунктов; показывается на карточке «Логика») ──
export const PASSPORT = Object.freeze({
  name: "Фокусник",
  version: "1.1 · 01.11",
  owner: "Владимир",
  role: "Подаёт задачи по одной и следит, чтобы ты не перегружался.",
  why: "24 дня подряд за Claude и 2–5 задач в одном чате — расфокус. Нужен тот, кто ведёт зону целиком: одна задача, паузы, свежая голова.",
  result: "Ты работаешь над одной задачей за раз и не перегружаешься.",
  sources: [
    { icon: "inbox", name: "Задачи", text: "рабочий накопитель и личные: статус, срок, приоритет" },
    { icon: "eye", name: "Проверка", text: "что Claude закончил и ждёт твоего взгляда" },
    { icon: "crown", name: "Роли", text: "роль дня и роль каждой задачи" },
    { icon: "timer", name: "Помидор", text: "отрезки работы 20 / 5 в задаче" },
    { icon: "msg", name: "Действия", text: "твои комментарии Claude, «Взять», «Готово»" },
    { icon: "heart", name: "Восстановление", text: "оценка дня из чек-ина" },
  ],
  // порядок и веса — как FOKUS_WEIGHTS (scoreTask) и rankTasks; менять вместе
  pick: [
    { t: "Ждёт твоей проверки — проверить можешь только ты", w: "1000" },
    { t: "Задача роли дня", w: "100" },
    { t: "Срок: сегодня или прошёл за последние 2 недели — 60, завтра — 50, на этой неделе — 20", w: "20–60" },
    { t: "Человек ждёт твоего решения", w: "40" },
    { t: "Важная: приоритет, который ты отметил, или цель компании (долгий эффект)", w: "10–30" },
  ],
  skip: "Не предлагает закрытые и те, что сейчас делает Claude. Важное — долгий эффект и сроки, не «деньги завтра»: злотые не весят. " +
    "Возраст вес не добавляет: давние задачи без живого срока (старше 60 дней) — внизу. Без описания — с пометкой «нет описания», " +
    "после всех с описанием. Ниже всех — «не сейчас»: задачи человека из списка (кроме срока сегодня или завтра) и вопросы отдела продаж " +
    "(скидки) — их только в роли дня «Специалист».",
  rules: [
    "Одна задача на экране. «Другую» — следующая по кругу.",
    "Взял задачу, и её делает Claude — новую не даёт, советует паузу с музыкой. В роли дня FDE можно 3–5 задач сразу.",
    "Работаешь дольше нормы без перерыва — предлагает паузу. Можно продолжить: спросит снова через 20 минут.",
    "Помидор: 20 минут работа, 5 минут пауза. Работа кончилась — пауза сама.",
  ],
  never: [
    "не пишет людям и ничего не отправляет",
    "не закрывает задачи сам",
    "не торопит и не красит задачи красным",
    "роль задачи только предлагает, решаешь ты",
  ],
  links: "Светлана видит твою нагрузку и в разговоре напоминает о паузе.",
  improve: "Ты пишешь Фокуснику здесь — главный чат читает и правит его. Каждая правка — новая версия паспорта.",
});
