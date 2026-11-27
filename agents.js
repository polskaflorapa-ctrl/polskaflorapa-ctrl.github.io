// «Агенты» CEOroom: кабинет агентов (вкладка «agents», адрес #agents, #agents/map, #agents/<ключ>[/quality]) и поручения агентам.
//   · кабинет (утверждён 01.11, разметка и логика без DOM — app/agents-cabinet.js): канбан и карта «Поток» по людям / отделам / состоянию / виду работы,
//     карточка агента «Как работает» (каналы, шаги, кому отдаёт, правила, расписание, поручения) и «Качество и правки»
//     (проверка дня «Правильно / Есть ошибка» + комментарий, правки агента) — записи следа action "agent_handoff";
//     заменил прежнюю колонку-список и окно «Все агенты» (03.11);
//   · окно поручения (как окно задачи): результат (ЦКП), критерии, «Ждёт тебя» — вопросы и черновики писем, шаги, что найдено,
//     живые цифры закупки Альбины (если витрина подключена), журнал, комментарий; статус — «Пауза» / «В работу» / «Готово»;
//   · в карточке задачи — «Поручить агенту» (выбор агента) и метка агента на карточке доски.
// ЧЕРНОВИКИ ОТСЮДА НЕ ОТПРАВЛЯЮТСЯ: «Подходит» — только отметка владельца; отправляет агент своим каналом отдельным шагом.
// Данные: owner-app-data action "agents" / "agent_assign" / "agent_job" (supabase/private/015_agents.sql). Вёрстка — app/agents.css.
// (022) «За агента отвечает человек» (правило Владимира 31.10): у каждого агента — ответственный с карты должности (Паша, Александра,
// Кристина, Анна, Мачей, Владимир): в карточке агента — «Прикрепить ответственного» / «Сменить», что агент отдал и что решено;
// «Новый агент» не создаётся без «Прикрепить ответственного». action "agent_owner" / "agent_create" (supabase/private/022_agent_owner_roles.sql).

import { titleHtml } from "./task-title.js";
import { cabinetHtml, CHECK_ERR, CHECK_OK, FIX, GROUP_KEYS, mapHtml, rulesOf } from "./agents-cabinet.js";

export const AGENT_ICONS = {
  bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
  usercheck: '<path d="m16 11 2 2 4-4"/><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>',
  arrowr: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
};
export const JOB_ST = {
  new: ["", "новое"], working: ["info", "в работе"], waiting_owner: ["warn", "ждёт тебя"], paused: ["", "пауза"], done: ["ok", "готово"], cancelled: ["", "отменено"],
};
const DRAFT_ST = { draft: ["warn", "на «ок»"], approved: ["ok", "подходит · не отправлен"], rework: ["info", "переделать"], rejected: ["", "не надо"], sent: ["ok", "отправлен"] };
const HOME = { work: "рабочая система", private: "CEOroom", mac: "Mac", cloud: "облако" };
const OPEN = (j) => j.status !== "done" && j.status !== "cancelled";

/** Ключ задачи доски («w:w186», «p:12») → ссылка поручения («w186», «p12»); поручения сотрудникам («s:…») агентам не поручаются. */
export function taskRefOf(key) {
  const m = /^([wp]):(.+)$/.exec(String(key || ""));
  if (!m) return null;
  const id = m[1] === "w" ? m[2].replace(/^w/, "") : m[2];
  return /^\d{1,12}$/.test(id) ? m[1] + id : null;
}
/** Обратно: «w186» → «w:w186», «p12» → «p:12». */
export const keyOfRef = (ref) => (!ref ? null : ref[0] === "w" ? "w:" + ref : "p:" + ref.slice(1));
/** Сколько всего ждёт владельца (вопросы + черновики) по открытым поручениям. */
export const waitingTotal = (d) => (d?.connected ? d.jobs.filter(OPEN).reduce((a, j) => a + (j.waiting || 0), 0) : 0);
/** Поручения агента: сначала «ждёт тебя», потом открытые, закрытые — в конце. */
export const jobsOf = (d, agent) => (d?.jobs || []).filter((j) => j.agent === agent)
  .sort((a, b) => Number(OPEN(b)) - Number(OPEN(a)) || (b.waiting || 0) - (a.waiting || 0) || String(b.updated_at || "").localeCompare(String(a.updated_at || "")));

/** Загрузить раздел. → { connected, at, agents, jobs, live, owners, handoffs } | { connected:false, error } */
export async function loadAgents(api) {
  const j = await api("owner-app-data", { action: "agents" });
  const a = j?.agents || {};
  return a.connected ? { connected: true, at: a.at || null, agents: a.agents || [], jobs: a.jobs || [], live: a.live || {}, owners: a.owners || { connected: false, error: "not_deployed" }, handoffs: a.handoffs || [] }
    : { connected: false, error: a.error || "нет данных", agents: [], jobs: [], live: {}, owners: { connected: false }, handoffs: [] };
}

