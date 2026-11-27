// «Фокусник» — карточка агента (вкладка «fokus»: Сейчас · Логика · Журнал · Разговор) и решения для «Сейчас — одна задача»
// на «Пункте управления». Логика — app/fokusnik.js (без DOM), вёрстка — app/fokusnik.css (правила экрана PR #29:
// шкала 13/15/17/20/28/34/48, свои цвета, без эмодзи и нативных select, разметка data-dr для scripts/design-check.ts).
// Данные: owner-app-data action "fokus" (отрезки помидора, твои действия, журнал, настройки, паспорт-поручение),
//   "fokus_log" (журнал «предложил → решил»), "fokus_state" (строка для Светланы), "fokus_settings" (нормы перегруза);
//   разговор — поручение агента «focus» (owner_agent_jobs code 'fokusnik', action "agent_job": note / ask).
// SQL — supabase/private/020_fokusnik.sql. Без него: карточка и советы работают, журнал не пишется, «дней подряд» — «нет данных».

import {
  cleanTitle, FOKUS_DEFAULTS, rankTasks, fokusLoad, fokusNow, hm, hmin, PASSPORT, settingsOf, shouldLog, SNOOZE_MS, stateChanged, stepSetting,
  svetlanaState, traceOf, traceStats,
} from "./fokusnik.js";
import { CALM, ROLE_V3, reasonsOf, whyLine } from "./roles.js";
import { titleHtml } from "./task-title.js";

const TAKEN_KEY = "ceoroom.fokus.taken", SNOOZE_KEY = "ceoroom.fokus.snooze", SEG_KEY = "ceoroom.fokus.seg";
export const FOKUS_SEGS = [["now", "Сейчас"], ["logic", "Логика"], ["log", "Журнал"], ["talk", "Разговор"]];
const DECISION_ICON = { "взял": "play", "другую": "shuffle", "пауза": "music", "продолжил": "play", "взял другую": "shuffle" };

/**
 * h: { api, I, esc, toast, errText, items: () => модель задач (roles.js itemsOf), dayRole: () => роль дня | null, today: () => "YYYY-MM-DD",
 *      recovery: () => % | null, prefs: () => помидор {work, rest}, setPrefs(p), openFocus(workId), music(), go(tab), repaint(), tab(),
 *      agentsReload(), roleInfo?(t), store? }
 */
