// CEOroom — главная «Пункт управления», три экрана (01.11 вечер, Владимир: «мне нужны все три», «можешь это всё вливать»):
//   «Календарь» (рисунок A) — календарь как в Google на всю ширину (День / Неделя), ниже Фокусник + Power Manager, ниже Накопитель;
//   «Фокус» (рисунок B) — три колонки: узкий календарь дня · Фокусник · Power Manager, ниже Накопитель;
//   «Компания» — Power Manager и Накопитель сверху, Фокусник и календарь дня ниже (так в рисунке: index.html, комментарий в шапке).
// И меню разделов слева (рисунок nav-sidebar) вместо всплывающего «Ещё»; на телефоне — нижняя панель
// Главная · Накопитель · Задачи · Календарь · Ещё.
// Рисунки: (закрытая папка)/redesign-apple/glavnaya-v3/ и nav-sidebar/. Отзыв: owner-feedback.md «01.11 поздний вечер».
// Размеры — как в Google Календаре и Todoist (жалоба «то растянутые, то сплюснутые»): час 48 px (телефон 52), шапка дней 64 px,
// колонка времени 56 px, событие — по длительности, текст событий 13/12 px; строка задачи 48 px; карточки Фокусника ≤ 140 px.
// Здесь — логика без DOM (tests/home3_test.ts) и вёрстка строками; данные дают app.js и home.js, вид — app/home3.css.

import { buildPeople, staffGroup } from "./nakopitel.js";

export const HOME3_ICONS = {
  dash: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  panel: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
};

/** Переключатель экранов главной: id → подпись. */
export const SCREENS = Object.freeze([["cal", "Календарь"], ["focus", "Фокус"], ["company", "Компания"]]);

/**
 * Порядок блоков на странице экрана. Компьютер: cal — календарь на всю ширину, duo — Фокусник + Power Manager, tri — три колонки
 * (день · Фокусник · Power Manager), pmw — Power Manager широкий, fkday — Фокусник + календарь дня, nk — Накопитель.
 * Телефон — всё в одну колонку: cal, fk, pm, nk в порядке экрана.
 * @param {string} screen @param {boolean} [phone]
 */
export function screenBlocks(screen, phone = false) {
  if (phone) return screen === "focus" ? ["fk", "cal", "pm", "nk"] : screen === "company" ? ["pm", "nk", "fk", "cal"] : ["cal", "fk", "pm", "nk"];
  return screen === "focus" ? ["tri", "nk"] : screen === "company" ? ["pmw", "nk", "fkday"] : ["cal", "duo", "nk"];
}

