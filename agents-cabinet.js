// CEOroom — кабинет «Агенты» (утверждён владельцем 01.11). Рисунок-эталон: (закрытая папка)/redesign-apple/all/agenty-final2/
// mockup.html (снимки kanban-people / kanban-state / kanban-phone / card-how / card-how-open / card-quality / map-flow), основа —
// вариант «Под людьми» (agenty-final/idea.md), значки агентов — один набор Lucide (agenty-v/_shared/base.js, поле ic).
// Решения владельца 01.11 ((закрытая папка)/owner-feedback.md «01.11 — Агенты»):
//   · канбан: у каждого человека своя стопка, карточки уходят вниз и вбок без «Ещё N», все карточки одинаковые;
//   · сверху переключатель (и на канбане, и на карте): по людям / по отделам / по состоянию / по виду работы;
//   · карточка агента — два пространства: «Как работает» (откуда берёт, что делает, кому отдаёт; всё нажимается — панель справа)
//     и «Качество и правки» (человек проверяет агента: правильно / есть ошибка, комментарий, правка агента) — коротко;
//   · карта — только «Поток» («Круг» читается плохо).
// Данные — только живые (owner-app-data action "agents"): owner_agents (ответственный, skills, channels, schedule, status, last_run_*,
// rules), owner_agent_jobs (поручения, «ждёт тебя»), owner_agent_handoffs (агент отдал → человек решил; проверки и правки — тоже
// записи следа, kind check / fix). Чего в данных нет (ошибки агентов, график 7 дней, следующий запуск) — не рисуем и не выдумываем;
// пустое — словами «пока нет данных». Связи на карте — только из данных: агент упомянут в канале или в описании другого агента.
// Здесь — логика без DOM (проверки — tests/agents_cabinet_test.ts) и разметка; события и данные — app/agents.js, вёрстка — app/agents.css.

const TZ = "Europe/Warsaw";
const DAY = 86_400_000;

/** Значки Lucide (как в рисунке), с приставкой ag_ — не пересекаются с остальными наборами app.js. */
export const CAB_ICONS = {
  ag_target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  ag_box: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 8.7 5 8.7-5"/>',
  ag_heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  ag_leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  ag_bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
  ag_route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  ag_search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  ag_eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  ag_shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  ag_scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
  ag_wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  ag_clip: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  ag_phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  ag_msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  ag_checks: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  ag_grad: '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
  ag_server: '<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 6h.01"/><path d="M6 18h.01"/>',
  ag_video: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  ag_book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  ag_bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
  ag_userplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
  ag_crown: '<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>',
  ag_user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  ag_ccheck: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  ag_cpause: '<circle cx="12" cy="12" r="10"/><path d="M10 15V9"/><path d="M14 15V9"/>',
  ag_dash: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>',
  ag_alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  ag_clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  ag_hour: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
  ag_send: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  ag_play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  ag_link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  ag_minus: '<path d="M5 12h14"/>',
  ag_flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  ag_users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  ag_bld: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
  ag_lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  ag_usercheck: '<path d="m16 11 2 2 4-4"/><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>',
  ag_act: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  ag_dots: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  ag_max: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  ag_pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
};

/** Значок агента (ключ owner_agents → Lucide из рисунка). Новый агент без значка — «бот». */
export const AGENT_IC = {
  focus: "target", albina: "box", svetlana: "heart", recovery: "leaf", owner_alert: "bell", shturman: "route", batya: "search",
  shturman_watch: "eye", oleg: "shield", denis: "scan", master: "wrench", rop: "clip", calls: "phone", digest: "msg", spec_ctl: "checks",
  learn: "grad", ops_watch: "server", yt_scout: "video", chronicle: "book",
};
export const iconOf = (key) => "ag_" + (AGENT_IC[key] || "bot");
export const OWNER_KEY = "vladimir";

/** Состояние: ok (работает) · wait (работает, ждёт решения) · pause · plan. Ошибок агенты в данные пока не пишут — их не рисуем. */
export const ST = { ok: ["ag_ccheck", "Работает"], wait: ["ag_ccheck", "Работает"], pause: ["ag_cpause", "Пауза"], plan: ["ag_dash", "В планах"] };
const OPEN = (j) => j.status !== "done" && j.status !== "cancelled";
export const waitingOf = (d, key) => (d?.jobs || []).filter((j) => j.agent === key && OPEN(j)).reduce((s, j) => s + (j.waiting || 0), 0);
export function stateOf(a, waiting = 0) {
  if (a?.status === "paused") return "pause";
  if (a?.status === "planned") return "plan";
  return waiting > 0 ? "wait" : "ok";
}

