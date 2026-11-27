// Раздел «Безопасность» CEOroom: что сменить и какие ключи где лежат. ЗНАЧЕНИЙ СЕКРЕТОВ ЗДЕСЬ НЕТ — только имена и отметки.
//   · «Сменить пароль» — задачи, у которых заголовок начинается с «Безопасность:» (рабочий накопитель owner_tasks и личные);
//     карточки и кнопки «В работу / Готово» — те же, что на доске (cardHtml и обработчики app.js).
//   · «Ключи и доступы» — реестр owner_secrets_registry (supabase/private/012_security.sql) ← owner-app-data action "security":
//     что, для какой системы, где хранится, когда добавлен, когда менять, статус (работает / не подключён / нужно сменить).
//     «Сменил» → action "security_mark" { key }: дата смены = сегодня, статус «работает». Только отметка.
// Вёрстка — app/security.css (дизайн C, токены styles.css, иконки Lucide).

export const SEC_ICONS = {
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  key: '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  laptop: '<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>',
  db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
};

const PREFIX = /^\s*Безопасность\s*:/i;
/** Задача безопасности: заголовок начинается с «Безопасность:». */
export const isSecurityTask = (t) => PREFIX.test(String(t?.title || ""));

export const STORAGE_L = {
  mac_keychain: ["laptop", "Связка ключей Mac"], private_secret: ["db", "Секрет Supabase · приватный"],
  private_vault: ["lock", "Vault · приватный"], work_secret: ["db", "Секрет Supabase · рабочий"],
};
export const STATUS_L = { ok: ["ok", "работает"], off: ["warn", "не подключён"], rotate: ["crit", "нужно сменить"] };
const dmy = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : "—");
/** «Когда менять»: сейчас / до даты / при утечке; не подключён — «—». */
export const whenRotate = (k) => (k.status === "rotate" ? "сейчас" : k.status === "off" ? "—" : k.next_rotate ? "до " + dmy(k.next_rotate) : "при утечке");
/** Сводка: сколько нужно сменить / не подключено / работает. */
export const secCounts = (keys) => ({
  rotate: keys.filter((k) => k.status === "rotate").length, off: keys.filter((k) => k.status === "off").length, ok: keys.filter((k) => k.status === "ok").length,
});

/** Загрузить реестр. → { connected, at?, keys, error? } */
export async function loadSecurity(api) {
  const j = await api("owner-app-data", { action: "security" });
  const s = j?.security || {};
  return s.connected ? { connected: true, at: s.at || null, keys: Array.isArray(s.keys) ? s.keys : [] } : { connected: false, error: s.error || "нет данных", keys: [] };
}

