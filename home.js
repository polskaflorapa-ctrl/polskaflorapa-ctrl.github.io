// CEOroom v3 — «Пункт управления» (стартовый экран) и экраны, куда из него проваливаешься:
//   home  (А) с 01.11 — три экрана «Календарь · Фокус · Компания» (app/home3.js, рисунки glavnaya-v3); до 01.11 были модули: «Сейчас — одна задача» (Фокусник: роль + одна строка «почему эта», без давления), Ждут тебя, Пауза и музыка,
//         Восстановление, Тема (Светлая / Средняя / Тёмная), Роль дня (4 роли + время по ролям за сегодня), Агенты,
//         Задачи (Система / Компания / Разработка);
//   tasks (Г) канбан Входящие / В работе / Ждёт других / Готово: быстрое добавление (Q), приоритет флажком, дата, проект,
//         значок роли, фильтр по ролям и группам;
//   dev   (В) режим разработки (роль FDE): полоса 3–5 задач со статусами, одна активная крупно, «где ты остановился»,
//         переключение ⌘1–⌘5 (или 1–5);
//   more  «Ещё»: старые экраны (Календарь, Доска, Накопитель, Безопасность), утро, выход — ничего не потеряно;
//   fokus карточка агента «Фокусник» (app/fokusnik-view.js): Сейчас · Логика · Журнал · Разговор. Он же решает, что показать в
//         «Сейчас — одна задача»: задачу, паузу (перегруз) или «делает Claude — пауза с музыкой» (app/fokusnik.js fokusNow).
// Экран фокуса (Б) — app/kanban.js (#kfocus), роль / причины / следующая задача / время — отсюда через roleInfo, pickNext, track.
// Макет-эталон: (закрытая папка)/redesign-apple/v3/mockup.html. Логика — app/roles.js; вёрстка — app/home.css.

import {
  CALM, claudeDid, createTracker, DEV_STAT, devStrip, dueLabel, isRoleV3, itemsOf, loadRoles,
  projectsOf, quickTask, reasonsOf, refOf, ROLE_V3, ROLES_V3, tasksBoard, whereStopped, whyLine,
} from "./roles.js";
import { plainTitle, titleHtml } from "./task-title.js";
import { historyOf, linksOf, mmss, pomoNow } from "./kanban.js";
import { aboutHtml, aboutOf, docRefs, docsMeta, openDoc, voiceLines } from "./task-about.js";
import { taskContext } from "./voice-logic.js";
import { createFokus } from "./fokusnik-view.js";
import { cleanTitle, scoreTask, whyOf } from "./fokusnik.js";
import { playMorningMusic } from "./music.js";
import { DAY_ROLE, dayLine, fkHtml, pmHtml, ROLE_CLS, SCREENS, screenBlocks } from "./home3.js";
import { fokusPick } from "./nakopitel.js";
import { dayOf as fkDay } from "./fokusnik.js";
import { hhmm, workTaskAction } from "./work-tasks.js";

const TZ = "Europe/Warsaw";
export const V3_TABS = new Set(["home", "tasks", "dev", "more", "fokus"]);
const DEVPOMO_KEY = "ceoroom.devpomo";
const PRIO = [["p1", "Приоритет 1"], ["p2", "Приоритет 2"], ["p3", "Приоритет 3"], ["p4", "Без приоритета"]];

/** «Суббота, 31 октября» по Варшаве. */
export function dateTitle(now = Date.now()) {
  const s = new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(now));
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/** Длинный заголовок для модуля: не больше max знаков, по границе слова (полный — в title). */
export function shortTitle(s, max = 120) {
  const t = String(s || "").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max), sp = cut.lastIndexOf(" ");
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:—-]+$/, "") + "…";
}

/**
 * h: { api, I, esc, toast, errText, work: () => S.work, personal: () => личные задачи, kanban, today: () => "YYYY-MM-DD",
 *      tab: () => S.tab, waitCount: () => число | null, agents: () => [{ key, name, waiting }] | null, recovery: () => % | null,
 *      onWork(task), onPersonal(task), refresh(), repaint(), theme: () => id, setTheme(id), store?,
 *      главная (app/home3.js): isDesk(), screen() / setScreen(id), calendar({ variant, phone }) → html, pm() → pmModel, nkEmbed() → html,
 *      dayInfo() → { meetings, freeMin } | null }
 */