// ── календарь ──
/** Высота часа, px: как в Google Календаре (компьютер 48, телефон 52). */
export const HOUR_PX = Object.freeze({ desk: 48, phone: 52 });
/** С какого часа показать сетку при открытии: текущий час − 1, но не раньше 7:00 и так, чтобы хватило места до 24:00. */
export function startHour(nowMin, visibleHours, isToday = true) {
  const vis = Math.max(1, Math.min(24, visibleHours || 10));
  const h = isToday ? Math.floor((Number(nowMin) || 0) / 60) - 1 : 7;
  return Math.max(0, Math.min(Math.max(7, h), 24 - vis));
}
/** «3 ч 30 мин», «2 ч», «45 мин». */
export function durText(min) {
  const v = Math.max(0, Math.round(Number(min) || 0)), h = Math.floor(v / 60), m = v % 60;
  return h ? `${h} ч${m ? ` ${m} мин` : ""}` : `${m} мин`;
}
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}
/** Роль, которой больше всего за день (минуты из сводки календаря), или null. */
export function domRole(minutes) {
  let best = null, max = 0;
  for (const r of ["owner", "manager", "specialist", "recovery"]) { const v = Number(minutes?.[r]) || 0; if (v > max) { max = v; best = r; } }
  return best;
}
const ROLE_CLS = { owner: "r-own", manager: "r-man", specialist: "r-spe", recovery: "r-rec", fde: "r-fde" };
const ROLE_IC = { owner: "crown", manager: "work", specialist: "clip", recovery: "heart", fde: "code" };
const ROLE_NAME = { owner: "Собственник", manager: "Менеджер", specialist: "Специалист", recovery: "Восстановление", fde: "FDE" };
/** Цвет события: роль события (Google — размеченная роль; окно «Решения» — тоже), иначе по виду. */
export function evTone(it) {
  if (it?.role && ROLE_CLS[it.role]) return ROLE_CLS[it.role];
  return { insp: "r-spe", meet: "r-man", learn: "r-spe", task: "k-task", slot: "k-slot" }[it?.k] || "k-none";
}
const MON_G = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const MON_N = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const WD2 = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const WDL = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];
const dn = (d) => +d.slice(8, 10), dm = (d) => +d.slice(5, 7) - 1;
const dw = (d) => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7;
/** Заголовок календаря: неделя «2 – 8 ноября» / «27 октября – 2 ноября», день «Пятница, 6 ноября». */
export function calTitle(days, view) {
  if (!days?.length) return "";
  const a = days[0], b = days[days.length - 1];
  if (view === "day" || days.length === 1) return `${WDL[dw(a)]}, ${dn(a)} ${MON_G[dm(a)]}`;
  return dm(a) === dm(b) ? `${dn(a)} – ${dn(b)} ${MON_G[dm(b)]}` : `${dn(a)} ${MON_G[dm(a)]} – ${dn(b)} ${MON_G[dm(b)]}`;
}
export const monthName = (d) => MON_N[dm(d)];
/** Сколько встреч и свободного времени — строка под Фокусником: «3 встречи, свободно 7 ч 50 мин.» */
export function dayLine(meetings, freeMin) {
  if (meetings == null) return "";
  const m = meetings ? `${meetings} ${plural(meetings, "встреча", "встречи", "встреч")}` : "Встреч нет";
  return freeMin > 0 ? `${m}, свободно ${durText(freeMin)}.` : `${m}.`;
}

/**
 * Календарь как в Google: неделя или день. d — данные (app.js): { days, byDay: { [day]: items с a, b, lane, ln }, allday,
 * free: [{start,end}], summary: [{day, minutes}], today, nowMin, loading, note, anchor }.
 * o: { I, esc, view: "week"|"day", variant: "full"|"mini", phone, wp(iso) → { day, min }, hm(min) → "08:00", rh }.
 */