export function createSecurity({ api, I, esc, toast, errText, onChange }) {
  const st = { data: null, err: null, at: 0, arm: null, armT: 0, busy: null };
  async function load(fresh = false) {
    if (!fresh && st.data && Date.now() - st.at < 60_000) return;
    st.at = Date.now();
    try { st.data = await loadSecurity(api); st.err = null; } catch (e) { if (e.message === "no_session") return; st.err = errText(e); }
    onChange();
  }
  const pending = () => (st.data?.connected ? secCounts(st.data.keys).rotate : 0);

  function keyRow(k) {
    const [pk, pl] = STATUS_L[k.status] || STATUS_L.ok;
    const where = k.storage.map((s) => { const [ic, l] = STORAGE_L[s] || ["db", s]; return `<span class="sk-chip">${I(ic)}${esc(l)}</span>`; }).join("");
    const note = k.note || (k.status === "off" && k.present === false ? "секрет не задан в приватном проекте" : "");
    const armed = st.arm === k.key && Date.now() - st.armT < 5000;
    const act = k.status === "off" ? "" : `<button class="obtn${armed ? " pri" : ""}" data-secmark="${esc(k.key)}" ${st.busy === k.key ? "disabled" : ""}>${I("check")}${armed ? "Точно сменил?" : "Сменил"}</button>`;
    return `<article class="sk st-${esc(k.status)}">
      <div class="sk-what">${I(k.storage.length === 1 && k.storage[0] === "mac_keychain" && !k.env_name ? "lock" : "key")}<div><b>${esc(k.title)}</b><code>${esc(k.key)}</code><small>${esc(k.purpose)}</small></div></div>
      <div class="sk-sys"><span class="sk-l">Система</span>${esc(k.system)}</div>
      <div class="sk-where"><span class="sk-l">Где хранится</span><span class="sk-chips">${where}</span>${k.refs ? `<small>${esc(k.refs)}</small>` : ""}</div>
      <div class="sk-dates"><span><span class="sk-l">Добавлен</span>${dmy(k.added_at)}</span><span class="${k.status === "rotate" ? "crit" : ""}"><span class="sk-l">Менять</span>${esc(whenRotate(k))}</span>${k.rotated_at ? `<span><span class="sk-l">Сменил</span>${dmy(k.rotated_at)}</span>` : ""}</div>
      <div class="sk-st"><span class="ui-pill ${pk}">${pl}</span>${note ? `<small>${esc(note)}</small>` : ""}</div>
      <div class="sk-act">${act}</div></article>`;
  }

  /** tasks — уже нормализованные задачи «Безопасность: …» (normTask), card(t) — карточка доски, hint(v, s) — подсказка app.js. */
  function view({ tasks, card, hint, work, loading, tasksErr }) {
    const d = st.data;
    const open = tasks.filter((t) => t.stage !== "done"), done = tasks.filter((t) => t.stage === "done");
    const tasksBody = loading ? `<div class="bempty"><span class="spin"></span> Загружаю задачи…</div>`
      : (tasksErr ? hint(tasksErr) : work && !work.connected ? hint("Основной накопитель сейчас не ответил", `Код: ${work.error || "нет данных"}. Нажми «Обновить» через минуту.`) : "")
        + (tasks.length ? [...open, ...done].map(card).join("") : `<div class="bempty">Задач «Безопасность: …» нет — менять сейчас нечего.</div>`);
    let keysBody, n = "";
    if (!d && !st.err) keysBody = `<div class="bempty"><span class="spin"></span> Загружаю реестр…</div>`;
    else if (st.err) keysBody = hint("Реестр ключей сейчас не загрузился", `${st.err} Нажми «Обновить» через минуту.`);
    else if (!d.connected) keysBody = hint(d.error === "not_deployed" ? "Реестр ключей ещё не создан" : "Реестр ключей не ответил",
      d.error === "not_deployed" ? "Нужен SQL supabase/private/012_security.sql в приватном проекте." : "Код: " + d.error);
    else {
      const c = secCounts(d.keys); n = d.keys.length;
      keysBody = `<div class="sk-sum">${c.rotate ? `<span class="ui-pill crit">${c.rotate} нужно сменить</span>` : ""}${c.off ? `<span class="ui-pill warn">${c.off} не подключено</span>` : ""}<span class="ui-pill ok">${c.ok} работает</span></div>
        <div class="sk-head desk-only"><span>Что</span><span>Система</span><span>Где хранится</span><span>Даты</span><span>Статус</span><span></span></div>
        ${d.keys.map(keyRow).join("") || `<div class="bempty">Реестр пуст.</div>`}`;
    }
    return `<section class="view"><div class="bwrap sec-wrap"><div class="sec-scroll" data-scroll="sec">
      <div class="bhead">${I("shield")}<h2>Безопасность</h2><span class="sub">пароли и ключи · значений здесь нет, только где лежат и когда менять</span></div>
      <section class="sec-block"><header class="bcol-h">${I("lock")}<h3>Сменить пароль</h3><span class="n">${open.length}</span><span class="s">задачи «Безопасность: …»</span></header>
        <div class="sec-tasks">${tasksBody}</div></section>
      <section class="sec-block"><header class="bcol-h">${I("key")}<h3>Ключи и доступы</h3><span class="n">${n}</span><span class="s">${d?.at ? "на " + new Date(d.at).toLocaleTimeString("ru-RU", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }) : ""}</span></header>
        <div class="sec-keys">${keysBody}</div></section>
    </div></div></section>`;
  }

  async function mark(key) {
    const k = st.data?.keys?.find((x) => x.key === key); if (!k) return;
    st.busy = key; st.arm = null; onChange();
    try {
      await api("owner-app-data", { action: "security_mark", key });
      toast("Отметил: " + k.title + " — сменён сегодня");
      st.busy = null; await load(true);
    } catch (e) { st.busy = null; toast(errText(e)); onChange(); }
  }
  /** Клик внутри раздела; true — обработан. «Сменил» — в два нажатия (второе в течение 5 с). */
  function click(el) {
    const key = el.dataset?.secmark; if (!key) return false;
    if (st.arm === key && Date.now() - st.armT < 5000) mark(key);
    else { st.arm = key; st.armT = Date.now(); onChange(); setTimeout(() => { if (st.arm === key && Date.now() - st.armT >= 5000) { st.arm = null; onChange(); } }, 5100); }
    return true;
  }
  return { load, view, click, pending };
}