export function createHome(h) {
  const { I, esc } = h;
  const store = h.store ?? (() => { try { return globalThis.localStorage; } catch { return null; } })();
  const lget = (k, d = "") => { try { return store?.getItem("ceoroom." + k) ?? d; } catch { return d; } };
  const lset = (k, v) => { try { store?.setItem("ceoroom." + k, v); } catch { /* приватный режим */ } };
  const V = {
    roles: null, rolesAt: 0, skip: 0, qopen: null, area: lget("v3area"), rf: lget("v3role"), dev: lget("v3dev") || null, ev: {}, evAt: {},
    q: { title: "", due: "", prio: "p4", role: "", project: "" }, pick: null, busy: false, devPomo: loadDevPomo(), devDraft: "", docs: {},
  };
  let rolesTimer = null;
  const tracker = createTracker({ api: h.api, onFlush: () => { clearTimeout(rolesTimer); rolesTimer = setTimeout(() => load(true), 1500); } });

  function loadDevPomo() {
    try { const o = JSON.parse(store?.getItem(DEVPOMO_KEY) || "null"); if (o && (o.phase === "work" || o.phase === "rest") && Number(o.at)) return o; } catch { /* */ }
    return { phase: "work", at: Date.now() };
  }
  const saveDevPomo = () => { try { store?.setItem(DEVPOMO_KEY, JSON.stringify(V.devPomo)); } catch { /* */ } };

  async function load(fresh = false) {
    if (!fresh && V.roles && Date.now() - V.rolesAt < 60_000) return;
    V.rolesAt = Date.now();
    V.roles = await loadRoles(h.api);
    fokus.load(fresh);
    if (V3_TABS.has(h.tab()) || h.tab() === "board" || h.tab() === "inbox") h.repaint(); // метки ролей есть и на Доске, и в Накопителе
    h.kanban.refresh();
  }
  const dayRole = () => (V.roles?.connected ? V.roles.day_role : null);
  const items = () => itemsOf(h.work()?.all || [], h.personal() || [], h.kanban.focusData(), V.roles);
  const itemOf = (ref) => items().find((x) => x.ref === ref) || null;
  // «Фокусник» — отдельный агент: карточка (вкладка fokus) и решение «что сейчас» для модуля «Сейчас — одна задача»
  const fokus = createFokus({
    api: h.api, I, esc, toast: h.toast, errText: h.errText, items, dayRole, today: h.today, recovery: h.recovery, store: h.store,
    prefs: () => h.kanban.prefs(), setPrefs: (p) => h.kanban.setPrefs?.(p), openFocus: (id) => h.kanban.openFocus(id),
    music: () => playMorningMusic({ I, onChange: () => { if (V3_TABS.has(h.tab())) h.repaint(); } }),
    go: (tab) => h.go(tab), repaint: () => { if (V3_TABS.has(h.tab())) h.repaint(); }, tab: h.tab, agentsReload: () => h.agentsReload?.(),
  });

  // ── для экрана фокуса (kanban.js) ──
  function roleInfo(t) {
    const x = itemOf(refOf(t));
    if (!x) return null;
    const r = ROLE_V3[x.role], reasons = reasonsOf(x, dayRole(), h.today());
    return { role: x.role, name: r.name, short: r.short, icon: r.icon, src: x.roleSrc, why: x.roleWhy, reasons, calm: CALM + ".", line: whyOf(scoreTask(x, { dayRole: dayRole(), today: h.today() }).parts) };
  }
  function pickNext(exceptWorkId) { return fokus.next("w" + exceptWorkId)?.t || null; } // тот же выбор по весу, что и «Сейчас»
  function track(t, source = "focus") { const x = itemOf(refOf(t)); if (x) tracker.start(x.ref, x.role, source); }
  const untrack = () => tracker.stop();

  // ── общие куски ──
  const roleDot = (x, attrs = "") => `<button class="rdot ro-${x.role}${x.roleSrc === "rule" ? " sug" : ""}" data-v3role="${esc(x.ref)}" ${attrs}
    aria-label="Роль: ${esc(ROLE_V3[x.role].name)}${x.roleSrc === "rule" ? " (предложил Фокусник)" : ""}. Поменять" title="${esc(ROLE_V3[x.role].name)}" data-shape>${I(ROLE_V3[x.role].icon)}</button>`;
  const back = `<button class="vpill" data-go="home" aria-label="Пункт управления">${I("left")}<span class="pt">Пункт управления</span></button>`;

  // ════════ (А) Пункт управления: три экрана (Календарь · Фокус · Компания) — app/home3.js, рисунки glavnaya-v3 ════════
  // Прежние модули главной (Ждут тебя, Пауза, Восстановление, Тема, Агенты, плитки Задачи) — по отзыву 01.11 ушли:
  // «Ждут тебя» — плитка Power Manager и колонка «Решить» Накопителя, Тема — меню слева, Агенты и Разработка — меню слева,
  // Восстановление — колонка Накопителя, Роль дня — фишка в шапке. Ничего не потеряно.
  const doneToday = () => items().filter((x) => x.col === "done" && fkDay(x.t.done_at || x.t.updated_at) === h.today()).length;
  function homeView() {
    const fk = fokus.now(V.skip), pre = h.kanban.prefs(), dr = dayRole();
    V.lastCard = fk;
    const phone = !h.isDesk(), screen = h.screen();
    const pick = fokusPick(items(), { dayRole: dr, today: h.today(), now: Date.now() }, V.skip);
    const di = h.dayInfo?.() || null;
    const fkd = (dense) => fkHtml({ card: fk.card, load: fk.load, pick, line: di ? dayLine(di.meetings, di.freeMin) : "", done: doneToday(), work: pre.work,
      loading: !h.work(), connected: h.work() ? h.work().connected !== false : null, dense }, { I, esc, plain: plainTitle });
    const pmd = (wide) => pmHtml(h.pm(), { I, esc, wide, rows: wide ? 6 : 3 });
    const cal = (variant) => h.calendar({ variant, phone });
    const nk = () => `<div class="h3-nk">${h.nkEmbed()}</div>`;
    const B = {
      cal: () => cal("full"), fk: () => fkd(true), pm: () => pmd(false), nk,
      duo: () => `<div class="h3-duo">${fkd(false)}${pmd(false)}</div>`,
      tri: () => `<div class="h3-tri">${cal("mini")}${fkd(true)}${pmd(false)}</div>`,
      pmw: () => pmd(true),
      fkday: () => `<div class="h3-duo h3-fkday">${fkd(false)}${cal("mini")}</div>`,
    };
    const seg = (cls) => `<div class="h3-seg ${cls}" role="tablist" aria-label="Экран">${SCREENS.map(([id, name]) =>
      `<button role="tab" aria-selected="${screen === id}" class="${screen === id ? "on" : ""}" data-h3screen="${id}">${name}</button>`).join("")}</div>`;
    const ro = dr ? ROLE_V3[dr] : null;
    const chip = `<div class="h3-drw"><button class="h3-chip${dr ? "" : " off"}" data-h3="rolemenu" aria-haspopup="menu" aria-expanded="${!!V.rmenu}" title="Роль дня: Фокусник подбирает задачи под неё">
        ${ro ? `<span class="h3-ri sm ${ROLE_CLS[dr]}">${I(ro.icon)}</span>` : I("user")}<span>${esc(dr ? DAY_ROLE[dr] : "Роль дня")}</span></button>
      ${V.rmenu ? `<div class="h3-menu" role="menu" aria-label="Роль дня">${ROLES_V3.map((r) => `<button role="menuitemradio" aria-checked="${dr === r.id}" data-v3day="${r.id}">
        <span class="h3-ri sm ${ROLE_CLS[r.id]}">${I(r.icon)}</span><span>${esc(DAY_ROLE[r.id])}</span>${dr === r.id ? I("check") : ""}</button>`).join("")}</div>` : ""}</div>`;
    return `<div class="h3 vhome${phone ? " phone" : ""}"><div class="h3-wrap">
      <header class="h3-top"><h1>${esc(dateTitle())}</h1>${phone ? "" : chip + seg("dt") + `<span class="h3-sp"></span>`}
        ${phone ? `<button class="h3-ib big" data-v3="voice" aria-label="Говорить со Светланой">${I("voice")}</button>` : ""}</header>
      ${phone ? seg("ph") : ""}
      <div class="h3-page h3-${screen}">${screenBlocks(screen, phone).map((k) => B[k]()).join("")}</div></div></div>`;
  }

  // ════════ (Г) Задачи — канбан ════════
  function card(x) {
    const t = x.t, today = h.today(), late = t.due && t.due < today && x.col !== "done";
    // префикс «[Проект]» личной задачи — значком в заголовке (task-title.js), не текстом; метка — просто «Личное»
    const proj = x.kind === "work" ? t.project : "Личное";
    const tag = x.col === "review" ? `<span class="m2 c-or">${I("eye")}<span>ждёт проверки</span></span>`
      : x.busy ? `<span class="m2 c-acc">${I("loader")}<span>Claude делает${x.f?.progress != null ? " · " + x.f.progress + "%" : ""}</span></span>` : "";
    const due = t.due ? `<span class="m2${late ? " late" : ""}">${I("cal")}<span>${t.due === today ? "Сегодня" : esc(dueLabel(t.due))}</span></span>` : "";
    // метка роли: «FDE», «Менеджер»; роль предложил Фокусник (Владимир ещё не ставил) — «· предложено», нажатие — выбрать свою
    const rl = `<button class="m2 rl ro-${x.role}${x.roleSrc === "rule" ? " sug" : ""}" data-v3role="${esc(x.ref)}" aria-label="Роль: ${esc(ROLE_V3[x.role].name)}${x.roleSrc === "rule" ? ", предложено" : ""}. Поменять">${I(ROLE_V3[x.role].icon)}<span>${esc(ROLE_V3[x.role].short)}</span>${x.roleSrc === "rule" ? `<span class="sg">· предложено</span>` : ""}</button>`;
    const meta = `${tag}${due}${rl}${proj ? `<span class="pj"><i></i><span>${esc(proj)}</span></span>` : ""}`;
    return `<div class="kc ${t.priority || "p4"}${x.col === "done" ? " done" : ""}" data-box>
      <div class="r1"><button class="ck" data-v3done="${esc(x.ref)}" aria-label="${x.col === "done" ? "Вернуть" : "Готово"}: ${esc(plainTitle(t.title))}" data-shape>${x.col === "done" ? I("check") : ""}</button>
        <button class="kt" data-v3open="${esc(x.ref)}">${titleHtml(t.title, { I, esc })}</button>${x.col === "done" ? roleDot(x) : ""}</div>
      ${x.col === "done" ? "" : `<div class="r2">${meta}<span class="fl" aria-label="${esc(PRIO.find((p) => p[0] === t.priority)?.[1] || "")}">${I("flag")}</span></div>`}</div>`;
  }
  function tasksView() {
    const all = items(), f = { area: V.area, role: V.rf }, b = tasksBoard(all, f), projects = projectsOf(all);
    const seg = (k, v, label, n, icon = "") => `<button class="${v === (k === "a" ? V.area : V.rf) ? "on" : ""}${icon ? " ro-" + v : ""}" data-v3${k === "a" ? "area" : "rf"}="${v}" aria-pressed="${v === (k === "a" ? V.area : V.rf)}">${icon ? I(icon) : ""}<span class="${icon ? "rl" : ""}">${esc(label)}</span>${n != null ? `<em>${n}</em>` : ""}</button>`;
    // свой выпадающий список вместо нативного <select>: системное меню Chrome на Mac рисует пункты шрифтом Times
    const sel = (name, opts, cur, icon, label) => {
      const on = opts.find(([v]) => v === cur) || opts[0];
      return `<div class="opt2${cur && cur !== "p4" ? " set" : ""}" data-v3qbox="${name}"><button type="button" class="qsel" data-v3qopen="${name}" aria-haspopup="listbox" aria-expanded="false" aria-label="${label}">${I(icon)}<span class="ql">${esc(on[1])}</span>${I("down", "qch")}</button>
        <div class="qmenu" role="listbox" aria-label="${label}" hidden>${opts.map(([v, l]) => `<button type="button" role="option" aria-selected="${v === on[0]}" data-v3qset="${name}" data-v="${esc(v)}">${esc(l)}${v === on[0] ? I("check") : ""}</button>`).join("")}</div></div>`;
    };
    const empty = { inbox: "Пусто.", work: "Ничего не в работе.", others: "Никого не ждём.", done: "За сутки ничего не закрыто." };
    return `<div class="v3 vtasks"><div class="vco">
      <div class="vco-top">${back}
        <div class="vseg" role="tablist" aria-label="Группа">${seg("a", "system", "Система", b.areas.system)}${seg("a", "company", "Компания", b.areas.company)}${seg("a", "", "Все", b.areas[""])}</div>
        <span class="vsp"></span>
        <div class="rseg" role="tablist" aria-label="Роль">${seg("r", "", "Все", null)}${ROLES_V3.map((r) => seg("r", r.id, r.short, null, r.icon)).join("")}</div></div>
      <form class="qadd" id="v3-add" autocomplete="off"><span class="plus">${I("plus")}</span>
        <input id="v3-q" class="ph-t" maxlength="300" placeholder="Добавить задачу" aria-label="Новая задача" value="${esc(V.q.title)}">
        ${sel("due", [["", "Дата"], ["today", "Сегодня"], ["tomorrow", "Завтра"]], V.q.due, "cal", "Дата")}
        ${sel("prio", PRIO, V.q.prio, "flag", "Приоритет")}
        ${sel("role", [["", "Роль"], ...ROLES_V3.map((r) => [r.id, r.short])], V.q.role, "user", "Роль")}
        ${sel("project", [["", "Проект"], ...projects.map((p) => [p, p])], V.q.project, "hash", "Проект")}
        <span class="kbd" aria-hidden="true">Q</span><button class="btn3 pri add-go" ${V.busy ? "disabled" : ""}>Добавить</button></form>
      ${h.work()?.connected === false ? `<p class="vnote">Накопитель сейчас не ответил — показаны только личные задачи.</p>`
        : h.work()?.stale ? `<p class="vnote">Накопитель: данные на ${esc(hhmm(h.work().at))} — рабочая система сейчас не ответила, обновлю сам.</p>` : ""}
      <div class="vkb">${b.cols.map((c) => `<div class="col"><div class="chd"><span class="vnm">${c.title}</span><span class="count">${c.n}</span></div>
        <div class="cards">${c.items.length ? c.items.slice(0, 60).map(card).join("") : `<p class="vnote">${empty[c.id]}</p>`}</div></div>`).join("")}</div>
    </div></div>`;
  }

  // ════════ (В) Режим разработки ════════
  function devPomo() {
    const p = pomoNow(V.devPomo, h.kanban.prefs());
    return p;
  }
  function devView() {
    const strip = devStrip(items()), pre = h.kanban.prefs();
    const sel = strip.find((x) => x.ref === V.dev) || strip.find((x) => x.stat === "review") || strip[0] || null;
    const p = devPomo();
    const top = `<div class="dv-top"><h1>Режим разработки</h1><span class="rchip ro-fde">${I("code")}<span>${esc(ROLE_V3.fde.name)}</span></span><span class="vsp"></span>
      <button class="tpill" data-v3="devpomo" aria-label="${p.phase === "rest" ? "Пауза — вернуться к работе" : "Работа — сделать паузу"}">${I("timer")}<span class="tt" id="v3-devclock">${mmss(p.left)}</span><span class="t2">${p.phase === "rest" ? "пауза" : `${pre.work} / ${pre.rest}`}</span></button>
      ${back}</div>`;
    if (!sel) {
      return `<div class="v3 vdev"><div class="dv">${top}<section class="big" data-box><h2>Задач роли FDE нет</h2>
        <p class="vp">Поставь роль Forward Deployed Engineer задачам, которые строят систему, — они появятся здесь (до 5 сразу).</p>
        <div class="tests"><button class="btn3 sec" data-v3area="system">${I("cpu")}<span>Задачи «Система»</span></button></div></section></div></div>`;
    }
    const ev = V.ev[sel.t.work_id], st = DEV_STAT[sel.stat], links = linksOf(sel.t, sel.f), ws = whereStopped(ev, sel.stat), did = claudeDid(ev);
    const ago = sel.stat === "review" && sel.f?.stage_at ? `Claude закончил ${agoLabel(sel.f.stage_at)}` : sel.stat === "busy" && sel.f?.progress != null ? `готово на ${sel.f.progress}%` : "";
    const idx = strip.indexOf(sel), nextI = strip.findIndex((x, i) => i !== idx && x.stat !== "done");
    return `<div class="v3 vdev"><div class="dv">${top}
      <div class="strip">${strip.map((x, i) => `<button class="sc${x === sel ? " act" : ""}${x.stat === "done" ? " done" : ""}" data-v3dev="${esc(x.ref)}" data-box aria-pressed="${x === sel}">
          <span class="st c-${DEV_STAT[x.stat].tone || "t2"}">${I(DEV_STAT[x.stat].icon)}<span>${DEV_STAT[x.stat].text}</span><span class="k">⌘${i + 1}</span></span>
          <span class="tl">${titleHtml(x.t.title, { I, esc, max: 70 })}</span>${x.stat === "busy" && x.f?.progress != null ? `<span class="pg" style="width:${x.f.progress}%"></span>` : ""}</button>`).join("")}
        ${strip.length < 5 ? `<button class="sc add" data-v3rf="fde" data-v3go="tasks" data-box><span class="st">${I("plus")}<span>Добавить</span></span><span class="nn">${strip.length} из 5 мест</span></button>` : ""}</div>
      <div class="dv-main">
        <section class="big" data-box>
          <div class="hd"><span class="stp c-${st.tone || "t2"}">${I(st.icon)}<span>${sel.stat === "review" ? "Ждёт твоей проверки" : st.text}</span></span>${ago ? `<span class="ago">${esc(ago)}</span>` : ""}</div>
          <h2 data-dr="focus-title" title="${esc(plainTitle(sel.t.title))}">${titleHtml(sel.t.title, { I, esc })}</h2>
          ${aboutHtml(sel.t, { I, esc, docs: devDocs(sel.t), didExtra: did.length ? `<ul class="did">${did.map((e) => `<li>${I("check")}<span>${esc(e.body)}</span></li>`).join("")}</ul>` : "",
            didEmpty: !ev ? "Загружаю историю" : "Claude по этой задаче ещё ничего не писал." })}
          <div class="sec2"><div class="ch">${I("monitor")}<span>Протестировать</span></div>
            ${links.length ? `<div class="tests">${links.map((l) => `<a class="btn3 sec" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${I(l.kind === "pr" ? "gitpr" : "link")}<span>${esc(l.kind === "test" ? (l.label || "Тестовая версия") : l.label)}</span></a>`).join("")}</div>`
              : `<p class="vp t2">Ссылок пока нет.</p>`}</div>
          <form class="foot" id="v3-devform"><div class="ask">${I("msg")}<textarea id="v3-devmsg" rows="1" maxlength="4000" placeholder="Написать Claude" aria-label="Сообщение Claude" data-grow>${esc(V.devDraft)}</textarea></div>
            <button class="btn3 sec" type="submit" ${V.busy ? "disabled" : ""}>${I("send")}<span>Отправить</span></button>
            <button class="btn3 sec" type="button" data-v3="devvoice" aria-label="Говорить со Светланой про эту задачу">${I("voice")}<span>Говорить</span></button>
            ${sel.stat === "review" ? `<button class="btn3 ok" type="button" data-v3="devaccept">${I("check")}<span>Принять</span></button><button class="btn3 sec" type="button" data-v3="devrework">${I("edit")}<span>Правки</span></button>`
              : sel.stat === "done" ? "" : `<button class="btn3 ter" type="button" data-v3take="${sel.t.work_id}">${I("target")}<span>Фокус</span></button>`}</form>
        </section>
        <div class="side2">
          <section class="card ctx" data-box><div class="ch">${I("history")}<span>Где ты остановился</span></div>
            <div class="blk"><div class="lb">Твой комментарий</div><div class="vtx">${ws.mine ? esc(ws.mine.body) : "—"}</div></div>
            <div class="blk"><div class="lb">Ответ Claude</div><div class="vtx">${ws.claude ? esc(ws.claude.body) : "—"}</div></div>
            <div class="blk"><div class="lb">Дальше</div><div class="vtx">${esc(ws.next)}${nextI >= 0 ? ` — потом ⌘${nextI + 1}` : ""}.</div></div></section>
          <section class="card" data-box><div class="ch">${I("shuffle")}<span>Как переключаться</span></div>
            <ol class="algo"><li><b>1</b><span>Claude делает — ты не ждёшь</span></li><li><b>2</b><span>Проверяешь то, что готово</span></li><li><b>3</b><span>Даёшь комментарий следующей</span></li></ol>
            <p class="vp t2">Клавиши ⌘1–⌘5 (или 1–5) — к задаче полосы.</p></section>
        </div></div></div></div>`;
  }
  /** Документы задачи в базе (RAG) для «О задаче»: null — ещё проверяю (запрос один раз на задачу). */
  function devDocs(t) {
    const id = t.work_id;
    if (V.docs[id] !== undefined) return V.docs[id];
    const paths = docRefs(t.detail, ...aboutOf(t).notes.map((n) => n.text));
    if (!paths.length) return (V.docs[id] = {});
    V.docs[id] = null;
    docsMeta(h.api, paths).then((m) => { V.docs[id] = m; if (h.tab() === "dev") h.repaint(); });
    return null;
  }
  const agoLabel = (iso) => {
    const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
    return m < 60 ? `${m} мин назад` : m < 2880 ? `${Math.floor(m / 60)} ч назад` : `${Math.floor(m / 1440)} дн назад`;
  };
  async function loadEvents(id, fresh = false) {
    if (!fresh && V.ev[id] && Date.now() - (V.evAt[id] || 0) < 30_000) return;
    V.evAt[id] = Date.now();
    try { const j = await h.api("owner-app-data", { action: "focus_task", id }); V.ev[id] = j.events || []; }
    catch { V.ev[id] = V.ev[id] || []; }
    if (h.tab() === "dev") h.repaint();
  }

  // ════════ Ещё ════════
  function moreView() {
    const row = (attr, icon, title, sub) => `<button class="vrow" ${attr} data-box><span class="dot b-gray">${I(icon)}</span><span class="vtx"><span class="vnm">${title}</span><span class="vsub">${sub}</span></span>${I("right", "chev")}</button>`;
    return `<div class="v3 vmore"><div class="vwrap2"><div class="vbar">${back}</div><h1 class="vh1">Ещё</h1>
      <div class="vlist">
        ${row('data-go="cal"', "cal", "Календарь", "неделя, окна фокуса, роли по часам")}
        ${row('data-go="board"', "kanban", "Доска", "прежняя доска: Новое / В работе / Ждёт меня / Готово")}
        ${row('data-go="inbox"', "inbox", "Накопитель", "мои и сотрудники, закупки, восстановление")}
        ${row('data-go="sec"', "shield", "Безопасность", "пароли и ключи: что сменить")}
        ${row('data-act="music"', "sun", "Утро", "как правильно, музыка, как спал")}
        ${row('data-act="logout"', "logout", "Выйти", "только на этом устройстве")}
      </div></div></div>`;
  }

  // ════════ выбор роли ════════
  function openPicker(ref) {
    const x = itemOf(ref); if (!x) return;
    V.pick = ref;
    let el = document.getElementById("v3pick");
    if (!el) { el = document.createElement("div"); el.id = "v3pick"; document.body.appendChild(el); }
    el.className = "v3 vpick"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Роль задачи");
    const own = x.roleSrc !== "rule";
    el.innerHTML = `<div class="vpick-in" data-box><h2>Роль задачи</h2><p class="vp t2">${titleHtml(x.t.title, { I, esc, max: 140 })}</p>
      ${own ? "" : `<p class="vp">Фокусник предложил: ${esc(ROLE_V3[x.role].name)} — ${esc(x.roleWhy)}.</p>`}
      <div class="vpr-l">${ROLES_V3.map((r) => `<button class="vpr ro-${r.id}${x.role === r.id && own ? " on" : ""}" data-v3setrole="${r.id}"><span class="rdot">${I(r.icon)}</span>
        <span class="vtx"><span class="vnm">${esc(r.name)}</span><span class="vsub">${esc(r.about)}</span></span></button>`).join("")}</div>
      <div class="vpick-a">${own ? `<button class="btn3 sec" data-v3setrole="">${I("target")}<span>Как предлагает Фокусник</span></button>` : ""}<button class="btn3 ter" data-v3="pickclose">${I("x")}<span>Отмена</span></button></div></div>`;
  }
  function closePicker() { V.pick = null; document.getElementById("v3pick")?.remove(); }
  async function setRole(ref, role) {
    closePicker();
    // роль предлагал Фокусник → вместе с выбором отправляем, что он предлагал (022: данные для обучения подсказки)
    const x = itemOf(ref), sug = role && x?.roleSrc === "rule" ? { suggested: x.role, why: x.roleWhy || null, title: String(x.t.title || "").slice(0, 300) } : {};
    try {
      await h.api("owner-app-data", { action: "task_role", ref, role: role || null, ...sug });
      if (V.roles?.connected) { if (role) V.roles.tasks[ref] = { role, by: "owner" }; else delete V.roles.tasks[ref]; }
      h.toast(role ? "Роль: " + ROLE_V3[role].name : "Роль снова предлагает Фокусник");
    } catch (e) { h.toast(e.message === "not_deployed" ? "Роли сохранятся после выкладки 017" : h.errText(e)); }
    h.repaint(); h.kanban.refresh();
  }
  async function setDayRole(role) {
    const cur = dayRole(), next = cur === role ? null : role;
    try {
      await h.api("owner-app-data", { action: "role_day", role: next });
      if (V.roles?.connected) V.roles.day_role = next;
      h.toast(next ? "Роль дня: " + ROLE_V3[next].name : "Роль дня снята");
    } catch (e) { h.toast(e.message === "not_deployed" ? "Роль дня сохранится после выкладки 017" : h.errText(e)); }
    V.skip = 0; h.repaint();
  }

  // ── действия ──
  async function toggleDone(ref) {
    const x = itemOf(ref); if (!x || V.busy) return;
    V.busy = true;
    try {
      if (x.kind === "work") {
        const t = await workTaskAction(h.api, x.t, x.col === "done" ? "reopen" : "done");
        h.onWork(t);
      } else {
        const j = await h.api("owner-app-data", { action: "task_update", id: x.t.id, done: x.col !== "done" });
        h.onPersonal(j.task);
      }
      h.toast((x.col === "done" ? "Вернул: " : "Готово: ") + x.t.title);
    } catch (e) { h.toast(h.errText(e)); }
    V.busy = false; h.repaint();
  }
  function syncQ() { V.q.title = document.getElementById("v3-q")?.value ?? V.q.title; }
  // ── выпадающие списки формы «Добавить задачу» (Дата / Приоритет / Роль / Проект) ──
  function closeQ(focusBtn = false) {
    if (!V.qopen) return;
    const box = document.querySelector(`[data-v3qbox="${V.qopen}"]`);
    V.qopen = null;
    if (!box) return;
    box.querySelector(".qmenu").hidden = true;
    const b = box.querySelector(".qsel"); b.setAttribute("aria-expanded", "false"); if (focusBtn) b.focus();
  }
  function openQ(name) {
    const was = V.qopen; closeQ();
    if (was === name) return;
    const box = document.querySelector(`[data-v3qbox="${name}"]`); if (!box) return;
    V.qopen = name;
    box.querySelector(".qmenu").hidden = false;
    box.querySelector(".qsel").setAttribute("aria-expanded", "true");
    (box.querySelector('[aria-selected="true"]') || box.querySelector("[data-v3qset]"))?.focus();
  }
  function setQ(name, v) {
    V.q[name] = name === "prio" ? v || "p4" : v;
    syncQ(); V.qopen = null; h.repaint();
    document.querySelector(`[data-v3qopen="${name}"]`)?.focus();
  }
  async function quickAdd() {
    syncQ();
    const q = quickTask(V.q, h.today());
    if (!q) { document.getElementById("v3-q")?.focus(); return; }
    V.busy = true; h.repaint();
    try {
      const j = await h.api("owner-app-data", q.body);
      h.onPersonal(j.task);
      if (q.role) await h.api("owner-app-data", { action: "task_role", ref: "p" + j.task.id, role: q.role }).then(() => { if (V.roles?.connected) V.roles.tasks["p" + j.task.id] = { role: q.role, by: "owner" }; }).catch(() => {});
      V.q = { title: "", due: "", prio: "p4", role: "", project: V.q.project };
      h.toast("Добавил: " + j.task.title);
    } catch (e) { h.toast(h.errText(e)); }
    V.busy = false; h.repaint();
    document.getElementById("v3-q")?.focus();
  }
  async function devAct(op) {
    const strip = devStrip(items()), sel = strip.find((x) => x.ref === V.dev) || strip.find((x) => x.stat === "review") || strip[0];
    if (!sel || V.busy) return;
    const inp = document.getElementById("v3-devmsg"), body = inp?.value.trim() || "";
    if (op === "comment" && !body) { inp?.focus(); return; }
    if (op === "rework" && !body) { h.toast("Напиши в поле, что поправить"); inp?.focus(); return; }
    V.busy = true;
    try {
      if (op === "comment") {
        const j = await h.api("owner-app-data", { action: "focus_comment", id: sel.t.work_id, body });
        if (j.event) V.ev[sel.t.work_id] = [...(V.ev[sel.t.work_id] || []), j.event];
        if (j.task) h.onWork(j.task);
        h.toast("Отправлено Claude");
      } else {
        const j = await h.api("owner-app-data", { action: "focus_act", id: sel.t.work_id, op, ...(body ? { note: body } : {}) });
        if (j.task) h.onWork(j.task);
        if (j.events) V.ev[sel.t.work_id] = j.events;
        h.toast(op === "checked" ? "Принял: " + sel.t.title : "Правки ушли Claude");
        h.refresh();
      }
      if (inp) inp.value = "";
      V.devDraft = "";
    } catch (e) { h.toast(h.errText(e)); }
    V.busy = false; h.repaint();
  }
  function selectDev(ref) { V.dev = ref; lset("v3dev", ref); const x = itemOf(ref); if (x?.kind === "work") loadEvents(x.t.work_id); h.repaint(); }

  function onClick(e) {
    const doc = e.target.closest?.("[data-kfdoc]");
    if (doc && doc.closest(".vdev")) { openDoc(h, doc.dataset.kfdoc); return true; }
    const qo = e.target.closest?.("[data-v3qopen]"), qs = e.target.closest?.("[data-v3qset]");
    if (qo) { openQ(qo.dataset.v3qopen); return true; }
    if (qs) { setQ(qs.dataset.v3qset, qs.dataset.v); return true; }
    if (V.qopen) closeQ(); // клик мимо списка закрывает его и идёт дальше
    const pk = document.getElementById("v3pick");
    if (h.tab() === "fokus" && fokus.onClick(e)) return true;
    const fb = e.target.closest?.("[data-fk]");
    if (fb && fb.closest(".vhome")) { const r = fokus.act(fb.dataset.fk, fb, V.skip); if (r === "skip") { V.skip++; h.repaint(); } return !!r; }
    if (pk && e.target.closest?.("#v3pick")) {
      const b = e.target.closest("[data-v3setrole],[data-v3]");
      if (b?.dataset.v3setrole !== undefined) setRole(V.pick, b.dataset.v3setrole || null);
      else if (b?.dataset.v3 === "pickclose" || !e.target.closest(".vpick-in")) closePicker();
      return true;
    }
    const hb = e.target.closest?.("[data-h3],[data-h3screen]");
    if (hb?.dataset.h3screen) { V.rmenu = false; h.setScreen(hb.dataset.h3screen); return true; }
    if (hb?.dataset.h3 === "rolemenu") { V.rmenu = !V.rmenu; h.repaint(); return true; }
    if (V.rmenu && !e.target.closest?.(".h3-menu")) { V.rmenu = false; h.repaint(); if (!e.target.closest?.("button")) return true; }
    const b = e.target.closest?.("[data-v3],[data-v3role],[data-v3done],[data-v3open],[data-v3area],[data-v3rf],[data-v3day],[data-v3theme],[data-v3dev],[data-v3take]");
    if (!b) return false;
    const d = b.dataset;
    if (d.v3role) openPicker(d.v3role);
    else if (d.v3done) toggleDone(d.v3done);
    else if (d.v3open) {
      const x = itemOf(d.v3open);
      if (x) h.openCard((x.kind === "work" ? "w:" : "p:") + x.t.id); // 01.11: сразу окно задачи 9a; фокус — кнопкой «В фокус» в нём
    } else if (d.v3take) { const x = items().find((i) => i.kind === "work" && i.t.work_id === +d.v3take); if (x && h.tab() === "home") fokus.take(x); h.kanban.openFocus(+d.v3take); }
    else if (d.v3area !== undefined) { V.area = d.v3area; lset("v3area", V.area); if (d.v3area !== "" || h.tab() !== "tasks") h.go("tasks"); else h.repaint(); }
    else if (d.v3rf !== undefined) { V.rf = d.v3rf; lset("v3role", V.rf); if (d.v3go) { V.area = ""; lset("v3area", ""); h.go(d.v3go); } else h.repaint(); }
    else if (d.v3day) { V.rmenu = false; setDayRole(d.v3day); }
    else if (d.v3theme) { h.setTheme(d.v3theme); h.repaint(); }
    else if (d.v3dev) selectDev(d.v3dev);
    else switch (d.v3) {
      case "other": if (V.lastCard?.card.kind === "task") fokus.skip(V.lastCard.card.x); V.skip++; h.repaint(); break;
      case "music": playMorningMusic({ I, onChange: () => { if (h.tab() === "home") h.repaint(); } }); h.repaint(); break;
      case "ask": h.openAsk(); break;
      case "voice": h.openVoice(); break;
      case "devvoice": { // разговор со Светланой про активную задачу режима разработки
        const strip = devStrip(items()), sel = strip.find((x) => x.ref === V.dev) || strip.find((x) => x.stat === "review") || strip[0];
        if (sel) h.openVoice(taskContext(sel.t.title, voiceLines(sel.t), historyOf(sel.t, V.ev[sel.t.work_id] || []).filter((x) => x.kind !== "sys")));
        break;
      }
      case "devpomo": V.devPomo = { phase: devPomo().phase === "work" ? "rest" : "work", at: Date.now() }; saveDevPomo(); h.repaint(); break;
      case "devaccept": devAct("checked"); break;
      case "devrework": devAct("rework"); break;
      default: return false;
    }
    return true;
  }
  function onKey(e) {
    if (V.pick && e.key === "Escape") { closePicker(); return true; }
    if (V.rmenu && e.key === "Escape") { V.rmenu = false; h.repaint(); return true; }
    if (V.qopen) {
      if (e.key === "Escape") { closeQ(true); return true; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const bs = [...document.querySelectorAll(`[data-v3qset="${V.qopen}"]`)], i = bs.indexOf(document.activeElement);
        bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]?.focus(); e.preventDefault(); return true;
      }
    }
    const tab = h.tab(), typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "");
    if (tab === "tasks" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && /^[qй]$/i.test(e.key)) { e.preventDefault(); document.getElementById("v3-q")?.focus(); return true; }
    if (tab === "dev" && /^[1-5]$/.test(e.key) && (!typing || e.metaKey || e.ctrlKey || e.altKey)) {
      const s = devStrip(items())[+e.key - 1];
      if (s) { e.preventDefault(); selectDev(s.ref); return true; }
    }
    return false;
  }
  /** После перерисовки #main: формы экранов. */
  function bind() {
    if (h.tab() === "home" && V.lastCard) fokus.after(V.lastCard.card, V.lastCard.load);
    if (h.tab() === "fokus") fokus.bind();
    const f = document.getElementById("v3-add");
    if (f) {
      f.onsubmit = (e) => { e.preventDefault(); quickAdd(); };
      document.getElementById("v3-q").oninput = (e) => { V.q.title = e.target.value; };
    }
    const df = document.getElementById("v3-devform");
    if (df) df.onsubmit = (e) => { e.preventDefault(); devAct("comment"); };
    const dm = document.getElementById("v3-devmsg");
    if (dm) { // черновик живёт в V: перерисовка экрана (история, часы) не стирает написанное и продиктованное
      dm.oninput = () => { V.devDraft = dm.value; };
      dm.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); df?.requestSubmit(); } };
      if (V.devDraft) { dm.style.height = "auto"; dm.style.height = Math.min(dm.scrollHeight, Math.round(innerHeight * 0.4)) + "px"; }
    }
    if (h.tab() === "dev") {
      const strip = devStrip(items()), sel = strip.find((x) => x.ref === V.dev) || strip.find((x) => x.stat === "review") || strip[0];
      if (sel && !V.ev[sel.t.work_id]) loadEvents(sel.t.work_id);
    }
  }
  /** Раз в секунду (app.js): часы режима разработки, счётчик времени по ролям. */
  function tick() {
    tracker.tick();
    if (h.kanban.active()) return; // фокус сам ведёт счётчик (kanban.js syncTrack)
    const tab = h.tab();
    if (tab === "dev" && document.visibilityState !== "hidden") {
      let p = devPomo();
      if (p.phase === "work" && p.over) { V.devPomo = { phase: "rest", at: Date.now() }; saveDevPomo(); p = devPomo(); h.repaint(); }
      const c = document.getElementById("v3-devclock"); if (c) c.textContent = p.over ? "0:00" : mmss(p.left);
      const strip = devStrip(items()), sel = strip.find((x) => x.ref === V.dev) || strip.find((x) => x.stat === "review") || strip[0];
      if (sel && p.phase === "work" && sel.stat !== "done") tracker.start(sel.ref, "fde", "dev"); else tracker.stop();
    } else tracker.stop();
  }

  function view(tab) { return tab === "tasks" ? tasksView() : tab === "dev" ? devView() : tab === "more" ? moreView() : tab === "fokus" ? fokus.view() : homeView(); }
  return {
    view, bind, load, tick, onClick, onKey, roleInfo, pickNext, track, untrack, openPicker: (t) => openPicker(refOf(t)), isRole: isRoleV3,
    roles: () => V.roles, // метки ролей (017) — Накопителю (app/nakopitel.js)
    // панель Фокусника в Накопителе (app/nakopitel.js): те же задачи, роль дня и время по ролям, что у «Сейчас» здесь
    panel: () => ({ items: items(), dayRole: dayRole(), today: h.today(), minutes: V.roles?.connected ? V.roles.minutes : null,
      rolesOn: V.roles ? !!V.roles.connected : null, connected: h.work() ? h.work().connected !== false : null, loading: !h.work() }),
    /** «Взять» из панели Фокусника — как «Взять» на Пункте управления: след Фокусника + задача в фокусе. */
    take: (workId) => { const x = items().find((i) => i.kind === "work" && i.t.work_id === workId); if (x) fokus.take(x); h.kanban.openFocus(workId); },
    fokusSkip: (x) => fokus.skip(x),
    fokusLog: (kind, t) => fokus.fromFocus(kind, t),
  };
}