// ── (022) ответственный ──
/** Карта должности по ключу (или null). */
export const positionOf = (d, key) => (key && d?.owners?.connected ? d.owners.positions.find((p) => p.key === key) || null : null);
/** Ответственный агента: { pos } — назначен, { pos:null } — не назначен, null — раздел ответственных ещё не выложен (022). */
export function ownerOf(d, agent) {
  if (!d?.owners?.connected) return null;
  return { pos: positionOf(d, agent?.owner) };
}
/** След «агент отдал → человек решил» по агенту, новые сверху. */
export const handoffsOf = (d, agent) => (d?.handoffs || []).filter((h) => h.agent === agent);
/** Новый агент: можно создать, только когда есть имя, что делает и ответственный. */
export const canCreate = (f) => !!(f && String(f.name || "").trim() && String(f.role || "").trim() && f.position);

const TZ = "Europe/Warsaw";
/** «2026-10-13» → «13.10»; ISO со временем → «30.10 17:30» (Варшава). */
export function dt(at) {
  if (!at) return "";
  const s = String(at);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(8, 10) + "." + s.slice(5, 7);
  const d = new Date(s); if (isNaN(d)) return "";
  return d.toLocaleString("ru-RU", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
}

export function createAgents({ api, I, esc, toast, errText, onChange, openTask, findTask, albinaLive, albinaStats, nav = () => {}, closeLayer = () => {} }) {
  const st = { data: null, err: null, at: 0, open: null, pick: null, rework: null, busy: false, own: null, form: null };
  // кабинет: вид, группировка, открытая карточка, вкладка, панель справа, вид карты (сдвиг и масштаб), черновики полей
  const cab = { view: "kanban", group: "people", card: null, tab: "how", panel: null, mv: null, focus: null, moved: 0, busy: false, draftCheck: "", draftFix: "" };
  try { const g = localStorage.getItem("ceoroom.aggroup"); if (GROUP_KEYS.includes(g)) cab.group = g; } catch { /* приватный режим */ }
  const pill = (k, t) => `<span class="ui-pill${k ? " " + k : ""}">${esc(t)}</span>`;
  const agent = (k) => st.data?.agents?.find((a) => a.key === k) || null;
  const nameOf = (k) => agent(k)?.name || k;
  const av = (a, cls = "") => `<span class="ag-av ${cls}" aria-hidden="true">${esc((a?.name || "?")[0])}</span>`;

  async function load(fresh = false) {
    if (!fresh && st.data && Date.now() - st.at < 60_000) return;
    st.at = Date.now();
    try { st.data = await loadAgents(api); st.err = null; } catch (e) { if (e.message === "no_session") return; st.err = errText(e); }
    onChange();
    if (st.open) renderJob(true);
  }
  const pending = () => waitingTotal(st.data);
  /** Открытое поручение по ключу задачи доски (или null). */
  const jobForTask = (key) => { const ref = taskRefOf(key); return ref && st.data?.connected ? st.data.jobs.find((j) => j.task_ref === ref && OPEN(j)) || null : null; };
  /** Метка агента на карточке доски. */
  const labelFor = (key) => { const j = jobForTask(key); return j ? `<span class="tm lbl ag-lbl${j.waiting ? " w" : ""}">${I("bot")}${esc(nameOf(j.agent))}${j.waiting ? " · " + j.waiting : ""}</span>` : ""; };

  // ── кабинет (app/agents-cabinet.js) ──
  /** Экран кабинета для #main. */
  function screen() {
    const d = st.err && !st.data ? { connected: false, error: st.err } : st.data;
    if (cab.card && d?.connected && !agent(cab.card)) cab.card = null;
    return cabinetHtml(d, cab, { I, esc });
  }
  /** Адрес кабинета: "" — канбан, "map", "<ключ>" или "<ключ>/quality". */
  const route = () => (cab.card ? cab.card + (cab.tab === "quality" ? "/quality" : "") : cab.view === "map" ? "map" : "");
  function setRoute(sub) {
    const m = /^([a-z][a-z0-9_]{1,40})(\/quality)?$/.exec(String(sub || ""));
    if (sub === "map") { cab.card = null; cab.view = "map"; }
    else if (m) { if (cab.card !== m[1]) cab.panel = null; cab.card = m[1]; cab.tab = m[2] ? "quality" : "how"; }
    else { cab.card = null; if (!sub) cab.view = "kanban"; }
  }
  /** Открыть карточку агента в кабинете (вместо прежнего всплывающего окна). */
  function openCard(key, keepTab = false) {
    if (cab.card !== key) { cab.panel = null; cab.draftCheck = ""; cab.draftFix = ""; if (!keepTab) cab.tab = "how"; }
    cab.card = key; st.open = null; st.own = null;
    closeLayer(); nav();
  }
  /** После отрисовки: стрелки «Как работает», карта (сдвиг, масштаб, фокус узла), поля проверки и правки. */
  function bind(root) {
    if (!root) return;
    if (cab.panel) { // панель справа — вровень с разделом, где нажали (как на рисунке card-how-open)
      const t = root.querySelector(`[data-agp="${CSS.escape(cab.panel)}"]`), pn = root.querySelector(".agc-pnl"), w = root.querySelector(".agc-wrap");
      t?.classList.add("sel");
      const box = t?.closest(".agc-box");
      if (pn && box && w && !matchMedia("(max-width:760px)").matches) pn.style.top = box.getBoundingClientRect().top - w.getBoundingClientRect().top + "px";
    }
    const flow = root.querySelector("#agc-flow");
    if (flow) requestAnimationFrame(() => drawFlow(flow));
    const vp = root.querySelector("#agc-vp");
    if (vp && st.data?.connected) bindMap(vp);
    const ct = root.querySelector("#agc-chk-t"), ft = root.querySelector("#agc-fix-t"), ff = root.querySelector("#agc-fix");
    if (ct) ct.oninput = () => { cab.draftCheck = ct.value; };
    if (ft) {
      ft.oninput = () => { cab.draftFix = ft.value; };
      ft.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ff.requestSubmit(); } };
    }
    if (ff) ff.onsubmit = (e) => { e.preventDefault(); const t = (ft?.value || "").trim(); if (t) record({ gave: FIX, decision: t, refs: { kind: "fix" } }, "Правка записана в карточку агента", () => { cab.draftFix = ""; }); };
  }
  function drawFlow(flow) {
    const svg = flow.querySelector("#agc-fl"), core = flow.querySelector("#agc-core"); if (!svg || !core) return;
    svg.querySelectorAll("path.data").forEach((p) => p.remove());
    if (getComputedStyle(flow.querySelector(".agc-fgrid")).display !== "grid" || matchMedia("(max-width:760px)").matches) return; // телефон — столбиком, без стрелок
    const box = flow.getBoundingClientRect(), c = core.getBoundingClientRect();
    const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left - box.left, r: b.right - box.left, y: b.top - box.top + b.height / 2 }; };
    const cy = c.top - box.top + c.height / 2;
    let out = "";
    const cur = (x1, y1, x2, y2) => { const h = (x2 - x1) / 2; out += `<path class="data" d="M${x1} ${y1}C${x1 + h} ${y1} ${x2 - h} ${y2} ${x2 - 6} ${y2}" marker-end="url(#agc-mk2)"/>`; };
    const src = [...flow.querySelectorAll('[data-fcol="src"] .agc-fn')], dst = [...flow.querySelectorAll('[data-fcol="dst"] .agc-fn')];
    src.forEach((el, i) => { const a = r(el); cur(a.r, a.y, c.left - box.left, cy + (i - (src.length - 1) / 2) * 16); });
    dst.forEach((el, i) => { const b = r(el); cur(c.right - box.left, cy + (i - (dst.length - 1) / 2) * 16, b.l, b.y); });
    svg.insertAdjacentHTML("beforeend", out);
  }
  function bindMap(vp) {
    const W = vp.querySelector("#agc-world"), m = mapHtml(st.data, cab, { I, esc });
    W.innerHTML = m.html;
    const pct = vp.querySelector("#agc-pct");
    const apply = () => { const v = cab.mv; W.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.k})`; vp.style.backgroundSize = 24 * v.k + "px " + 24 * v.k + "px"; vp.style.backgroundPosition = v.x + "px " + v.y + "px"; if (pct) pct.textContent = Math.round(v.k * 100) + " %"; };
    const fit = (minK) => {
      const bx = m.box, w = bx[2] - bx[0], h = bx[3] - bx[1], cw = vp.clientWidth, ch = vp.clientHeight, g = 40;
      let k = Math.min((cw - 2 * g) / w, (ch - 2 * g) / h, 1.1); if (minK) k = Math.max(k, minK);
      const v = { k, x: (cw - w * k) / 2 - bx[0] * k, y: (ch - h * k) / 2 - bx[1] * k };
      if (minK && h * k > ch - 2 * g) v.y = g - bx[1] * k;
      if (minK && w * k > cw - 2 * g) v.x = g - bx[0] * k;
      cab.mv = v; apply();
    };
    const zoomAt = (px, py, f) => { const v = cab.mv, k = Math.min(2, Math.max(0.25, v.k * f)); f = k / v.k; v.x = px - (px - v.x) * f; v.y = py - (py - v.y) * f; v.k = k; apply(); };
    if (cab.mv && cab.mvw === vp.clientWidth) apply(); else fit(matchMedia("(max-width:760px)").matches ? 0.75 : 0.62); // окно сменило ширину — вписать заново
    cab.mvw = vp.clientWidth;
    const focus = (k) => {
      cab.focus = k; W.classList.toggle("fo", !!k);
      W.querySelectorAll(".hi").forEach((x) => x.classList.remove("hi")); if (!k) return;
      const keep = { ...(m.nb[k] || {}), [k]: 1 };
      for (const q of Object.keys(keep)) W.querySelector(`[data-agnode="${CSS.escape(q)}"]`)?.classList.add("hi");
      W.querySelectorAll("[data-a]").forEach((x) => { if (x.dataset.a === k || x.dataset.b === k) x.classList.add("hi"); });
    };
    if (cab.focus) focus(cab.focus);
    vp.onwheel = (e) => { e.preventDefault(); const b = vp.getBoundingClientRect(); if (e.ctrlKey || e.deltaMode !== 0) zoomAt(e.clientX - b.left, e.clientY - b.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); else { cab.mv.x -= e.deltaX; cab.mv.y -= e.deltaY; apply(); } };
    const pts = {};
    vp.onpointerdown = (e) => { if (e.target.closest(".agc-ovl")) return; pts[e.pointerId] = [e.clientX, e.clientY]; cab.moved = 0; vp.classList.add("drag"); };
    vp.onpointermove = (e) => {
      const p = pts[e.pointerId]; if (!p) return;
      const ids = Object.keys(pts);
      if (ids.length === 1) { cab.mv.x += e.clientX - p[0]; cab.mv.y += e.clientY - p[1]; cab.moved += Math.abs(e.clientX - p[0]) + Math.abs(e.clientY - p[1]); pts[e.pointerId] = [e.clientX, e.clientY]; if (cab.moved > 4) vp.setPointerCapture?.(e.pointerId); apply(); }
      else if (ids.length === 2) {
        const o = pts[ids[0] == e.pointerId ? ids[1] : ids[0]], d0 = Math.hypot(p[0] - o[0], p[1] - o[1]); pts[e.pointerId] = [e.clientX, e.clientY];
        const d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]), b = vp.getBoundingClientRect();
        if (d0 > 0) zoomAt((e.clientX + o[0]) / 2 - b.left, (e.clientY + o[1]) / 2 - b.top, d1 / d0); cab.moved = 99;
      }
    };
    const up = (e) => { delete pts[e.pointerId]; if (!Object.keys(pts).length) vp.classList.remove("drag"); };
    vp.onpointerup = up; vp.onpointercancel = up;
    cab.zoom = (z) => { if (z === "fit") fit(); else zoomAt(vp.clientWidth / 2, vp.clientHeight / 2, z === "in" ? 1.2 : 1 / 1.2); };
    cab.focusNode = (k) => {
      if (cab.moved > 4) return;
      if (!k) { focus(null); return; }
      if (cab.focus === k && !k.startsWith("G:")) { openCard(k); return; } // второе нажатие — карточка агента
      focus(k);
    };
  }
  /** Проверка дня / правка агента → след owner_agent_handoffs (action agent_handoff). Ничего никому не отправляется. */
  async function record(body, ok, after) {
    const a = agent(cab.card); if (!a || cab.busy) return;
    cab.busy = true; onChange();
    try {
      const r = await api("owner-app-data", { action: "agent_handoff", agent: a.key, ...body });
      if (r.handoff && st.data) st.data.handoffs = [{ ...r.handoff, kind: body.refs?.kind || r.handoff.kind }, ...(st.data.handoffs || [])];
      after?.(); toast(ok);
    } catch (e) { toast(e.message === "not_deployed" ? "Проверки заработают после выкладки раздела в базу" : errText(e)); }
    cab.busy = false; onChange();
  }
  function check(okv) {
    const t = (document.getElementById("agc-chk-t")?.value || cab.draftCheck || "").trim();
    record({ gave: okv ? CHECK_OK : CHECK_ERR, decision: t || (okv ? "Работает правильно" : "Есть ошибка"), refs: { kind: "check", ok: okv } },
      okv ? "Записано: работает правильно" : "Записано: есть ошибка", () => { cab.draftCheck = ""; });
  }
  /** Клик по кабинету; true — обработан. */
  function cabClick(t) {
    const d = t.dataset;
    if (d.agv) { cab.view = d.agv === "map" ? "map" : "kanban"; cab.card = null; nav(); return true; }
    if (d.agg) { cab.group = GROUP_KEYS.includes(d.agg) ? d.agg : "people"; cab.mv = null; cab.focus = null; try { localStorage.setItem("ceoroom.aggroup", cab.group); } catch { /* приватный режим */ } nav(); return true; }
    if (d.agback !== undefined) { cab.card = null; cab.panel = null; nav(); return true; }
    if (d.agtab) { cab.tab = d.agtab === "quality" ? "quality" : "how"; cab.panel = null; nav(); return true; }
    if (d.agp) { cab.panel = cab.panel === d.agp ? null : d.agp; onChange(); return true; }
    if (d.agpclose !== undefined) { cab.panel = null; onChange(); return true; }
    if (d.agzoom) { cab.zoom?.(d.agzoom); return true; }
    if (d.agnode) { cab.focusNode?.(d.agnode); return true; }
    if (d.agcheck) { check(d.agcheck === "ok"); return true; }
    if (d.agfixrule !== undefined) { const r = rulesOf(agent(cab.card))[+d.agfixrule]; cab.tab = "quality"; cab.panel = null; if (r) cab.draftFix = `Правило «${r}»: `; nav(); setTimeout(() => { const f = document.getElementById("agc-fix-t"); if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); } }, 0); return true; }
    return false;
  }
  /** Esc в кабинете: панель → карточка → канбан; true — обработан. */
  function onKey(e) {
    if (e.key === "Enter" && e.target?.dataset?.agcard && !e.target.matches("button")) { openCard(e.target.dataset.agcard); return true; }
    if (e.key !== "Escape") return false;
    if (cab.panel) { cab.panel = null; onChange(); return true; }
    if (cab.focus) { cab.focusNode?.(null); return true; }
    if (cab.card) { cab.card = null; nav(); return true; }
    return false;
  }

  /** Выбор человека: для существующего агента (key) или для формы нового агента (key = null). */
  function openOwnerPick(key) {
    const l = document.getElementById("layer"), d = st.data;
    if (!l || !d?.owners?.connected) return;
    st.own = { key };
    const a = key ? agent(key) : null, cur = key ? a?.owner : st.form?.position;
    l.innerHTML = `<div class="scrim" data-act="close-layer"></div>
      <div class="sheet rolesheet ag-pick ag-opick" role="dialog" aria-label="Прикрепить ответственного"><div class="sheet-h"><h2>Ответственный</h2><button class="ib" data-act="close-layer" aria-label="Закрыть">${I("x")}</button></div>
      <div class="sheet-b"><div class="sub">${esc(a ? a.name : st.form?.name || "Новый агент")}</div><div class="opts">
      ${d.owners.positions.map((p) => `<button class="opt${p.key === cur ? " on" : ""}" data-agpos="${esc(p.key)}" aria-pressed="${p.key === cur}">${av({ name: p.person })}<span class="ag-po"><b>${esc(p.person)}</b><small>${esc(p.title)}</small></span>${p.key === cur ? I("check") : ""}</button>`).join("")}</div>
      <div class="sub">С этого человека спрашиваешь за агента: он получает, что агент отдаёт, и принимает решения.</div></div></div>`;
  }
  async function setOwner(key, position) {
    if (st.busy) return;
    st.busy = true;
    try {
      const r = await api("owner-app-data", { action: "agent_owner", agent: key, position });
      const i = st.data.agents.findIndex((x) => x.key === key); if (i >= 0 && r.agent) st.data.agents[i] = { ...st.data.agents[i], ...r.agent };
      toast("Отвечает: " + (positionOf(st.data, position)?.person || position));
    } catch (e) { toast(e.message === "not_deployed" ? "Ответственные заработают после выкладки раздела в базу" : errText(e)); }
    st.busy = false; st.own = null;
    openCard(key, true);
  }
  function openForm() { st.form = st.form || { name: "", role: "", position: null }; st.open = null; renderForm(); }
  function renderForm() {
    const l = document.getElementById("layer"), f = st.form;
    if (!l || !f) return;
    const p = positionOf(st.data, f.position), ok = canCreate(f);
    l.innerHTML = `<div class="scrim" data-act="close-layer"></div>
      <div class="sheet ag-form-new" role="dialog" aria-label="Новый агент"><div class="sheet-h"><h2>Новый агент</h2><button class="ib" data-act="close-layer" aria-label="Закрыть">${I("x")}</button></div>
      <div class="sheet-b"><form id="ag-new" class="ag-nf">
        <label class="ag-nl"><span>Имя</span><input id="ag-new-name" maxlength="60" autocomplete="off" value="${esc(f.name)}" placeholder="Одно слово"></label>
        <label class="ag-nl"><span>Что делает</span><textarea id="ag-new-role" rows="2" maxlength="300" placeholder="Одной фразой">${esc(f.role)}</textarea></label>
        <div class="ag-nl"><span>Ответственный</span>${p
          ? `<button class="ag-cown pick" type="button" data-agownnew>${I("usercheck")}<div><b>${esc(p.person)}</b><span>${esc(p.title)}</span></div>${I("right")}</button>`
          : `<button class="obtn pri ag-attach" type="button" data-agownnew>${I("usercheck")}Прикрепить ответственного</button>`}</div>
        <div class="ag-nh">${p ? "Агент появится «в планах»; поручать — после настройки." : "Без ответственного агента не создать."}</div>
        <div class="ag-btns"><button class="obtn" type="button" data-act="close-layer">${I("x")}Отмена</button><button class="obtn pri" ${ok ? "" : "disabled"}>${I("check")}Создать</button></div>
      </form></div></div>`;
    const nm = document.getElementById("ag-new-name"), rl = document.getElementById("ag-new-role"), form = document.getElementById("ag-new");
    const sync = () => { f.name = nm.value; f.role = rl.value; const b = form.querySelector("button:not([type])"); if (b) b.disabled = !canCreate(f); };
    nm.oninput = sync; rl.oninput = sync;
    form.onsubmit = (e) => { e.preventDefault(); sync(); create(); };
  }
  async function create() {
    const f = st.form; if (!canCreate(f) || st.busy) return;
    st.busy = true;
    try {
      const r = await api("owner-app-data", { action: "agent_create", name: f.name.trim(), role: f.role.trim(), position: f.position });
      if (r.agent && st.data?.connected) st.data.agents.push(r.agent);
      st.form = null; st.busy = false; toast("Агент создан: " + r.agent.name); openCard(r.agent.key);
    } catch (e) {
      st.busy = false;
      toast(e.message === "owner_required" ? "Сначала прикрепи ответственного" : e.message === "not_deployed" ? "Новые агенты — после выкладки раздела в базу" : errText(e));
    }
  }

  // ── окно поручения ──
  const job = () => st.data?.jobs?.find((j) => j.id === st.open) || null;
  function openJob(id) { st.open = id; st.rework = null; renderJob(); }
  function draftHtml(j, d) {
    const [k, l] = DRAFT_ST[d.status] || DRAFT_ST.draft;
    const live = OPEN(j) && (d.status === "draft" || d.status === "rework");
    const rw = st.rework === d.id;
    return `<article class="ag-draft st-${esc(d.status)}"><div class="ag-dh">${I("mail")}<b>${esc(d.subject || "Без темы")}</b>${pill(k, l)}</div>
      <dl class="ag-dl"><dt>Кому</dt><dd>${esc(d.to)}</dd>${d.channel ? `<dt>Как</dt><dd>${esc(d.channel)}</dd>` : ""}</dl>
      <pre class="ag-body">${esc(d.body)}</pre>${d.note ? `<div class="ag-dn">Твоя пометка: ${esc(d.note)}</div>` : ""}
      ${live ? (rw ? `<form class="ag-form" data-agrework="${esc(d.id)}"><textarea rows="2" maxlength="2000" placeholder="Что поменять — Альбина перепишет" aria-label="Что поменять"></textarea>
          <div class="ag-btns"><button class="btn2" type="button" data-agrwcancel>Отмена</button><button class="btn2 red">Переделать</button></div></form>`
        : `<div class="ag-btns"><button class="obtn pri" type="button" data-agdraft="${esc(d.id)}:approve">${I("check")}Подходит</button>
          <button class="obtn" type="button" data-agrw="${esc(d.id)}">${I("pencil")}Переделать</button><button class="obtn" type="button" data-agdraft="${esc(d.id)}:reject">${I("x")}Не надо</button></div>`) : ""}</article>`;
  }
  function askHtml(j, q) {
    if (q.answer) return `<div class="ag-ask done"><div class="ag-q">${esc(q.q)}</div><div class="ag-ans"><b>Ты:</b> ${esc(q.answer)}</div></div>`;
    return `<div class="ag-ask"><div class="ag-q">${esc(q.q)}</div>${OPEN(j) ? `<form class="ag-form" data-agask="${esc(q.id)}"><textarea rows="2" maxlength="2000" placeholder="Ответ — голосом с клавиатуры или текстом" aria-label="Ответ"></textarea>
      <div class="ag-btns"><button class="btn2 red">Ответить</button></div></form>` : ""}</div>`;
  }
  function liveCampaigns(j) {
    const ids = Array.isArray(j.refs?.asst_campaigns) ? j.refs.asst_campaigns : [];
    const D = ids.length && albinaLive ? albinaLive() : null;
    if (!D) return ids.length ? `<div class="tm-none">Живые цифры закупок появятся, когда витрина рабочей системы отдаст данные Альбины; сейчас — снимок на ${esc(dt(j.data_at))}.</div>` : "";
    return ids.map((id) => D.campaigns.find((c) => c.id === id)).filter(Boolean).map((c) => {
      const s = albinaStats(c, D);
      return `<button class="ag-camp" type="button" data-asc="${esc(c.id)}"><b>${esc(c.title)}</b><span>отправлено ${s.sent.length} · ответили ${s.replied.length}${s.fresh.length ? ` · <em>новых ${s.fresh.length}</em>` : ""}</span>${I("right")}</button>`;
    }).join("");
  }
  function renderJob(quiet) {
    const l = document.getElementById("layer"), j = job();
    if (!l || !j) { st.open = null; return; }
    const keep = l.querySelector(".tm-main")?.scrollTop;
    const a = agent(j.agent), [sk, sl] = JOB_ST[j.status] || JOB_ST.new;
    const sec = (icon, title, n, inner) => `<div class="tm-sec"><h4>${I(icon)}${title}${n ? `<span class="c">${n}</span>` : ""}</h4>${inner}</div>`;
    const field = (k, v) => `<div class="tm-f"><div class="k">${k}</div><div class="v">${v}</div></div>`;
    const drafts = [...j.drafts].sort((p, q) => Number(q.status === "draft") - Number(p.status === "draft"));
    const asks = [...j.asks].sort((p, q) => Number(!q.answer) - Number(!p.answer));
    const waitBody = (asks.length ? asks.map((q) => askHtml(j, q)).join("") : "") + (drafts.length ? `<div class="ag-warn">${I("shield")}Ничего не отправляется: «Подходит» — только твоя отметка, отправка — отдельным шагом.</div>${drafts.map((d) => draftHtml(j, d)).join("")}` : "");
    const task = j.task_ref ? findTask(keyOfRef(j.task_ref)) : null;
    const camps = liveCampaigns(j);
    const acts = !OPEN(j) ? `<button class="tbtn" data-agstatus="working">${I("undo")}Вернуть в работу</button>`
      : `${j.status === "paused" ? `<button class="tbtn" data-agstatus="working">${I("play")}Продолжить</button>` : `<button class="tbtn" data-agstatus="paused">${I("pause")}Пауза</button>`}
        <button class="tbtn ok" data-agstatus="done">${I("check")}Готово</button>`;
    l.innerHTML = `<div class="mscrim" data-act="close-layer"></div>
      <div class="tmodal ag-modal" role="dialog" aria-modal="true" aria-label="Поручение агенту">
        <header class="tm-h"><span class="crumb">${I("bot")}<span>Агенты</span><span class="sl">/</span><span>${esc(nameOf(j.agent))}</span></span><span class="sp"></span>
          <button class="ib" data-act="close-layer" aria-label="Закрыть" title="Закрыть (Esc)">${I("x")}</button></header>
        <div class="tm-body"><div class="tm-main">
          <div class="tm-title">${av(a)}<h2>${esc(j.title)}</h2></div>
          ${j.goal ? `<div class="tm-desc"><div><span class="ag-k">Результат</span>${esc(j.goal)}</div></div>` : ""}
          ${j.waiting || asks.length || drafts.length ? sec("hourglass", "Ждёт тебя", j.waiting || "", waitBody || `<div class="tm-none">Ничего не ждёт.</div>`) : ""}
          ${j.criteria.length ? sec("target", "Готово, когда", 0, `<ul class="ag-crit">${j.criteria.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`) : ""}
          ${j.steps.length ? sec("listc", "Шаги", `${j.steps.filter((s) => s.done).length}/${j.steps.length}`, `<ol class="tm-steps">${j.steps.map((s) => `<li class="${s.done ? "dn" : ""}"><span class="cb p4 ro${s.done ? " on" : ""}">${I("check")}</span><span>${esc(s.t)}</span></li>`).join("")}</ol>`) : ""}
          ${j.findings.length ? sec("search", "Что найдено", j.findings.length, `<div class="ag-find">${j.findings.map((f) => `<div><span>${esc(dt(f.at))}</span>${esc(f.text)}</div>`).join("")}</div>`) : ""}
          ${camps ? sec("chart", "Сейчас у " + esc(nameOf(j.agent)), 0, camps) : ""}
          ${sec("clock", "Журнал", j.log.length, j.log.length ? `<div class="tm-hist">${j.log.map((x) => `<div><span>${esc(dt(x.at))}</span><b>${esc(x.who)}:</b> ${esc(x.text)}</div>`).join("")}</div>` : `<div class="tm-none">Пусто.</div>`)}
          <form class="cform" id="ag-note"><span class="ps-av sm" style="background:#5F6368">VK</span><div class="cf-w">
            <textarea id="ag-note-in" rows="2" maxlength="2000" placeholder="Комментарий агенту — уточнение, мысль, следующий шаг" aria-label="Комментарий"></textarea>
            <div class="cf-b"><span class="g">Ctrl/⌘ + Enter</span><button class="btn2 red">Комментировать</button></div></div></form>
        </div>
        <aside class="tm-side">
          ${field("Агент", `<span class="pv">${I("bot")}${esc(nameOf(j.agent))}</span>`)}
          ${field("Статус", pill(sk, sl))}
          ${j.task_ref ? field("Задача", task ? `<button class="lchip" data-agtask="${esc(keyOfRef(j.task_ref))}">${I("inbox")}${esc(j.task_ref.slice(1))} · открыть</button>`
            : `<span class="pv g">${esc(j.task_ref.slice(1))}${j.task_title ? " · " + esc(j.task_title) : ""}${j.task_ref[0] === "w" ? " — не на столе (закрыта или чужая)" : ""}</span>`) : ""}
          ${j.data_at ? field("Данные на", `<span class="pv">${esc(dt(j.data_at))}</span>`) : ""}
          ${j.rules || a?.rules ? field("Правила", `<span class="pv ag-rules">${esc(j.rules || a.rules)}</span>`) : ""}
          ${a?.channels?.length ? field("Каналы", a.channels.map((c) => `<span class="lchip">${esc(c)}</span>`).join("")) : ""}
          <div class="tm-acts">${acts}</div>
        </aside></div></div>`;
    if (quiet && keep) l.querySelector(".tm-main").scrollTop = keep;
    wire(j);
  }
  function wire(j) {
    const f = document.getElementById("ag-note"), ta = document.getElementById("ag-note-in");
    if (f) {
      ta.onkeydown = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); f.requestSubmit(); } };
      f.onsubmit = (e) => { e.preventDefault(); const t = ta.value.trim(); if (t) act(j, { op: "note", text: t }, "Комментарий сохранён", () => { const x = document.getElementById("ag-note-in"); if (x) x.value = t; }); };
    }
    for (const form of document.querySelectorAll("form[data-agask],form[data-agrework]")) {
      form.onsubmit = (e) => {
        e.preventDefault();
        const t = form.querySelector("textarea").value.trim();
        if (form.dataset.agask) { if (t) act(j, { op: "ask", ask_id: form.dataset.agask, answer: t }, "Ответ записан"); }
        else act(j, { op: "draft", draft_id: form.dataset.agrework, decision: "rework", note: t || null }, "Отмечено: переделать");
      };
    }
  }
  async function act(j, body, ok, onFail) {
    if (st.busy) return;
    st.busy = true;
    try {
      const r = await api("owner-app-data", { action: "agent_job", id: j.id, ...body });
      const i = st.data.jobs.findIndex((x) => x.id === j.id); if (i >= 0) st.data.jobs[i] = r.job;
      st.rework = null; toast(ok);
    } catch (e) {
      toast(e.message === "conflict" ? "Поручение только что изменилось — обновил, повтори" : errText(e));
      onFail?.();
      if (e.message === "conflict") { st.busy = false; await load(true); return; }
    } finally { st.busy = false; }
    renderJob(true); onChange();
  }

  /** Статус поручения из окна задачи 9a (карточка «j:…» Накопителя): Готово / Пауза / Продолжить / Вернуть в работу — как кнопки окна агента. */
  function setStatus(id, status) {
    const j = st.data?.jobs?.find((x) => x.id === id); if (!j) return Promise.resolve();
    st.open = null; // окно агента не открыто: act не перерисует слой поверх окна задачи
    return act(j, { op: "status", status }, { working: "Поручение в работе", paused: "Поручение на паузе", done: "Поручение готово" }[status] || "Готово");
  }

  // ── «Поручить агенту» из карточки задачи ──
  function openPicker(key) {
    const t = findTask(key), ref = taskRefOf(key), l = document.getElementById("layer");
    if (!t || !ref || !l) return;
    const ex = jobForTask(key); if (ex) { openJob(ex.id); return; }
    const list = (st.data?.agents || []).filter((a) => a.assignable && a.status !== "paused");
    st.pick = { key, ref, title: t.title, goal: t.desc || null };
    l.innerHTML = `<div class="scrim" data-act="close-layer"></div>
      <div class="sheet rolesheet ag-pick" role="dialog" aria-label="Поручить агенту"><div class="sheet-h"><h2>Поручить агенту</h2><button class="ib" data-act="close-layer" aria-label="Закрыть">${I("x")}</button></div>
      <div class="sheet-b"><div class="sub">${titleHtml(t.title, { I, esc })}</div><div class="opts">
      ${list.map((a) => `<button class="opt" data-agpick="${esc(a.key)}">${av(a)}<span class="ag-po"><b>${esc(a.name)}</b><small>${esc(a.role)}</small></span></button>`).join("")
        || `<div class="tm-none">${st.data?.connected ? "Нет агентов, которым можно поручить." : "Раздел «Агенты» ещё не загрузился."}</div>`}</div>
      <div class="sub">Агент берёт поручение в работу; письма и сообщения — только черновиками на твоё «ок».</div></div></div>`;
  }
  async function assign(agentKey) {
    const p = st.pick; if (!p || st.busy) return;
    st.busy = true;
    try {
      const r = await api("owner-app-data", { action: "agent_assign", agent: agentKey, task_ref: p.ref, title: p.title, goal: p.goal });
      st.pick = null;
      if (st.data?.connected && !st.data.jobs.some((j) => j.id === r.job.id)) st.data.jobs.unshift(r.job);
      toast(r.exists ? "Уже поручено: " + nameOf(agentKey) : "Поручено: " + nameOf(agentKey));
      st.busy = false; onChange(); openJob(r.job.id);
    } catch (e) { st.busy = false; toast(e.message === "not_deployed" ? "Раздел «Агенты» ещё не создан в базе" : errText(e)); }
  }

  /** Клик; true — обработан. */
  function click(t) {
    const d = t.dataset;
    if (cabClick(t)) return true;
    if (d.agcard) { openCard(d.agcard); return true; }
    if (d.agowner) { openOwnerPick(d.agowner); return true; }
    if (d.agnew !== undefined) { openForm(); return true; }
    if (d.agownnew !== undefined) { const nm = document.getElementById("ag-new-name"), rl = document.getElementById("ag-new-role"); if (st.form && nm) { st.form.name = nm.value; st.form.role = rl.value; } openOwnerPick(null); return true; }
    if (d.agpos && st.own) {
      if (st.own.key) { t.disabled = true; setOwner(st.own.key, d.agpos); }
      else { st.form.position = d.agpos; st.own = null; renderForm(); }
      return true;
    }
    if (d.agjob) { openJob(+d.agjob); return true; }
    if (d.agassign) { openPicker(d.agassign); return true; }
    if (d.agpick) { t.disabled = true; assign(d.agpick); return true; }
    if (d.agtask) { st.open = null; openTask(d.agtask); return true; }
    const j = job(); if (!j) return false;
    if (d.agdraft) { const [id, dec] = d.agdraft.split(":"); t.disabled = true; act(j, { op: "draft", draft_id: id, decision: dec }, dec === "approve" ? "Отмечено «подходит» — ничего не отправлено" : "Отмечено: не надо"); return true; }
    if (d.agrw) { st.rework = d.agrw; renderJob(true); document.querySelector(`form[data-agrework="${d.agrw}"] textarea`)?.focus(); return true; }
    if (d.agrwcancel !== undefined) { st.rework = null; renderJob(true); return true; }
    if (d.agstatus) { t.disabled = true; act(j, { op: "status", status: d.agstatus }, { working: "Поручение в работе", paused: "Поручение на паузе", done: "Поручение готово" }[d.agstatus] || "Готово"); return true; }
    return false;
  }
  /** Для «Пункта управления»: агенты и сколько у каждого ждёт владельца; нет связи — null. */
  const list = () => (st.data?.connected ? st.data.agents.map((a) => ({ key: a.key, name: a.name, waiting: jobsOf(st.data, a.key).filter(OPEN).reduce((s, j) => s + (j.waiting || 0), 0) })) : null);
  return {
    load, list, pending, jobForTask, labelFor, nameOf, click, openPicker, openCard, openJob, setStatus,
    screen, bind, route, setRoute, onKey,
    /** Поручения агентам для Накопителя (app/nakopitel.js): все, с «waiting»; null — раздел не ответил. */
    jobs: () => (st.data?.connected ? st.data.jobs : null),
    /** Закрыть слой. Выбор человека для нового агента возвращает к форме — введённое не теряется; true — слой снова открыт. */
    close: () => {
      if (st.own && !st.own.key && st.form) { st.own = null; return renderForm(), true; }
      st.open = null; st.pick = null; st.rework = null; st.own = null; st.form = null;
      return false;
    },
    isOpen: () => !!st.open,
  };
}