export function hcalHtml(d, o) {
  const { I, esc } = o, view = o.view === "week" && !o.phone ? "week" : "day", mini = o.variant === "mini";
  const days = d.days || [], n = days.length, rh = o.rh || (o.phone ? HOUR_PX.phone : HOUR_PX.desk), td = d.today;
  const sum = (day) => (d.summary || []).find((s) => s.day === day)?.minutes || null;
  // ── шапка ──
  let head;
  if (mini) {
    const cnt = (d.byDay?.[days[0]] || []).filter((x) => x.k !== "task" && x.k !== "slot").length;
    head = `<div class="h3-hd">${I("cal")}<h2>${days[0] === td ? "Сегодня" : esc(calTitle(days, "day"))}</h2><span class="h3-n">${d.loading ? "" : cnt ? `${cnt} ${plural(cnt, "встреча", "встречи", "встреч")}` : "встреч нет"}</span></div>`;
  } else {
    const ttl = o.phone ? monthName(d.anchor || days[0]) : calTitle(days, view);
    head = `<div class="hc-h">${I("cal")}<h2 class="hc-ttl">${esc(ttl)}</h2>
      <button class="h3-pill" data-hc="today">Сегодня</button>
      <span class="hc-arr"><button class="h3-ib" data-hc="prev" aria-label="${view === "week" ? "Прошлая неделя" : "Прошлый день"}">${I("left")}</button><button class="h3-ib" data-hc="next" aria-label="${view === "week" ? "Следующая неделя" : "Следующий день"}">${I("right")}</button></span>
      <span class="h3-sp"></span>
      ${o.phone ? "" : `<div class="h3-seg sm" role="tablist" aria-label="Вид календаря">${[["day", "День"], ["week", "Неделя"]].map(([v, l]) => `<button role="tab" aria-selected="${view === v}" class="${view === v ? "on" : ""}" data-hc="${v}">${l}</button>`).join("")}</div>`}</div>`;
  }
  // ── строка дней: неделя — шапка колонок; день — полоса недели (как в Google на телефоне) ──
  let daysRow = "";
  if (view === "week") {
    daysRow = `<div class="hc-days" style="--n:${n}"><span class="hc-axh"></span>${days.map((day) => {
      const r = domRole(sum(day));
      return `<button class="hc-dh${day === td ? " today" : ""}${dw(day) >= 5 ? " we" : ""}" data-hcday="${day}" aria-label="${esc(calTitle([day], "day"))}">
        <span class="hc-wd">${WD2[dw(day)]}</span><span class="hc-dn">${dn(day)}</span>${r ? `<span class="h3-ri sm ${ROLE_CLS[r]}" title="Больше всего: ${esc(ROLE_NAME[r])}">${I(ROLE_IC[r])}</span>` : ""}</button>`;
    }).join("")}</div>`;
  } else if (!mini && d.week?.length) {
    daysRow = `<div class="hc-strip">${d.week.map((day) => {
      const r = domRole(sum(day));
      return `<button class="hc-sd${day === td ? " today" : ""}${day === days[0] ? " on" : ""}" data-hcday="${day}" aria-label="${esc(calTitle([day], "day"))}" aria-pressed="${day === days[0]}">
        <span class="hc-wd">${WD2[dw(day)]}</span><span class="hc-dn">${dn(day)}</span><i class="${r ? ROLE_CLS[r] : ""}"></i></button>`;
    }).join("")}</div>`;
  }
  // ── весь день ──
  const ad = (d.allday || []).filter((e) => view === "week" || e.i0 === 0);
  const allday = ad.length ? `<div class="hc-ad" style="--n:${n}"><span class="hc-adl">весь день</span><div class="hc-adg">${ad.slice(0, 4).map((e) => {
    const attr = e.ev ? `data-ev="${esc(e.ev)}"` : e.card ? `data-card="${esc(e.card)}"` : "", tag = attr ? "button" : "span";
    const col = view === "week" ? `grid-column:${e.i0 + 1} / ${e.i1 + 2}` : "grid-column:1 / 2";
    return `<${tag} class="hc-ae ${evTone(e)}" style="${col}" ${attr} title="${esc(e.title + (e.sub ? " · " + e.sub : ""))}">${esc(e.title)}</${tag}>`;
  }).join("")}</div></div>` : "";
  // ── сетка: оси 0–24, видна часть, прокрутка к текущему часу (app.js после отрисовки) ──
  const y = (min) => (min / 60) * rh;
  let axis = "";
  for (let x = 1; x < 24; x++) axis += `<span style="top:${x * rh}px">${x}:00</span>`;
  const cols = days.map((day) => {
    let s = "";
    if (day === td) for (const f of d.free || []) {
      const a0 = o.wp(f.start), b0 = o.wp(f.end);
      if (a0.day > day || b0.day < day) continue;
      const a = a0.day < day ? 0 : a0.min, b = b0.day > day ? 1440 : b0.min;
      if (b - a < 30) continue;
      const h = y(b) - y(a) - 4;
      s += `<div class="hc-free" style="top:${y(a) + 2}px;height:${h}px" title="Свободно ${o.hm(a)}–${o.hm(b)}">${h >= 28 ? `<span>${I("clock")}${esc(durText(b - a))}</span>` : ""}</div>`;
    }
    for (const it of d.byDay?.[day] || []) {
      const w = 100 / Math.max(1, it.ln || 1), top = y(it.a), h = Math.max(y(it.b) - top, 18);
      const time = it.k === "task" ? o.hm(it.a) : `${o.hm(it.a)}–${o.hm(it.b)}`;
      const past = day < td || (day === td && it.b <= d.nowMin);
      const label = `${time}, ${it.full || it.title}${it.sub ? ", " + it.sub : ""}`;
      const two = h >= 38, sub = it.sub || time;
      const attr = it.ev ? `data-ev="${esc(it.ev)}"` : it.card ? `data-card="${esc(it.card)}"` : "", tag = attr ? "button" : "div";
      s += `<${tag} class="hc-ev ${evTone(it)}${two ? "" : " one"}${past ? " past" : ""}${it.done ? " done" : ""}" style="top:${top + 1}px;height:${h - 2}px;left:calc(${(w * (it.lane || 0)).toFixed(3)}% + 2px);width:calc(${w.toFixed(3)}% - 4px)" ${attr} title="${esc(label)}" aria-label="${esc(label)}"><b>${esc(it.title)}</b><span>${esc(two ? sub : time)}</span></${tag}>`;
    }
    if (day === td) s += `<div class="hc-now" data-hcnow style="top:${y(d.nowMin)}px"></div>`;
    return `<div class="hc-col${day === td ? " today" : ""}" data-cday="${day}">${s}</div>`;
  }).join("");
  const note = d.note ? `<p class="hc-note">${esc(d.note)}</p>` : "";
  const legend = mini || o.phone ? "" : `<div class="hc-leg">${["owner", "manager", "specialist"].map((r) => `<span class="hc-lg"><span class="h3-ri sm ${ROLE_CLS[r]}">${I(ROLE_IC[r])}</span>${ROLE_NAME[r]}</span>`).join("")}
    <span class="hc-sep"></span><span class="hc-lg"><i class="hc-lfree"></i>Свободно</span><span class="hc-lg"><i class="hc-lnow"></i>Сейчас</span></div>`;
  return `<section class="h3c hc hc-${view}${mini ? " hc-mini" : ""}" data-box aria-label="Календарь">${head}${daysRow}${allday}
    <div class="hc-scroll" data-hcscroll data-rh="${rh}" style="--rh:${rh}px"><div class="hc-body" style="--n:${n};height:${24 * rh}px">
      <div class="hc-axis" aria-hidden="true">${axis}</div><div class="hc-cols" style="--n:${n}">${cols}</div></div></div>${note}${legend}</section>`;
}