export function createFokus(h) {
  const { I, esc } = h;
  const store = h.store ?? (() => { try { return globalThis.localStorage; } catch { return null; } })();
  const jget = (k, d) => { try { return JSON.parse(store?.getItem(k) || "null") ?? d; } catch { return d; } };
  const jset = (k, v) => { try { if (v == null) store?.removeItem(k); else store?.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } };
  const F = {
    data: null, at: 0, loading: false, seg: (() => {
      // локальная проверка экрана (scripts/design-check.ts): ?dev=1&s=fokus&fk=logic|log|talk
      const q = ["localhost", "127.0.0.1"].includes(globalThis.location?.hostname) ? new URLSearchParams(globalThis.location.search).get("fk") : null;
      if (q) return q;
      try { return store?.getItem(SEG_KEY) || "now"; } catch { return "now"; }
    })(),
    taken: jget(TAKEN_KEY, null), snooze: jget(SNOOZE_KEY, {}), lastLog: null, lastState: null, settingsTimer: null, msg: "", ans: {}, busy: false, skip: 0,
  };

  async function load(fresh = false) {
    if (F.loading || (!fresh && F.data && Date.now() - F.at < 120_000)) return;
    F.loading = true; F.at = Date.now();
    try { F.data = (await h.api("owner-app-data", { action: "fokus" })).fokus || { connected: false }; }
    catch (e) { F.data = { connected: false, error: e.message, ...(F.data?.segs ? { segs: F.data.segs } : {}) }; }
    F.loading = false;
    h.repaint();
  }
  const settings = () => settingsOf(F.data?.settings);
  const load0 = () => fokusLoad({
    items: h.items(), segs: F.data?.segs, acts: F.data?.acts, log: F.data?.log, days: F.data?.days, today: h.today(), now: Date.now(),
    settings: F.data?.settings, dayRole: h.dayRole(), recovery: h.recovery(), connected: !!F.data?.connected,
  });
  /** Что сейчас: pause | wait | task | empty (одно). skip — «Другую» с главного экрана. */
  function now(skip = 0) {
    const ld = load0();
    return { load: ld, card: fokusNow({ items: h.items(), dayRole: h.dayRole(), today: h.today(), skip, load: ld, taken: F.taken, snooze: F.snooze, now: Date.now() }) };
  }

  // ── журнал и состояние для Светланы ──
  function log(kind, x, extra = {}) {
    const t = x?.t, row = { kind, ref: x?.ref || null, title: t ? cleanTitle(t.title).title.slice(0, 300) : null, role: x?.role || null, ...extra };
    const at = new Date().toISOString();
    if (F.data) F.data.log = [...(F.data.log || []), { ...row, at }].slice(-200);
    h.api("owner-app-data", { action: "fokus_log", ...row }).catch(() => { /* без 020 журнал не пишется — советы работают */ });
  }
  /** Показали карточку — записать предложение (не чаще, чем меняется, или раз в час). */
  function noted(card) {
    const cur = card.kind === "task" ? { kind: "offer", ref: card.x.ref } : card.kind === "pause" ? { kind: "pause_offer", ref: null } : card.kind === "wait" ? { kind: "wait", ref: card.x.ref } : null;
    if (!cur || document.visibilityState === "hidden") return;
    const t = Date.now();
    if (!shouldLog(F.lastLog, cur, t)) return;
    F.lastLog = { ...cur, at: t };
    const reason = card.kind === "task" ? `вес ${card.score} · ${card.why}`.slice(0, 300) : null; // для обучения: вес и причины
    log(cur.kind, card.x || null, reason ? { text: reason } : {});
  }
  function pushState(ld, card) {
    const st = svetlanaState(ld, Date.now(), card);
    if (!stateChanged(F.lastState, st, Date.now())) return;
    F.lastState = { level: st.level, now: st.data.now, at: Date.now() };
    h.api("owner-app-data", { action: "fokus_state", level: st.level, line: st.line, data: st.data }).catch(() => {});
  }
  /** Главный экран нарисован: отметить предложение и состояние. */
  function after(card, ld) { noted(card); pushState(ld, card); }

  /** Вес и причины задачи в момент нажатия «Взять» / «Другую» — в журнал (обучение будущей модели выбора). */
  const scoreText = (x) => { const r = rankTasks([x], { dayRole: h.dayRole(), today: h.today() })[0]; return r ? `вес ${r.score} · ${r.why}`.slice(0, 300) : null; };
  function take(x) {
    if (!x) return;
    F.taken = { ref: x.ref, at: Date.now() }; jset(TAKEN_KEY, F.taken);
    log("take", x, { text: scoreText(x) });
  }
  const skip = (x) => log("skip", x, { text: scoreText(x) });
  /** Следующая после «Готово» в фокусе — тот же выбор по весу. */
  const next = (exceptRef) => rankTasks(h.items(), { dayRole: h.dayRole(), today: h.today(), exceptRef })[0]?.x || null;
  /** Из фокуса (kanban.js): take / done / rest / back. */
  function fromFocus(kind, t) {
    const x = t ? h.items().find((i) => i.kind === "work" && i.t.work_id === t.work_id) || null : null;
    if (kind === "take" && x) { take(x); return; }
    if (kind === "done" && x && F.taken?.ref === x.ref) { F.taken = null; jset(TAKEN_KEY, null); }
    log(kind, x);
  }
  function snooze(k) { F.snooze = { ...F.snooze, [k]: Date.now() + SNOOZE_MS }; jset(SNOOZE_KEY, F.snooze); }

  // ════════ карточка «Сейчас» (и для главного экрана) ════════
  const roleChip = (x) => { const r = ROLE_V3[x.role]; return `<span class="rchip ro-${x.role}" data-dr="label">${I(r.icon)}<span>${esc(r.short)}</span></span>`; };
  function nowCard(card, ld) {
    if (card.kind === "pause") {
      return `<div class="fk-mh">${I("music")}<span data-dr="section">Пауза</span></div>
        <p class="fk-big" data-dr="focus-title">Пять минут с музыкой</p>
        <p class="fk-tx" data-dr="text">Не срочно — можешь продолжить, но рекомендую: ${esc(ld.reasons.join(", ") || "голове нужен перерыв")}.</p>
        <div class="fk-acts"><button class="btn3 pri" data-fk="pause_yes">${I("music")}<span>Пауза и музыка</span></button>
          <button class="btn3 sec" data-fk="pause_no">${I("play")}<span>Продолжить</span></button></div>`;
    }
    if (card.kind === "wait") {
      const { title } = cleanTitle(card.x.t.title);
      return `<div class="fk-mh">${I("loader")}<span data-dr="section">Делает Claude</span></div>
        <p class="fk-big" data-dr="focus-title" title="${esc(title)}"><button type="button" class="fk-open" data-card="${card.x.kind === "work" ? "w:" : "p:"}${esc(card.x.t.id)}" aria-label="Открыть задачу: ${esc(title)}">${titleHtml(card.x.t.title, { I, esc })}</button></p>
        <p class="fk-tx" data-dr="text">Пока ждёшь — новую не бери: пауза, музыка, глаза закрыты. Не срочно — можно и другую.</p>
        <div class="fk-acts"><button class="btn3 pri" data-fk="music">${I("music")}<span>Включить музыку</span></button>
          <button class="btn3 sec" data-fk="wait_skip">${I("shuffle")}<span>Другую</span></button></div>`;
    }
    if (card.kind === "empty") {
      return `<div class="fk-mh">${I("target")}<span data-dr="section">Сейчас</span></div>
        <p class="fk-big" data-dr="focus-title">Всё разобрано</p>
        <p class="fk-tx" data-dr="text">Остальное делает Claude. Пауза: музыка, глаза закрыты.</p>
        <div class="fk-acts"><button class="btn3 sec" data-fk="music">${I("music")}<span>Включить музыку</span></button></div>`;
    }
    const x = card.x, { title, project } = cleanTitle(x.t.title);
    const why = card.why || whyLine(reasonsOf(x, h.dayRole(), h.today()));
    return `<div class="fk-mh">${I("target")}<span data-dr="section">Сейчас — одна задача</span></div>
      <div class="fk-chips">${roleChip(x)}${project ? `<span class="fk-pj" data-dr="label">${esc(project)}</span>` : ""}</div>
      <p class="fk-big" data-dr="focus-title" title="${esc(title)}"><button type="button" class="fk-open" data-card="${x.kind === "work" ? "w:" : "p:"}${esc(x.t.id)}" aria-label="Открыть задачу: ${esc(title)}">${titleHtml(x.t.title, { I, esc })}</button></p>
      <p class="fk-tx" data-dr="text">${esc(why)}</p>
      <div class="fk-acts"><button class="btn3 pri" data-fk="take" data-ref="${esc(x.ref)}">${I("play")}<span>Взять</span></button>
        <button class="btn3 sec" data-fk="other">${I("shuffle")}<span>Другую</span></button></div>`;
  }

  // ════════ вкладки ════════
  function segNow() {
    const { load: ld, card } = now(F.skip);
    const tile = (s) => `<div class="fk-tile${s.over ? " over" : ""}" data-dr="tile" aria-label="${esc(s.caption)}: ${esc(s.shown)}, ${esc(s.note)}">
      <span class="fk-ti">${I(s.icon)}</span><span class="fk-num" data-dr="num">${esc(s.shown)}</span><span class="fk-cap" data-dr="caption">${esc(s.caption)}</span><span class="fk-note" data-dr="label">${esc(s.note)}</span></div>`;
    const adv = ld.level
      ? `<div class="fk-mh">${I("heart")}<span data-dr="section">Совет</span></div><p class="fk-tx" data-dr="text">${esc(CALM)}: ${esc(ld.advice)}.</p>
        <div class="fk-acts"><button class="btn3 sec" data-fk="pause_yes">${I("music")}<span>Пауза и музыка</span></button></div>`
      : `<div class="fk-mh">${I("heart")}<span data-dr="section">Совет</span></div><p class="fk-tx" data-dr="text">Нагрузка в норме. Пауза — по помидору ${h.prefs().work} / ${h.prefs().rest}.</p>`;
    after(card, ld);
    return `<div class="fk-grid">
      <section class="fk-now" data-dr="card" aria-label="Что сейчас">${nowCard(card, ld)}</section>
      ${ld.signals.map(tile).join("")}
      <section class="fk-adv${ld.level ? " on" : ""}" data-dr="card" aria-label="Совет">${adv}</section></div>`;
  }
  function segLogic() {
    const P = PASSPORT, s = settings(), pre = h.prefs();
    const step = (k, name, val, shown) => `<div class="fk-st"><span class="fk-stn" data-dr="text">${esc(name)}</span>
      <button class="fk-sb" data-fkset="${k}:-1" aria-label="${esc(name)}: меньше">${I("minus")}</button><span class="fk-stv" data-dr="num">${esc(shown ?? String(val))}</span>
      <button class="fk-sb" data-fkset="${k}:1" aria-label="${esc(name)}: больше">${I("plus")}</button></div>`;
    return `<div class="fk-cols">
      <section class="fk-c fk-c-why"><div class="fk-mh">${I("target")}<span data-dr="section">Зачем он</span></div>
        <p class="fk-tx" data-dr="body">${esc(P.role)}</p><p class="fk-tx" data-dr="body"><b>Результат:</b> ${esc(P.result)}</p>
        <p class="fk-tx" data-dr="body">${esc(P.why)}</p>
        <div class="fk-meta"><span data-dr="label">Отвечает: ${esc(P.owner)}</span><span data-dr="label">Паспорт ${esc(P.version)}</span></div></section>
      <section class="fk-c fk-c-src"><div class="fk-mh">${I("database")}<span data-dr="section">Откуда берёт</span></div>
        <div class="fk-list">${P.sources.map((x) => `<div class="fk-li">${I(x.icon)}<p class="fk-tx" data-dr="text"><b>${esc(x.name)}</b> — ${esc(x.text)}</p></div>`).join("")}</div></section>
      <section class="fk-c fk-c-pick"><div class="fk-mh">${I("listc")}<span data-dr="section">Как выбирает</span></div>
        <div class="fk-list">${P.pick.map((p, i) => `<div class="fk-li"><b class="fk-n">${i + 1}</b><p class="fk-tx" data-dr="text">${esc(p.t)}</p><span class="fk-wt" data-dr="label">вес ${esc(p.w)}</span></div>`).join("")}</div>
        <p class="fk-tx fk-gap" data-dr="text">Веса складываются, сверху — самая тяжёлая. «Другую» — следующая по весу.</p>
        <p class="fk-tx fk-gap" data-dr="text">${esc(P.skip)}</p></section>
      <section class="fk-c fk-c-rules"><div class="fk-mh">${I("timer")}<span data-dr="section">Как ведёт день</span></div>
        <div class="fk-list">${P.rules.map((t) => `<div class="fk-li">${I("check")}<p class="fk-tx" data-dr="body">${esc(t)}</p></div>`).join("")}</div></section>
      <section class="fk-c fk-c-set"><div class="fk-mh">${I("settings")}<span data-dr="section">Нормы</span></div>
        ${step("max_work", "В работе, обычный день", s.max_work)}${step("max_work_fde", "В работе, день FDE", s.max_work_fde)}
        ${step("max_switch", "Переключений за час", s.max_switch)}${step("max_streak", "Пауза после", s.max_streak, hmin(s.max_streak))}
        ${step("max_days", "Выходной с дня", s.max_days)}${step("pomo_work", "Помидор: работа, мин", pre.work)}${step("pomo_rest", "Помидор: пауза, мин", pre.rest)}</section>
      <section class="fk-c fk-c-never"><div class="fk-mh">${I("ban")}<span data-dr="section">Чего не делает</span></div>
        <div class="fk-list">${P.never.map((t) => `<div class="fk-li">${I("x")}<p class="fk-tx" data-dr="text">${esc(t)}</p></div>`).join("")}</div>
        <p class="fk-tx fk-gap" data-dr="body">${esc(P.links)}</p><p class="fk-tx" data-dr="body">${esc(P.improve)}</p></section></div>`;
  }
  function segLog() {
    if (!F.data) return `<p class="fk-tx" data-dr="text">Загружаю журнал.</p>`;
    const tr = traceOf(F.data.log), st = traceStats(tr);
    const rows = tr.slice(0, 30).map((r) => {
      const what = r.kind === "pause_offer" ? "Пауза" : r.title || "Задача";
      const icon = r.decision ? DECISION_ICON[r.decision] || "check" : r.kind === "pause_offer" ? "music" : r.kind === "wait" ? "loader" : "target";
      return `<div class="fk-row${r.decision ? "" : " open"}" data-dr="row"><span class="fk-ri">${I(icon)}</span><span class="fk-rt" data-dr="row-title" title="${esc(what)}">${esc(what)}</span>
        <span class="fk-rl" data-dr="label">${esc(r.decision || "без ответа")}</span><span class="fk-rl" data-dr="label">${esc(hm(r.at))}</span></div>`;
    }).join("");
    const off = F.data.connected ? "" : `<p class="fk-tx" data-dr="text">Журнал начнёт писаться после выкладки базы Фокусника.</p>`;
    return `<section class="fk-c fk-c-stat"><div class="fk-mh">${I("history")}<span data-dr="section">Предложил — ты решил</span></div>
        <p class="fk-tx" data-dr="text">Задач предложил ${st.offers}, взял ${st.taken}, другую ${st.skipped}. Паузу предлагал ${st.pauses}, взял ${st.paused}.</p>${off}</section>
      ${rows ? `<div class="fk-rows">${rows}</div>` : `<p class="fk-tx fk-empty" data-dr="text">Пусто. Фокусник ещё ничего не предлагал.</p>`}`;
  }
  function segTalk() {
    const j = F.data?.job || null;
    if (!j) return `<section class="fk-c fk-c-talk"><div class="fk-mh">${I("msg")}<span data-dr="section">Разговор</span></div>
      <p class="fk-tx" data-dr="text">${F.data ? "Разговор появится после выкладки базы Фокусника." : "Загружаю."}</p></section>`;
    const open = j.asks.filter((q) => !q.answer), done = j.asks.filter((q) => q.answer);
    const ask = (q) => `<form class="fk-ask" data-fkask="${esc(q.id)}"><p class="fk-tx" data-dr="body">${esc(q.q)}</p>
      <div class="fk-in"><textarea id="fk-a-${esc(q.id)}" rows="2" maxlength="2000" placeholder="Ответ" aria-label="Ответ">${esc(F.ans[q.id] || "")}</textarea>
      <button class="btn3 sec" ${F.busy ? "disabled" : ""}>${I("send")}<span>Ответить</span></button></div></form>`;
    const who = (w) => (/^ты$/i.test(w) ? "Владимир" : w);
    const hist = [...j.log].reverse().slice(0, 40).map((l) => `<div class="fk-msg"><div class="fk-mw"><span data-dr="label">${esc(who(l.who))}</span><span data-dr="label">${esc(dtShort(l.at))}</span></div>
      <p class="fk-tx" data-dr="body">${esc(l.text)}</p></div>`).join("");
    return `${open.length ? `<section class="fk-c fk-c-asks"><div class="fk-mh">${I("info")}<span data-dr="section">Вопросы к тебе</span><span class="fk-cnt" data-dr="label">${open.length}</span></div>
        ${open.map(ask).join("")}</section>` : ""}
      <section class="fk-c fk-c-say"><div class="fk-mh">${I("msg")}<span data-dr="section">Поправить Фокусника</span></div>
        <form class="fk-in" id="fk-say"><textarea id="fk-msg" rows="2" maxlength="2000" placeholder="Что поменять в его работе" aria-label="Сообщение Фокуснику">${esc(F.msg)}</textarea>
        <button class="btn3 pri" ${F.busy ? "disabled" : ""}>${I("send")}<span>Отправить</span></button></form>
        <p class="fk-tx fk-gap" data-dr="text">Главный чат читает и правит Фокусника, ответ появится здесь.</p></section>
      ${done.length ? `<section class="fk-c fk-c-done"><div class="fk-mh">${I("check")}<span data-dr="section">Ты ответил</span></div>
        ${done.map((q) => `<div class="fk-msg"><p class="fk-tx" data-dr="body">${esc(q.q)}</p><p class="fk-tx fk-ans" data-dr="body">${esc(q.answer)}</p></div>`).join("")}</section>` : ""}
      ${hist ? `<section class="fk-c fk-c-hist"><div class="fk-mh">${I("history")}<span data-dr="section">История</span></div>${hist}</section>` : ""}`;
  }
  const dtShort = (at) => {
    const ms = Date.parse(at || ""); if (!Number.isFinite(ms)) return "";
    return new Date(ms).toLocaleString("ru-RU", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
  };
  const asksOpen = () => (F.data?.job?.asks || []).filter((q) => !q.answer).length;

  function view() {
    if (!F.data) load();
    const seg = FOKUS_SEGS.some(([k]) => k === F.seg) ? F.seg : "now";
    const n = asksOpen();
    const body = seg === "logic" ? segLogic() : seg === "log" ? segLog() : seg === "talk" ? segTalk() : segNow();
    return `<div class="v3 vfk"><div class="fk-w">
      <div class="fk-top"><button class="vpill" data-go="home" aria-label="Пункт управления">${I("left")}<span class="pt">Пункт управления</span></button></div>
      <header class="fk-head"><span class="fk-av" aria-hidden="true">${I("target")}</span>
        <div class="fk-ht"><h1 data-dr="title">${esc(PASSPORT.name)}</h1><span class="fk-own" data-dr="label">Отвечает: ${esc(PASSPORT.owner)}</span></div></header>
      <div class="fk-seg" role="tablist" aria-label="Разделы">${FOKUS_SEGS.map(([k, l]) => `<button role="tab" aria-selected="${seg === k}" class="${seg === k ? "on" : ""}" data-fkseg="${k}">
        <span>${l}</span>${k === "talk" && n ? `<span class="fk-badge" data-dr="badge" aria-label="вопросов: ${n}">${n > 99 ? "99+" : n}</span>` : ""}</button>`).join("")}</div>
      <div class="fk-body">${body}</div></div></div>`;
  }

  // ── действия ──
  async function jobAct(body, ok) {
    const j = F.data?.job; if (!j || F.busy) return false;
    F.busy = true; h.repaint();
    try {
      const r = await h.api("owner-app-data", { action: "agent_job", id: j.id, ...body });
      F.data.job = r.job; h.toast(ok); h.agentsReload?.();
      F.busy = false; h.repaint(); return true;
    } catch (e) {
      h.toast(e.message === "conflict" ? "Фокусник только что обновился — повтори" : h.errText(e));
      if (e.message === "conflict") load(true);
    }
    F.busy = false; h.repaint(); return false;
  }
  function saveSettings(next) {
    F.data = { ...(F.data || { connected: false }), settings: next };
    h.repaint();
    clearTimeout(F.settingsTimer);
    F.settingsTimer = setTimeout(() => {
      h.api("owner-app-data", { action: "fokus_settings", settings: next }).then(() => h.toast("Нормы сохранены"))
        .catch((e) => h.toast(e.message === "not_deployed" ? "Нормы сохранятся после выкладки" : h.errText(e)));
    }, 700);
  }
  function setStep(k, dir) {
    if (k === "pomo_work" || k === "pomo_rest") {
      const p = h.prefs(), key = k === "pomo_work" ? "work" : "rest", st = key === "work" ? 5 : 1;
      h.setPrefs({ ...p, [key]: p[key] + (dir < 0 ? -st : st) }); h.repaint(); return;
    }
    saveSettings(stepSetting(F.data?.settings || FOKUS_DEFAULTS, k, dir));
  }
  /** Нажатия на карточке Фокусника и на главном экране (data-fk). → true — обработано. */
  function act(a, el, skipRef) {
    const { card } = now(skipRef ?? F.skip);
    switch (a) {
      case "take": { const x = h.items().find((i) => i.ref === el?.dataset.ref) || (card.kind === "task" ? card.x : null); if (x) { take(x); h.openFocus(x.t.work_id); } return true; }
      case "other": if (card.kind === "task") skip(card.x); return "skip";
      case "pause_yes": log("pause_yes", null); snooze("pause"); h.music(); h.repaint(); return true;
      case "pause_no": log("pause_no", null); snooze("pause"); h.repaint(); return true;
      case "music": h.music(); if (card.kind === "wait") log("rest", card.x); h.repaint(); return true;
      case "wait_skip": if (card.kind === "wait") log("wait_skip", card.x); snooze("wait"); h.repaint(); return true;
      default: return false;
    }
  }
  function onClick(e) {
    const s = e.target.closest?.("[data-fkseg]");
    if (s) { F.seg = s.dataset.fkseg; try { store?.setItem(SEG_KEY, F.seg); } catch { /* */ } if (F.seg !== "now") load(); h.repaint(); return true; }
    const st = e.target.closest?.("[data-fkset]");
    if (st) { const [k, d] = st.dataset.fkset.split(":"); setStep(k, +d); return true; }
    const b = e.target.closest?.("[data-fk]");
    if (!b || !b.closest(".vfk")) return false;
    const r = act(b.dataset.fk, b);
    if (r === "skip") { F.skip++; h.repaint(); }
    return !!r;
  }
  function bind() {
    const f = document.getElementById("fk-say");
    if (f) {
      const ta = document.getElementById("fk-msg");
      ta.oninput = () => { F.msg = ta.value; };
      ta.onkeydown = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); f.requestSubmit(); } };
      f.onsubmit = async (e) => {
        e.preventDefault(); const t = ta.value.trim(); if (!t) { ta.focus(); return; }
        if (await jobAct({ op: "note", text: t }, "Фокусник получил — главный чат ответит здесь")) F.msg = "";
        h.repaint();
      };
    }
    for (const form of document.querySelectorAll("form[data-fkask]")) {
      const id = form.dataset.fkask, ta = form.querySelector("textarea");
      ta.oninput = () => { F.ans[id] = ta.value; };
      form.onsubmit = async (e) => {
        e.preventDefault(); const t = ta.value.trim(); if (!t) { ta.focus(); return; }
        if (await jobAct({ op: "ask", ask_id: id, answer: t }, "Ответ записан")) delete F.ans[id];
        h.repaint();
      };
    }
  }

  return {
    load, view, bind, onClick, act, now, after, nowCard, fromFocus, take, skip, next, log, asksOpen,
    taken: () => F.taken, connected: () => !!F.data?.connected,
  };
}