// ── время по Варшаве ──
const dayKey = (at) => { const d = new Date(at); return isNaN(d) ? "" : d.toLocaleDateString("sv-SE", { timeZone: TZ }); };
const hm = (at) => new Date(at).toLocaleTimeString("ru-RU", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const ddmm = (k) => (k ? Number(k.slice(8, 10)) + "." + k.slice(5, 7) : "");
/** «14:05» — сегодня, «вчера», иначе «30.10». */
export function whenShort(at, now = Date.now()) {
  const k = at ? dayKey(at) : ""; if (!k) return "";
  if (k === dayKey(now)) return hm(at);
  if (k === dayKey(now - DAY)) return "вчера";
  return ddmm(k);
}
/** «30.10, 17:30» (Варшава). */
export function whenFull(at) { const k = at ? dayKey(at) : ""; return k ? ddmm(k) + ", " + hm(at) : ""; }

// ── проверки и правки — записи следа owner_agent_handoffs (kind из refs; до выкладки функции — по началу текста) ──
export const CHECK_OK = "Проверка дня: работает правильно";
export const CHECK_ERR = "Проверка дня: есть ошибка";
export const FIX = "Правка агента";
export function kindOf(h) {
  if (h?.kind === "check" || h?.kind === "fix") return h.kind;
  const g = String(h?.gave || "");
  return g.startsWith("Проверка дня:") ? "check" : g.startsWith(FIX) ? "fix" : "gave";
}
export const checkOk = (h) => (h?.ok === true || h?.ok === false ? h.ok : !String(h?.gave || "").startsWith(CHECK_ERR));
/** След агента по видам: gave (агент отдал), check (проверка человека), fix (правка агента); новые сверху. */
export function traceOf(d, key) {
  const all = (d?.handoffs || []).filter((h) => h.agent === key).slice()
    .sort((p, q) => String(q.at || "").localeCompare(String(p.at || "")));
  return { gave: all.filter((h) => kindOf(h) === "gave"), check: all.filter((h) => kindOf(h) === "check"), fix: all.filter((h) => kindOf(h) === "fix") };
}
/** Проверки за 7 дней: по дню последняя проверка → ok / er / no; итог. */
export function quality7(checks, now = Date.now()) {
  const days = Array.from({ length: 7 }, (_, i) => dayKey(now - (6 - i) * DAY));
  const by = {};
  for (const h of checks) { const k = dayKey(h.at); if (days.includes(k) && !(k in by)) by[k] = checkOk(h); } // checks — новые сверху
  const segs = days.map((k) => ({ day: ddmm(k), st: k in by ? (by[k] ? "ok" : "er") : "no" }));
  return { segs, n: Object.keys(by).length, ok: segs.filter((s) => s.st === "ok").length, er: segs.filter((s) => s.st === "er").length, from: ddmm(days[0]), to: ddmm(days[6]) };
}

/** Последнее, что агент сделал: запуск (last_run_*), след «отдал», поручение. → { at, text } | null. */
export function lastAct(d, a) {
  const c = [];
  if (a.last_run_at) c.push({ at: a.last_run_at, text: a.last_run_note || "Запуск" });
  for (const h of traceOf(d, a.key).gave) if (h.at) c.push({ at: h.decided_at || h.at, text: h.gave });
  for (const j of (d?.jobs || []).filter((x) => x.agent === a.key)) if (j.updated_at) c.push({ at: j.updated_at, text: j.title });
  c.sort((p, q) => String(q.at).localeCompare(String(p.at)));
  return c[0] || null;
}

// ── группировки канбана и карты (утверждено 01.11, owner-feedback.md «Агенты: УТВЕРЖДЕНО» п. 2 и 4: люди / отделы / состояние / вид работы) ──
export const GROUPS = Object.freeze([["people", "Люди"], ["dept", "Отделы"], ["state", "Состояние"], ["kind", "Вид работы"]]);
export const GROUP_KEYS = GROUPS.map((g) => g[0]);
/**
 * Отдел агента — по должности ответственного (owner_position). Решение владельца 01.11: продажи и оценка — один департамент
 * (оценка и есть продажа, ведёт Мачей); Кристина — колл-центр, не продажи. Неизвестная должность — её название с карты должности.
 */
export const DEPT_OF = Object.freeze({
  vladimir: ["mgmt", "Управление", "ag_flag"], maciej: ["sales", "Продажи и оценка", "ag_users"], kristina: ["call", "Колл-центр", "ag_phone"],
  pasha: ["prod", "Производство", "ag_wrench"], anna: ["fin", "Финансы и персонал", "ag_bld"], aleksandra: ["fr", "Франшиза и школа", "ag_grad"],
});
/**
 * Вид работы — только по явным словам в имени и описании агента (а если там нет — в его умениях), без догадок:
 * сторож — «сторож / тревоги / проверяет»; помощник — «ассистент / помощник»; аналитик — «разбор / анализ / дайджест»; остальное — «Другое».
 */
export const KINDS = Object.freeze([
  ["guard", "Сторож", "ag_lock", /сторож|тревог|проверя/i],
  ["help", "Помощник", "ag_usercheck", /ассистент|помощни/i],
  ["anal", "Аналитик", "ag_act", /разбор|анализ|аналит|дайджест/i],
]);
export function workKindOf(a) {
  const main = [a?.name, a?.role].join(" "), extra = (a?.skills || []).join(" ");
  for (const txt of [main, extra]) for (const [k, , , re] of KINDS) if (re.test(txt)) return k;
  return "other";
}
/** Колонки: отделы — по должности ответственного (DEPT_OF), вид работы — по словам (KINDS), «Другое» и «Без отдела» — в конце;
 *  люди — по карте должности (только у кого есть агенты; собственник первым, дальше — у кого агентов больше) + «Не назначен»; состояние — Сломаны · Ждут решения · Работают · Пауза. */
export function columns(d, group) {
  const ags = d?.agents || [];
  const w = (a) => waitingOf(d, a.key);
  if (group === "kind") {
    return [...KINDS.map(([k, n, ic]) => ({ k, n, ic, c: "g-n" })), { k: "other", n: "Другое", ic: "ag_dots", c: "g-n" }]
      .map((g) => ({ ...g, agents: ags.filter((a) => workKindOf(a) === g.k) })).filter((g) => g.agents.length);
  }
  if (group === "dept") {
    const pos = d?.owners?.connected ? d.owners.positions : [];
    const out = [];
    for (const p of pos) {
      const [k, n, ic] = DEPT_OF[p.key] || [p.key, p.title || p.person, "ag_bld"];
      let g = out.find((x) => x.k === k);
      if (!g) out.push(g = { k, n, ic, c: "g-n", agents: [] });
      g.agents.push(...ags.filter((a) => a.owner === p.key));
    }
    const res = out.filter((g) => g.agents.length).sort((x, y) => Number(y.k === "mgmt") - Number(x.k === "mgmt") || y.agents.length - x.agents.length);
    const none = ags.filter((a) => !a.owner || !pos.some((p) => p.key === a.owner));
    if (none.length) res.push({ k: "none", n: "Без отдела", ic: "ag_userplus", c: "none-c", agents: none });
    return res;
  }
  if (group === "state") {
    const of = (a) => { const s = stateOf(a, w(a)); return s === "plan" ? "pause" : s; };
    return [
      { k: "err", n: "Сломаны", ic: "ag_alert", c: "g-err", note: "Агенты пока не присылают ошибки — данных нет." },
      { k: "wait", n: "Ждут решения", ic: "ag_hour", c: "g-wait" },
      { k: "ok", n: "Работают", ic: "ag_ccheck", c: "g-ok" },
      { k: "pause", n: "Пауза", ic: "ag_cpause", c: "g-pause" },
    ].map((g) => ({ ...g, agents: ags.filter((a) => of(a) === g.k) }));
  }
  const pos = d?.owners?.connected ? d.owners.positions : [];
  const cols = pos.map((p) => ({ k: p.key, n: p.person, pos: p.title, ic: p.key === OWNER_KEY ? "ag_crown" : "ag_user", c: p.key === OWNER_KEY ? "own-c" : "man-c", hub: true,
    agents: ags.filter((a) => a.owner === p.key) })).filter((g) => g.agents.length)
    .sort((x, y) => Number(y.k === OWNER_KEY) - Number(x.k === OWNER_KEY) || y.agents.length - x.agents.length); // как на рисунке: собственник, потом у кого больше агентов
  const none = ags.filter((a) => !a.owner || !pos.some((p) => p.key === a.owner));
  if (none.length) cols.push({ k: "none", n: "Не назначен", ic: "ag_userplus", c: "none-c", agents: none });
  return cols;
}

/**
 * Связи между агентами — только из данных: имя агента B в канале агента A («Светлана (нагрузка дня)») → A отдаёт B (подпись —
 * остаток строки канала); имя агента B в описании агента A («Ищет, что пропустил Штурман») → B отдаёт A. → [{ from, to, label }].
 */
export function linksOf(agents) {
  const out = [], seen = new Set();
  const add = (from, to, label) => { const k = from + ">" + to; if (from !== to && !seen.has(k)) { seen.add(k); out.push({ from, to, label }); } };
  const has = (txt, name) => name.length >= 4 && new RegExp("(^|[^\\p{L}])" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u").test(txt);
  for (const a of agents || []) for (const b of agents || []) {
    if (a.key === b.key) continue;
    for (const ch of a.channels || []) if (has(ch, b.name)) add(a.key, b.key, ch.replace(b.name, "").replace(/[()«»:]/g, " ").replace(/\s+/g, " ").trim());
    if (has(String(a.role || ""), b.name)) add(b.key, a.key, "");
  }
  return out;
}
/** Правила агента → отдельные пункты (по предложениям). */
export function rulesOf(a) {
  return String(a?.rules || "").split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim().replace(/\.$/, "")).filter(Boolean);
}
const HOME = { work: "рабочая система", private: "CEOroom", mac: "Mac", cloud: "облако" };
export const homeName = (h) => HOME[h] || h || "";

// ── разметка ──
/** o: { I, esc } */
export function cabinetHtml(d, c, o) {
  const { I, esc } = o;
  if (!d) return wrap(`<p class="agc-note">Загружаю агентов…</p>`);
  if (!d.connected) return wrap(`<p class="agc-note">${d.error === "not_deployed" ? "Раздел «Агенты» ещё не создан в базе." : "Агенты сейчас не ответили. Нажми «Обновить» через минуту."}</p>`);
  if (c.card) { const a = d.agents.find((x) => x.key === c.card); if (a) return wrap(cardHtml(d, a, c, o)); }
  const top = `<div class="agc-top"><h1 data-dr="title">Агенты</h1>
    <div class="agc-seg" role="group" aria-label="Вид">${[["kanban", "Канбан"], ["map", "Карта"]].map(([k, n]) => `<button data-agv="${k}" class="${c.view === k ? "on" : ""}" aria-pressed="${c.view === k}">${n}</button>`).join("")}</div>
    <div class="agc-seg agc-grp" role="group" aria-label="Группировка">${GROUPS.map(([k, n]) => `<button data-agg="${k}" class="${c.group === k ? "on" : ""}" aria-pressed="${c.group === k}">${n}</button>`).join("")}</div>
    <span class="agc-sp"></span>${d.owners?.connected ? `<button class="agc-btn fill" data-agnew aria-label="Новый агент">${I("plus")}<span class="lb">Новый агент</span></button>` : ""}</div>`;
  const body = c.view === "map" ? mapShell(o) : kanbanHtml(d, c, o);
  const lg = c.view === "map" ? legend(o, ["ldata", "wait", "pause", "plan", "own", "man", "none"]) : legend(o, ["ok", "wait", "pause", "plan", "own", "man", "none"]);
  return wrap(top + body + lg, c.view === "map" ? "map" : "kb");
  function wrap(inner, cls = "") { return `<div class="agc"><div class="agc-wrap ${cls}">${inner}</div></div>`; }
}
export function avHtml(a, o, size = "", badge = 0) {
  return `<span class="agc-av${size ? " " + size : ""}${a.key === "focus" ? " lime" : ""}" aria-hidden="true">${o.I(iconOf(a.key))}${badge ? `<span class="agc-badge" data-dr="badge">${badge > 99 ? "99+" : badge}</span>` : ""}</span>`;
}
function stHtml(s, o, short = false) { const [ic, t] = ST[s]; return `<span class="agc-st ${s}">${o.I(ic)}${short ? "" : t}</span>`; }
function personPi(d, key, o) {
  const p = d?.owners?.connected ? d.owners.positions.find((x) => x.key === key) : null;
  if (!p) return `<span class="agc-pi none-c">${o.I("ag_userplus")}</span>`;
  return `<span class="agc-pi ${p.key === OWNER_KEY ? "own-c" : "man-c"}">${o.I(p.key === OWNER_KEY ? "ag_crown" : "ag_user")}</span>`;
}

function kanbanHtml(d, c, o) {
  const { esc } = o;
  const cols = columns(d, c.group);
  const card = (a) => {
    const w = waitingOf(d, a.key), s = stateOf(a, w), la = lastAct(d, a);
    const l3 = la ? `<span class="l3" data-dr="row-title"><b class="num">${esc(whenShort(la.at))}</b> · ${esc(la.text)}</span>`
      : `<span class="l3 dim" data-dr="row-title">${esc(a.schedule || "Пока нет данных о запусках")}</span>`;
    // карточка — article (как карточка Накопителя): клик ловит app.js по data-act, Enter — agents.onKey
    return `<article class="agc-kc ${s}" data-dr="card" data-act="agcard" data-agcard="${esc(a.key)}" role="button" tabindex="0" aria-label="${esc(a.name)}: ${ST[s][1]}${w ? ", ждёт решения " + w : ""}">${avHtml(a, o, "s44", w)}
      <span class="bd"><span class="l1"><span class="nm" data-dr="row-title">${esc(a.name)}</span>${stHtml(s, o)}</span><span class="l2" data-dr="row-title">${esc(a.role)}</span>${l3}</span></article>`;
  };
  return `<div class="agc-board" data-agboard data-dr-hscroll>${cols.map((g) => `<section class="agc-col" aria-label="${esc(g.n)}">
    <div class="agc-colh"><span class="agc-gi ${g.c}">${o.I(g.ic)}</span><h2 data-dr="section">${esc(g.n)}</h2><span class="n num">${g.agents.length}</span></div>
    <div class="agc-stk">${g.agents.map(card).join("") || `<p class="agc-note">${esc(g.note || "Пусто.")}</p>`}</div></section>`).join("")}</div>`;
}

function legend(o, keys) {
  const { I } = o;
  const L = {
    ok: [`<span class="g ok">${I("ag_ccheck")}</span>`, "Работает"], wait: [`<span class="g bdg">2</span>`, "Ждёт решения"],
    pause: [`<span class="g pause">${I("ag_cpause")}</span>`, "Пауза"], plan: [`<span class="g plan">${I("ag_dash")}</span>`, "В планах"],
    own: [`<span class="g pr own-c">${I("ag_crown")}</span>`, "Собственник"], man: [`<span class="g pr man-c">${I("ag_user")}</span>`, "Менеджер"],
    none: [`<span class="g pr none-c">${I("ag_userplus")}</span>`, "Не назначен"], ldata: [`<span class="g ln data"></span>`, "Передаёт"],
    qok: [`<span class="g sg"></span>`, "Правильно"], qer: [`<span class="g sg er"></span>`, "Ошибка"], qno: [`<span class="g sg no"></span>`, "Нет проверки"],
  };
  return `<div class="agc-lgd" data-dr-hscroll>${keys.map((k) => `<span class="li">${L[k][0]}${L[k][1]}</span>`).join("")}</div>`;
}

// ── карта «Поток» ──
function mapShell(o) {
  const { I } = o;
  // свободное поле (утверждено 01.11: «не ограничиваясь одним экраном»): узлы масштабируются и уходят за край по задумке,
  // поэтому правила строки текста design-check к нему не применяются (data-dr-skip); панель масштаба — проверяется
  return `<div class="agc-vp" id="agc-vp"><div class="agc-world" id="agc-world" data-dr-skip></div>
    <div class="agc-ovl agc-zm"><button data-agzoom="out" aria-label="Уменьшить">${I("ag_minus")}</button><span class="pct num" id="agc-pct">100 %</span>
    <button data-agzoom="in" aria-label="Увеличить">${I("plus")}</button><span class="sep"></span><button class="fit" data-agzoom="fit">${I("ag_max")}Показать всё</button></div></div>`;
}
const AW = 248, AH = 60, HW = 230, HH = 68, X = [0, 330, 660], XP = 1010;
/** Раскладка «Потока»: дорожка на группу; в дорожке колонки «Источники» (только отдают) · «Агенты» · «Сводят» (получают) · «Люди». */
export function flowLayout(d, group) {
  const cols = columns(d, group).filter((g) => g.agents.length), links = linksOf(d.agents), people = group === "people";
  const out = new Set(links.map((l) => l.from)), inc = new Set(links.map((l) => l.to));
  const colOf = (k) => (inc.has(k) ? 2 : out.has(k) ? 0 : 1);
  const P = {}, lanes = [];
  let y = 0;
  for (const g of cols) {
    const cnt = [0, 0, 0]; g.agents.forEach((a) => cnt[colOf(a.key)]++);
    const rows = Math.max(...cnt), top = y + 60, used = [0, 0, 0];
    // колонки со связями (источники, сводят) встают между строками средней колонки — линии идут в просвете, не под карточками
    const half = cnt[1] && (cnt[0] || cnt[2]) && [0, 2].some((ci) => cnt[ci] && (rows - cnt[ci]) % 2 === (rows - cnt[1]) % 2) ? 44 : 0;
    const h = 60 + rows * 88 + 20 + half;
    for (const a of g.agents) { const ci = colOf(a.key), off = (rows - cnt[ci]) * 44 + (ci !== 1 ? half : 0); P[a.key] = [X[ci], top + off + used[ci]++ * 88 + AH / 2]; }
    if (people && g.hub) P["G:" + g.k] = [XP, top + (rows * 88 - 28) / 2 + AH / 2 - 16];
    lanes.push({ g, x: -AW / 2 - 24, y, w: (people && g.hub ? XP + HW / 2 : X[2] + AW / 2) + 24 + AW / 2, h, n: g.agents.length });
    y += h + 24;
  }
  const edges = links.filter((l) => P[l.from] && P[l.to]).map((l) => ({ a: l.from, b: l.to, label: l.label }));
  if (people) for (const g of cols) if (g.hub) for (const a of g.agents) if (!out.has(a.key)) edges.push({ a: a.key, b: "G:" + g.k, label: "" });
  const used = [0, 1, 2].filter((i) => Object.keys(P).some((k) => !k.startsWith("G:") && P[k][0] === X[i]));
  const heads = used.map((i) => [["Источники", "Агенты", "Сводят"][i], X[i]]).concat(people ? [["Люди", XP]] : []);
  return { P, lanes, edges, heads, cols };
}
export function mapHtml(d, c, o) {
  const { I, esc } = o, L = flowLayout(d, c.group), P = L.P;
  const rect = (k) => { const p = P[k], hb = k.startsWith("G:"), w = hb ? HW : AW, h = hb ? HH : AH; return { x: p[0] - w / 2, y: p[1] - h / 2, w, h, cx: p[0], cy: p[1] }; };
  let html = "", svg = "", lab = "";
  for (const ln of L.lanes) html += `<div class="agc-cl ln-${esc(ln.g.k)}" style="left:${ln.x}px;top:${ln.y}px;width:${ln.w}px;height:${ln.h}px"><div class="ch"><span class="agc-gi ${ln.g.c}">${I(ln.g.ic)}</span><h2 data-dr="section">${esc(ln.g.n)}</h2><span class="t2 num">${ln.n}</span></div></div>`;
  for (const [t, x] of L.heads) html += `<span class="agc-colt" style="left:${x - AW / 2 + 4}px;top:-40px">${t}</span>`;
  for (const e of L.edges) {
    const A = rect(e.a), B = rect(e.b);
    let dd, mx, my;
    if (B.cx > A.cx + 40) {
      const sx = A.x + A.w, sy = A.cy, tx = B.x - 6, ty = B.cy, hh = (tx - sx) / 2;
      dd = `M${sx} ${sy}C${sx + hh} ${sy} ${tx - hh} ${ty} ${tx} ${ty}`; mx = (sx + tx) / 2; my = (sy + ty) / 2;
    }
    else { const sx = A.cx, sy = A.y + A.h, tx = B.cx, ty = B.y - 6; dd = `M${sx} ${sy}C${sx} ${sy + 40} ${tx} ${ty - 40} ${tx} ${ty}`; mx = (sx + tx) / 2; my = (sy + ty) / 2; }
    svg += `<path class="data" data-a="${esc(e.a)}" data-b="${esc(e.b)}" d="${dd}" marker-end="url(#agc-mk)"/>`;
    if (e.label) lab += `<span class="agc-elab" data-a="${esc(e.a)}" data-b="${esc(e.b)}" style="left:${mx}px;top:${my}px">${esc(e.label)}</span>`;
  }
  for (const k of Object.keys(P)) {
    const r = rect(k), sty = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
    if (k.startsWith("G:")) { const g = L.cols.find((x) => "G:" + x.k === k); html += `<button class="agc-nd hub ${g.c}" data-agnode="${esc(k)}" style="${sty}"><span class="agc-gi ${g.c}">${I(g.ic)}</span><span class="tx"><span class="n2" data-dr="row-title">${esc(g.n)}</span><span class="sbt" data-dr="row-title">${esc(g.pos || "")}</span></span></button>`; continue; }
    const a = d.agents.find((x) => x.key === k), w = waitingOf(d, k), s = stateOf(a, w), la = lastAct(d, a);
    const sb = s === "pause" ? "Пауза" : s === "plan" ? "В планах" : la ? whenShort(la.at) + " · " + la.text : a.schedule || "";
    const ow = c.group !== "people" ? personPi(d, a.owner, o).replace("agc-pi", "agc-pi ow") : "";
    html += `<button class="agc-nd ${s}" data-agnode="${esc(k)}" style="${sty}" aria-label="${esc(a.name)}">${avHtml(a, o, "s36", w)}<span class="tx"><span class="n2" data-dr="row-title">${esc(a.name)}</span><span class="sbt" data-dr="row-title">${esc(sb)}</span></span>${ow}</button>`;
  }
  const bx = [1e9, 1e9, -1e9, -1e9];
  const ext = (x, y, w, h) => { bx[0] = Math.min(bx[0], x); bx[1] = Math.min(bx[1], y); bx[2] = Math.max(bx[2], x + w); bx[3] = Math.max(bx[3], y + h); };
  Object.keys(P).forEach((k) => { const r = rect(k); ext(r.x, r.y, r.w, r.h); }); L.lanes.forEach((l) => ext(l.x, l.y, l.w, l.h)); ext(bx[0], -44, 10, 10);
  const nb = {}; for (const e of L.edges) { (nb[e.a] ||= {})[e.b] = 1; (nb[e.b] ||= {})[e.a] = 1; }
  return { html: `<svg class="agc-ed" aria-hidden="true"><defs><marker id="agc-mk" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>${svg}</svg>${html}${lab}`, box: bx, nb };
}

// ── карточка агента ──
function cardHtml(d, a, c, o) {
  const { I, esc } = o, w = waitingOf(d, a.key), s = stateOf(a, w);
  const pos = d.owners?.connected ? d.owners.positions.find((p) => p.key === a.owner) : null;
  const own = !d.owners?.connected ? "" : pos
    ? `<button class="agc-own" data-agowner="${esc(a.key)}" aria-label="Отвечает ${esc(pos.person)}. Сменить">${personPi(d, a.owner, o)}${esc(pos.person)}</button>`
    : `<button class="agc-own none" data-agowner="${esc(a.key)}">${personPi(d, null, o)}Прикрепить ответственного</button>`;
  const head = `<button class="agc-back" data-agback>${I("left")}Агенты</button>
    <div class="agc-chd agc-box">${avHtml(a, o, "s56", w)}<div class="who"><h1 data-dr="title">${esc(a.name)}</h1><div class="meta"><span class="role" data-dr="focus-title">${esc(a.role)}</span>${own}${stHtml(s, o)}</div></div></div>
    <div class="agc-tabs"><div class="agc-seg" role="tablist" aria-label="Пространства">${[["how", "Как работает"], ["quality", "Качество и правки"]].map(([k, n]) => `<button role="tab" data-agtab="${k}" class="${c.tab === k ? "on" : ""}" aria-selected="${c.tab === k}">${n}</button>`).join("")}</div></div>`;
  const body = c.tab === "quality" ? qualityHtml(d, a, c, o) : howHtml(d, a, c, o);
  const lg = c.tab === "quality" ? legend(o, ["qok", "qer", "qno", "own", "man"]) : legend(o, ["ldata", "pause", "plan", "own", "man", "none"]);
  return head + body + panelHtml(d, a, c, o) + lg;
}
function fn(id, icon, n, sb, o, cls = "") {
  return `<button class="agc-fn pk ${cls}" id="agc-${id}" data-agp="${id}" aria-label="${o.esc(n)}">${icon}<span class="tx"><span class="n2" data-dr="focus-title">${o.esc(n)}</span>${sb ? `<span class="sbt" data-dr="row-title">${o.esc(sb)}</span>` : ""}</span></button>`;
}
const si = (o, i) => `<span class="si">${o.I(i)}</span>`;
function howHtml(d, a, c, o) {
  const { I, esc } = o, links = linksOf(d.agents), ag = (k) => d.agents.find((x) => x.key === k);
  const inn = links.filter((l) => l.to === a.key && ag(l.from)), outl = links.filter((l) => l.from === a.key && ag(l.to));
  const src = [
    ...(a.channels || []).map((ch, i) => fn("c" + i, si(o, "ag_link"), ch, "", o)),
    ...inn.map((l) => fn("a:" + l.from, avHtml(ag(l.from), o, "s36"), ag(l.from).name, l.label || ag(l.from).role, o)),
  ];
  const pos = d.owners?.connected ? d.owners.positions.find((p) => p.key === a.owner) : null;
  const dst = [
    d.owners?.connected ? (pos ? fn("p", personPi(d, a.owner, o).replace("agc-pi", "agc-pi p36"), pos.person, pos.title, o) : fn("p", personPi(d, null, o).replace("agc-pi", "agc-pi p36"), "Не назначен", "Прикрепить ответственного", o, "off")) : "",
    ...outl.map((l) => fn("a:" + l.to, avHtml(ag(l.to), o, "s36"), ag(l.to).name, l.label || ag(l.to).role, o)),
  ].filter(Boolean);
  const steps = (a.skills || []).length ? `<ol>${a.skills.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : `<p class="agc-note">Шаги агента пока не описаны.</p>`;
  const rules = rulesOf(a);
  const rows = [
    a.schedule ? `<div class="agc-rl">${I("ag_clock")}<span class="t" data-dr="row-title">${esc(a.schedule)}</span></div>` : "",
    `<div class="agc-rl">${I("ag_play")}<span class="t" data-dr="row-title">Последний запуск</span><span class="w num">${a.last_run_at ? esc(whenFull(a.last_run_at)) : "нет данных"}</span></div>`,
    a.last_run_note ? `<div class="agc-rl tx">${I("ag_msg")}<span class="t" data-dr="text">${esc(a.last_run_note)}</span></div>` : "",
    a.home ? `<div class="agc-rl">${I("ag_server")}<span class="t" data-dr="row-title">Где работает</span><span class="w">${esc(homeName(a.home))}</span></div>` : "",
    ...liveRows(d, a, o),
  ].join("");
  const jobs = (d.jobs || []).filter((j) => j.agent === a.key).sort((p, q) => Number(OPEN(q)) - Number(OPEN(p)) || (q.waiting || 0) - (p.waiting || 0));
  const jobsHtml = jobs.length ? `<section class="agc-rc agc-box"><h2 data-dr="section">Поручения</h2>${jobs.map((j) => `<button class="agc-rl pk${OPEN(j) ? "" : " closed"}" data-agjob="${j.id}">${I(OPEN(j) ? "ag_hour" : "ag_ccheck")}<span class="t" data-dr="row-title">${esc(j.title)}</span>${j.waiting ? `<span class="agc-badge in">${j.waiting}</span><span class="w">ждёт тебя</span>` : `<span class="w">${OPEN(j) ? "в работе" : "готово"}</span>`}<span class="ch">${I("right")}</span></button>`).join("")}</section>` : "";
  return `<section class="agc-flow agc-box" id="agc-flow"><svg class="agc-fl" id="agc-fl" aria-hidden="true"><defs><marker id="agc-mk2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs></svg>
    <div class="agc-fgrid">
      <div class="agc-fcol" data-fcol="src"><div class="h">Каналы</div>${src.join("") || `<p class="agc-note">Каналы не записаны.</p>`}</div>
      <div class="agc-fcol"><div class="h">Что делает</div><div class="agc-core" id="agc-core"><div class="hd">${avHtml(a, o, "s44")}<span class="nm">${esc(a.name)}</span></div>${steps}</div></div>
      <div class="agc-fcol" data-fcol="dst"><div class="h">Кому отдаёт</div>${dst.join("") || `<p class="agc-note">Пока нет данных.</p>`}</div>
    </div></section>
    <div class="agc-two">
      <section class="agc-rc agc-box rc-rules"><h2 data-dr="section">Правила</h2>${rules.map((r, i) => `<button class="agc-rl pk" data-agp="r${i}">${I("check")}<span class="t" data-dr="row-title">${esc(r)}</span><span class="ch">${I("right")}</span></button>`).join("") || `<p class="agc-note">Правил пока нет.</p>`}</section>
      <section class="agc-rc agc-box rc-sched"><h2 data-dr="section">Расписание</h2>${rows}</section>
    </div>${jobsHtml}`;
}
function liveRows(d, a, o) {
  if (a.key !== "svetlana") return [];
  const s = d.live?.svetlana; if (!s) return [];
  const r = [];
  if (s.mail_drafts) r.push(`<div class="agc-rl">${o.I("mail")}<span class="t" data-dr="row-title">Писем на «Отправить»</span><span class="w num">${s.mail_drafts}</span></div>`);
  if (s.questions) r.push(`<div class="agc-rl">${o.I("ag_msg")}<span class="t" data-dr="row-title">Вопросов в очереди</span><span class="w num">${s.questions}</span></div>`);
  return r;
}
/** Панель справа «Как работает»: канал, агент-сосед, ответственный, правило. */
function panelHtml(d, a, c, o) {
  const id = c.panel; if (!id || c.tab !== "how") return "";
  const { I, esc } = o, row = (k, v, cls = "") => `<div class="pr${cls ? " " + cls : ""}"><span class="k">${k}</span><span class="v">${v}</span></div>`;
  let kind = "", title = "", rows = "", btns = "";
  if (/^c\d+$/.test(id)) {
    const ch = (a.channels || [])[+id.slice(1)]; if (ch == null) return "";
    kind = "Канал"; title = ch; rows = row("Агент", esc(a.name)) + (a.home ? row("Где работает", esc(homeName(a.home))) : "") + row("Связь", "пока нет данных");
  } else if (id.startsWith("a:")) {
    const b = d.agents.find((x) => x.key === id.slice(2)); if (!b) return "";
    const l = linksOf(d.agents).find((x) => (x.from === b.key && x.to === a.key) || (x.from === a.key && x.to === b.key));
    kind = l?.from === a.key ? "Получатель" : "Источник"; title = b.name;
    rows = row("Что делает", esc(b.role), "tx") + (l?.label ? row("Передаёт", esc(l.label)) : "") + row("Состояние", ST[stateOf(b, waitingOf(d, b.key))][1]);
    btns = `<button class="agc-btn sec" data-agcard="${esc(b.key)}">${I("right")}Открыть</button>`;
  } else if (id === "p") {
    const pos = d.owners?.connected ? d.owners.positions.find((p) => p.key === a.owner) : null;
    const tr = traceOf(d, a.key), wk = tr.gave.filter((h) => h.at && Date.now() - new Date(h.at).getTime() < 7 * DAY);
    kind = "Ответственный"; title = pos ? pos.person : "Не назначен";
    rows = pos ? row("Должность", esc(pos.title)) + row("Отдал за 7 дней", `<span class="num">${wk.length}</span>`) + row("Решено", `<span class="num">${wk.filter((h) => h.decision).length}</span>`) + row("Проверок за 7 дней", `<span class="num">${quality7(tr.check).n}</span>`)
      : row("Почему важно", "С этого человека спрашиваешь за агента: он получает, что агент отдаёт, и проверяет его.", "tx");
    btns = `<button class="agc-btn sec" data-agowner="${esc(a.key)}">${I("ag_user")}${pos ? "Сменить" : "Прикрепить ответственного"}</button>`
      + (pos && pos.key !== OWNER_KEY ? `<button class="agc-btn sec" data-person="${esc(pos.person)}">${I("inbox")}Задачи</button>` : "");
  } else if (/^r\d+$/.test(id)) {
    const r = rulesOf(a)[+id.slice(1)]; if (r == null) return "";
    kind = "Правило"; title = r; rows = row("Агент", esc(a.name)) + row("Где записано", "карточка агента");
    btns = `<button class="agc-btn sec" data-agfixrule="${+id.slice(1)}">${I("ag_pencil")}Изменить</button>`;
  } else return "";
  return `<aside class="agc-pnl agc-box" aria-label="Подробно"><div class="pnh">${kind}<button class="x" data-agpclose aria-label="Закрыть">${I("x")}</button></div>
    <h2 data-dr="section">${esc(title)}</h2>${rows}${btns ? `<div class="pb">${btns}</div>` : ""}</aside>`;
}
function qualityHtml(d, a, c, o) {
  const { I, esc } = o, tr = traceOf(d, a.key), q = quality7(tr.check);
  const pos = d.owners?.connected ? d.owners.positions.find((p) => p.key === a.owner) : null;
  const segs = q.segs.map((s) => `<i class="${s.st === "ok" ? "" : s.st}" title="${s.day}${s.st === "er" ? " · ошибка" : s.st === "no" ? " · нет проверки" : " · правильно"}"></i>`).join("");
  const sum = q.n ? `За 7 дней: <b class="num">${q.n}</b> ${plural(q.n, "проверка", "проверки", "проверок")}, <b class="num qok">${q.ok}</b> — работает правильно, <b class="num qer">${q.er}</b> — ошибка`
    : "За 7 дней проверок не было";
  const who = (h) => (h.source === "owner" ? "Владимир" : d.owners?.positions?.find((p) => p.key === h.position)?.person || "Агент");
  const today = tr.check.find((h) => dayKey(h.at) === dayKey(Date.now()));
  const gave = tr.gave.slice(0, 3);
  const todo = gave.length ? gave.map((h) => `<div class="agc-qdo">${avHtml(a, o, "s36")}<span class="qt"><span class="hd2 num">${esc(whenShort(h.at))}${h.decision ? " · решено" : " · ждёт решения"}</span>${esc(h.gave)}</span>${/^j\d+-/.test(h.id) ? `<button class="lnk" data-agjob="${esc(h.id.slice(1).split("-")[0])}">Открыть</button>` : ""}</div>`).join("")
    : a.last_run_note ? `<div class="agc-qdo">${avHtml(a, o, "s36")}<span class="qt"><span class="hd2 num">${esc(whenShort(a.last_run_at))}</span>${esc(a.last_run_note)}</span></div>`
    : `<p class="agc-note">Агент пока ничего не отдал в CEOroom.</p>`;
  const fixes = tr.fix.slice(0, 6).map((h) => `<div class="agc-pv"><div class="pvh"><span class="num">${esc(whenShort(h.at))}</span>${personPi(d, h.source === "owner" ? OWNER_KEY : h.position, o)}<b>${esc(who(h))}</b></div><div class="pvt">${esc(h.decision || h.gave)}</div></div>`).join("")
    || `<p class="agc-note">Правок пока нет.</p>`;
  return `<section class="agc-qs agc-box"><div class="qline">${sum}</div><div class="qbar"><span class="t2 num">${q.from}</span><span class="segs">${segs}</span><span class="t2 num">${q.to}</span></div></section>
    <div class="agc-qgrid">
      <section class="agc-rc agc-box q-check"><h2 data-dr="section">Проверка дня</h2><div class="sub num">${ddmm(dayKey(Date.now()))}${pos ? " · отвечает " + esc(pos.person) : ""}</div>
        ${today ? `<div class="agc-done ${checkOk(today) ? "ok" : "er"}">${I(checkOk(today) ? "ag_ccheck" : "ag_alert")}Сегодня: ${checkOk(today) ? "работает правильно" : "есть ошибка"}${today.decision && !/^(работает правильно|есть ошибка)$/i.test(today.decision) ? " · " + esc(today.decision) : ""}</div>` : ""}
        ${todo}
        <form class="agc-chk" id="agc-chk"><div class="agc-yn"><button type="button" class="agc-btn sec" data-agcheck="ok"${c.busy ? " disabled" : ""}><span class="qok">${I("ag_ccheck")}</span>Правильно</button><button type="button" class="agc-btn sec" data-agcheck="err"${c.busy ? " disabled" : ""}><span class="qer">${I("ag_alert")}</span>Есть ошибка</button></div>
        <textarea id="agc-chk-t" class="agc-fld" rows="1" maxlength="600" placeholder="Комментарий" aria-label="Комментарий к проверке">${esc(c.draftCheck || "")}</textarea></form></section>
      <section class="agc-rc agc-box q-fix"><h2 data-dr="section">Правки агента</h2>${fixes}</section>
    </div>
    <form class="agc-talk agc-box" id="agc-fix"><h2 data-dr="section">Поправить агента</h2><span class="agc-tf"><textarea id="agc-fix-t" rows="1" maxlength="580" placeholder="Что агенту делать иначе" aria-label="Что агенту делать иначе">${esc(c.draftFix || "")}</textarea>
      <button class="ib" aria-label="Записать правку"${c.busy ? " disabled" : ""}>${I("ag_send")}</button></span></form>`;
}
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);