// ── Power Manager: только то, что уже приходит (поручения сотрудникам, «ждут тебя»), без новых данных ──
/**
 * → { connected, insight, tiles: [{ id, v, label, icon, jump, attn }], leads: [{ id, name, dept, person, late, n }] }.
 * @param {{ staff?: any[], depts?: any[], connected?: boolean, waitN?: number|null, today?: string, now?: number }} p
 */
export function pmModel(p) {
  const now = p.now ?? Date.now(), staff = p.staff || [];
  const n = { late: 0, wait: 0, work: 0 };
  for (const r of staff) { const g = staffGroup(r, now); if (g === "late") n.late++; else if (g === "wait") n.wait++; else if (g === "work") n.work++; }
  const deptName = (id) => (p.depts || []).find((x) => x.id === id)?.name || "";
  const leads = buildPeople(staff, { today: p.today, now }).cols.filter((c) => c.lead)
    .map((c) => ({ id: c.lead, name: c.name, dept: deptName(c.dept), person: c.person, late: c.late, n: c.n }))
    .sort((a, b) => b.late - a.late || b.n - a.n);
  const top = leads[0];
  const insight = !p.connected ? "Рабочая система сейчас не ответила — обновлю сам."
    : top?.late ? `Больше всего просрочено: ${top.name} — ${top.late}.`
    : "Просрочек у руководителей нет.";
  const tiles = [
    { id: "late", v: p.connected ? n.late : null, label: "Просрочено", icon: "alert", jump: "staff", attn: n.late > 0 },
    { id: "wait", v: p.connected ? n.wait : null, label: "Проверить", icon: "check", jump: "staff", attn: false },
    { id: "work", v: p.connected ? n.work : null, label: "В работе", icon: "play", jump: "staff", attn: false },
    { id: "me", v: p.waitN ?? null, label: "Ждут тебя", icon: "hourglass", jump: "wait", attn: false },
  ];
  return { connected: !!p.connected, insight, tiles, leads };
}
export function pmHtml(m, o) {
  const { I, esc } = o, rows = m.leads.slice(0, o.rows ?? 3);
  return `<section class="h3c pm${o.wide ? " pm-wide" : ""}" data-box aria-label="Power Manager">
    <div class="h3-hd">${I("gauge")}<h2>Power Manager</h2></div>
    <p class="pm-ins">${esc(m.insight)}</p>
    <div class="pm-kpis">${m.tiles.map((t) => `<button class="pm-kpi" data-jump="${t.jump}" aria-label="${esc(t.label)}: ${t.v ?? "нет данных"}">${I(t.icon)}
      <span class="v">${t.v ?? "—"}${t.attn ? `<i aria-hidden="true"></i>` : ""}</span><span class="c">${esc(t.label)}</span></button>`).join("")}</div>
    <div class="pm-deps">${rows.map((r) => `<button class="pm-dep" ${r.person ? `data-person="${esc(r.person)}"` : 'data-jump="staff"'} title="Все поручения: ${esc(r.name)}">${I("user")}
      <span class="dn">${r.dept && r.dept !== r.name ? `<b>${esc(r.dept)}</b> · ` : ""}<span>${esc(r.name)}</span></span><span class="dc ${r.late ? "a" : "o"}" aria-label="Срок прошёл: ${r.late}">${r.late}</span></button>`).join("")
      || `<p class="h3-note">${m.connected ? "Поручений сотрудникам нет." : "Загружаю…"}</p>`}
      ${m.leads.length > rows.length ? `<button class="h3-more" data-jump="staff">Все руководители${I("right")}</button>` : ""}</div></section>`;
}

// ── Фокусник: три задачи, «Взять», «Другую» ──
/**
 * d: { card (fokusNow), pick (fokusPick: 3 задачи), line, done, work (мин помидора), loading, connected, dense, pre }.
 */
export function fkHtml(d, o) {
  const { I, esc } = o;
  const total = d.done + Math.max(1, d.pick.length);
  const segs = Array.from({ length: Math.min(8, total) }, (_, i) => `<i class="${i < d.done ? "d" : ""}"></i>`).join("");
  const prog = `<div class="fk-prog" title="Сделано сегодня и три задачи Фокусника"><span>Сделано ${d.done} из ${total}</span><span class="fk-segs" aria-hidden="true">${segs}</span></div>`;
  const head = `<div class="h3-hd">${I("target")}<h2>Фокусник</h2>${d.dense ? "" : prog}<button class="h3-ib fk-info" data-go="fokus" aria-label="Фокусник: как он выбирает" title="Как он выбирает">${I("info")}</button></div>
    ${d.dense ? prog : ""}${d.line ? `<p class="fk-line">${esc(d.line)}</p>` : ""}`;
  const c = d.card;
  let main;
  if (c.kind === "task") {
    const x = c.x, first = d.pick[0], why = String(first?.why || c.why || "").split(" · ").slice(0, 2).join(" · ");
    const title = o.plain(x.t.title);
    main = `<div class="fk-t1">
      <div class="fk-tx"><div class="fk-meta"><button class="h3-ri ${ROLE_CLS[x.role] || ""}" data-v3role="${esc(x.ref)}" aria-label="Роль: ${esc(ROLE_NAME[x.role] || "")}. Поменять" title="${esc(ROLE_NAME[x.role] || "")}">${I(ROLE_IC[x.role] || "user")}</button><span>${esc(ROLE_NAME[x.role] || "")} · ${d.work} мин</span></div>
        <h3 class="fk-h" title="${esc(title)}"><button data-card="${x.kind === "work" ? "w:" : "p:"}${esc(x.t.id)}">${esc(title)}</button></h3>
        ${why ? `<p class="fk-why">Рекомендую: ${esc(why.charAt(0).toLocaleLowerCase("ru") + why.slice(1))}</p>` : ""}</div>
      <div class="fk-acts"><button class="h3-btn fill" data-v3take="${esc(x.t.work_id)}">${I("play")}<span>Взять · ${d.work} мин</span></button>
        <button class="h3-btn ghost" data-v3="other">${I("shuffle")}<span>Другую</span></button></div></div>`;
  } else if (c.kind === "pause") {
    main = `<div class="fk-t1"><div class="fk-tx"><div class="fk-meta"><span>Пауза</span></div><h3 class="fk-h">Пять минут с музыкой</h3>
      <p class="fk-why">Не срочно — можешь продолжить, но рекомендую: ${esc((d.load?.reasons || []).join(", ") || "голове нужен перерыв")}.</p></div>
      <div class="fk-acts"><button class="h3-btn fill" data-fk="pause_yes">${I("music")}<span>Пауза</span></button><button class="h3-btn ghost" data-fk="pause_no">${I("play")}<span>Продолжить</span></button></div></div>`;
  } else if (c.kind === "wait") {
    const t = o.plain(c.x.t.title);
    main = `<div class="fk-t1"><div class="fk-tx"><div class="fk-meta"><span>Делает Claude</span></div><h3 class="fk-h" title="${esc(t)}"><button data-card="${c.x.kind === "work" ? "w:" : "p:"}${esc(c.x.t.id)}">${esc(t)}</button></h3>
      <p class="fk-why">Пока ждёшь — новую не бери: пауза, музыка. Не срочно — можно и другую.</p></div>
      <div class="fk-acts"><button class="h3-btn fill" data-fk="music">${I("music")}<span>Музыка</span></button><button class="h3-btn ghost" data-fk="wait_skip">${I("shuffle")}<span>Другую</span></button></div></div>`;
  } else {
    main = `<div class="fk-t1 empty"><div class="fk-tx"><h3 class="fk-h">${d.connected === false ? "Накопитель сейчас не ответил" : d.loading ? "Загружаю задачи…" : "Свободно. Всё, что ждало тебя, разобрано."}</h3></div>
      <div class="fk-acts"><button class="h3-btn ghost" data-v3="music">${I("music")}<span>Музыка</span></button></div></div>`;
  }
  const rest = c.kind === "task" ? d.pick.slice(1) : d.pick.slice(0, 2);
  const rows = rest.map((p) => {
    const t = o.plain(p.title);
    return `<div class="fk-row"><button class="fk-ck" data-v3done="${esc(p.ref)}" aria-label="Готово: ${esc(t)}"><span></span></button>
      <button class="fk-rt" data-card="w:w${esc(p.workId)}" title="${esc(t)}">${esc(t)}</button>
      <button class="h3-ri ${ROLE_CLS[p.role] || ""}" data-v3role="${esc(p.ref)}" aria-label="Роль: ${esc(ROLE_NAME[p.role] || "")}. Поменять" title="${esc(ROLE_NAME[p.role] || "")}">${I(ROLE_IC[p.role] || "user")}</button></div>`;
  }).join("");
  return `<section class="h3c fk${d.dense ? " dense" : ""}" data-box aria-label="Фокусник">${head}${main}${rows ? `<div class="fk-rows">${rows}</div>` : ""}</section>`;
}

// ── меню разделов (рисунок nav-sidebar) ──
/** Пункты меню слева: [id, подпись, значок, атрибут перехода]; группы разделены чертой. */
export const NAV = Object.freeze([
  [["home", "Пункт управления", "dash", 'data-go="home"'], ["inbox", "Накопитель", "inbox", 'data-go="inbox"'], ["tasks", "Задачи", "listc", 'data-go="tasks"'],
    ["board", "Доска", "kanban", 'data-go="board"'], ["cal", "Календарь", "cal", 'data-go="cal"']],
  [["fokus", "Фокусник", "target", 'data-go="fokus"'], ["agents", "Агенты", "bot", 'data-jump="agents"'], ["rec", "Записи", "wave", 'data-go="rec"'], ["dev", "Разработка", "code", 'data-go="dev"']],
  [["sec", "Безопасность", "shield", 'data-go="sec"'], ["morning", "Утро", "sun", 'data-act="music"']],
]);
/** Нижняя панель телефона. */
export const TABBAR = Object.freeze([["home", "Главная", "dash", 'data-go="home"'], ["inbox", "Накопитель", "inbox", 'data-go="inbox"'],
  ["tasks", "Задачи", "listc", 'data-go="tasks"'], ["cal", "Календарь", "cal", 'data-go="cal"'], ["more", "Ещё", "dots", 'data-act="more"']]);
export const THEME_CYCLE = Object.freeze([["dark", "moon", "Тёмная"], ["warm", "half", "Средняя"], ["light", "sun", "Светлая"]]);
export const nextTheme = (id) => THEME_CYCLE[(Math.max(0, THEME_CYCLE.findIndex((t) => t[0] === id)) + 1) % THEME_CYCLE.length][0];
const badge = (n) => (n ? `<span class="sb-badge">${n > 99 ? "99+" : n}</span>` : "");

/** o: { I, esc, tab, mini, badges: { inbox, agents, sec }, theme, menu, email } */
export function sidebarHtml(o) {
  const { I, esc } = o, th = THEME_CYCLE.find((t) => t[0] === o.theme) || THEME_CYCLE[0];
  const it = ([id, name, icon, attr]) => `<button class="sb-it${o.tab === id ? " on" : ""}" ${attr}${o.tab === id ? ' aria-current="page"' : ""} title="${esc(name)}" aria-label="${esc(name)}${o.badges?.[id] ? ": " + o.badges[id] : ""}">
    <span class="sb-ic">${I(icon)}${o.mini ? badge(o.badges?.[id]) : ""}</span><span class="sb-tx">${esc(name)}</span>${o.mini ? "" : badge(o.badges?.[id])}</button>`;
  const menu = o.menu ? `<div class="sb-menu" role="menu"><div class="sb-who">${esc(o.email || "")}</div><button role="menuitem" data-act="logout">${I("logout")}Выйти</button></div>` : "";
  const themeBtn = `<button class="sb-ib" data-act="theme-next" aria-label="Тема: ${th[2]}. Поменять" title="Тема: ${th[2]}">${I(th[1])}</button>`;
  const fold = `<button class="sb-ib" data-act="sbmini" aria-label="${o.mini ? "Развернуть меню" : "Свернуть меню"}" title="${o.mini ? "Развернуть" : "Свернуть"}">${I("panel")}</button>`;
  return `<div class="sb-h"><span class="sb-mk">${I("cal")}</span><span class="sb-brand">CEOroom</span>${o.mini ? "" : fold}</div>
    <div class="sb-qa"><button class="sb-qb" data-v3="ask" aria-label="Спросить" title="Спросить">${I("mic")}<span>Спросить</span></button><button class="sb-qb" data-v3="voice" aria-label="Говорить" title="Говорить">${I("voice")}<span>Говорить</span></button></div>
    ${NAV.map((g) => `<div class="sb-grp">${g.map(it).join("")}</div>`).join("")}
    <div class="sb-f">${o.mini ? themeBtn + fold : ""}<button class="sb-av" data-act="menu" aria-label="Аккаунт" aria-expanded="${!!o.menu}">PK</button><span class="sb-who-n">Paweł</span>${o.mini ? "" : themeBtn}${menu}</div>`;
}
/** o: { I, esc, tab, badges } */
export function tabbarHtml(o) {
  const { I, esc } = o, on = (id) => o.tab === id || (id === "more" && o.more);
  return TABBAR.map(([id, name, icon, attr]) => `<button class="tb3${on(id) ? " on" : ""}" ${attr}${on(id) ? ' aria-current="page"' : ""}><span class="ic">${I(icon)}${badge(o.badges?.[id])}</span><span>${esc(name)}</span></button>`).join("");
}
/** Окно «Ещё» на телефоне (рисунок sidebar-phone-more). */
export function moreSheetHtml(o) {
  const { I, esc } = o, th = THEME_CYCLE.find((t) => t[0] === o.theme) || THEME_CYCLE[0];
  const row = (attr, icon, name, right = "") => `<button class="ms-row" ${attr}>${I(icon)}<span>${esc(name)}</span>${right || I("right", "ms-ch")}</button>`;
  return `<div class="scrim" data-act="close-layer"></div><div class="ms-sheet" role="dialog" aria-label="Ещё"><span class="ms-grab" aria-hidden="true"></span>
    <div class="ms-qa"><button class="sb-qb" data-v3="ask">${I("mic")}<span>Спросить</span></button><button class="sb-qb" data-v3="voice">${I("voice")}<span>Говорить</span></button></div>
    ${row('data-go="board"', "kanban", "Доска")}${row('data-go="fokus"', "target", "Фокусник")}${row('data-jump="agents"', "bot", "Агенты", o.badges?.agents ? badge(o.badges.agents) : "")}${row('data-go="rec"', "wave", "Записи")}
    ${row('data-go="dev"', "code", "Разработка")}${row('data-go="sec"', "shield", "Безопасность", o.badges?.sec ? badge(o.badges.sec) : "")}${row('data-act="music"', "sun", "Утро")}
    ${row('data-act="theme-next"', th[1], "Тема", `<span class="ms-val">${th[2]}</span>`)}${row('data-act="logout"', "logout", "Выйти", " ")}</div>`;
}

/** Роль дня — фишка в шапке главной: «День собственника». */
export const DAY_ROLE = Object.freeze({ owner: "День собственника", manager: "День менеджера", specialist: "День специалиста", fde: "День FDE" });
export { ROLE_CLS, ROLE_IC, ROLE_NAME };
