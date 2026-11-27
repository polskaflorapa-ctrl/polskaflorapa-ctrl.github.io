// «Записи» CEOroom (03.11, навык Летописца): записи с iPhone, которые пришли сами (Just Press Record → ярлык → облако → расшифровка).
// Экран — простой список (строка 56 px: название, когда, минуты или состояние) и итог одной записи (итог, поручения-предложения
// с кнопкой «В накопитель», расшифровка свёрнута). Сверху — красная строка, если поток сломан (та же строка — над Накопителем).
// Адрес: «#rec» — список, «#rec/<id>» — итог записи. Данные — owner-app-data recordings / recording / rec_take / rec_retry.
// Разметка без DOM — recScreen / recAlarm (тесты tests/records_test.ts), вид — app/records.css (токены --rc-* трёх тем).

export const REC_ICONS = {
  wave: '<path d="M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2"/>',
  tri: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  ok: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  loader: '<path d="M12 2v4"/><path d="m16.2 7.8 2.9-2.9"/><path d="M18 12h4"/><path d="m16.2 16.2 2.9 2.9"/><path d="M12 18v4"/><path d="m4.9 19.1 2.9-2.9"/><path d="M2 12h4"/><path d="m4.9 4.9 2.9 2.9"/>',
  phone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  inboxin: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
};

const ROW_IC = { done: "ok", failed: "tri" };
/** Когда — коротко: сегодня «14:22», иначе «03.11». */
export function shortWhen(iso, now = Date.now()) {
  if (!iso || isNaN(Date.parse(iso))) return "";
  const f = (t, o) => new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Warsaw", ...o }).format(new Date(t));
  const day = { day: "2-digit", month: "2-digit" };
  return f(iso, day) === f(now, day) ? f(iso, { hour: "2-digit", minute: "2-digit" }) : f(iso, day);
}
/** Две метки строки: когда (коротко) + минуты (готово) или одно слово состояния. */
export function rowLabels(it, now = Date.now()) {
  return [shortWhen(it.at, now) || it.when || "", it.status === "done" ? (it.min ? `${it.min} мин` : "") : it.state || ""].filter(Boolean).slice(0, 2);
}

/** Красная строка (поломка) — для экрана «Записи» и над Накопителем. Не сломано — "". */
export function recAlarm(data, { I, esc, go = true }) {
  const h = data?.connected ? data.health : null;
  if (!h || h.level !== "broken") return "";
  return `<p class="rc-bad" role="alert" data-dr="text">${I("tri")}<span>${esc(h.line)}</span>${go ? `<button class="rc-btn ghost" data-go="rec" data-dr="btn">Открыть</button>` : ""}</p>`;
}

function listHtml(data, { I, esc }) {
  if (!data) return `<p class="rc-note" data-dr="text">Загружаю записи…</p>`;
  if (!data.connected) {
    return `<p class="rc-note" data-dr="text">${data.error === "not_deployed" ? "Записи ещё не включены. Включится после выкладки." : "Записи сейчас не загрузились. Обновлю сам."}</p>`;
  }
  const h = data.health || {};
  const top = recAlarm(data, { I, esc, go: false })
    + (h.level === "off" ? `<p class="rc-off" data-dr="text">${I("phone")}<span>${esc(h.line)}. Шаги — в инструкции для iPhone.</span></p>` : "");
  if (!data.items.length) return top + `<p class="rc-note" data-dr="text">Пусто. Запиши в Just Press Record — запись придёт сама.</p>`;
  const rows = data.items.map((it) => {
    const ic = ROW_IC[it.status] || "loader";
    return `<button class="rc-row st-${esc(it.status)}" data-rec="${it.id}" data-dr="row" aria-label="${esc(it.title)}">
      <span class="rc-ic" aria-hidden="true">${I(ic === "ok" ? "wave" : ic)}</span><span class="rc-t" data-dr="row-title">${esc(it.title)}</span>
      ${rowLabels(it).map((l) => `<span class="rc-l" data-dr="label">${esc(l)}</span>`).join("")}</button>`;
  }).join("");
  return top + `<div class="rc-list" data-dr="card">${rows}</div>`;
}

function oneHtml(one, { I, esc, busy }) {
  if (!one) return `<p class="rc-note" data-dr="text">Загружаю запись…</p>`;
  if (one.loadError) return `<p class="rc-note" data-dr="text">Запись не загрузилась. Обнови экран через минуту.</p>`;
  const meta = [one.when, one.min ? `${one.min} мин` : "", one.about?.name || ""].filter(Boolean);
  const bad = one.status === "failed"
    ? `<p class="rc-bad" role="alert" data-dr="text">${I("tri")}<span>Не расшифровалась: ${esc(one.error || "сбой")}</span><button class="rc-btn ghost" data-rc="retry" data-dr="btn"${busy ? " disabled" : ""}>Повторить</button></p>` : "";
  const wait = one.status !== "done" && one.status !== "failed" ? `<p class="rc-note" data-dr="text">Обрабатываю: ${esc(one.state)}. Обновлю сам.</p>` : "";
  const sum = one.summary ? `<section class="rc-card rc-sum"><h2 data-dr="section">Итог</h2><div class="rc-body" data-dr="body">${esc(one.summary)}</div></section>` : "";
  const props = one.proposals?.length ? `<section class="rc-card rc-props"><h2 data-dr="section">Поручения</h2>
    ${one.proposals.map((p) => `<div class="rc-p"><div class="rc-pt"><span data-dr="text">${esc((p.who && p.who !== "Владимир" ? p.who + ": " : "") + p.text)}</span></div>
      ${p.work_id ? `<span class="rc-done" data-dr="label">${I("ok")}В накопителе</span>`
        : `<button class="rc-btn" data-rctake="${p.n}" data-dr="btn"${busy === "t" + p.n ? " disabled" : ""}>${I("inboxin")}${busy === "t" + p.n ? "Добавляю" : "В накопитель"}</button>`}</div>`).join("")}</section>` : "";
  const tr = one.transcript ? `<details class="rc-card rc-tr"><summary data-dr="section">Расшифровка</summary><div class="rc-body" data-dr="body">${esc(one.transcript)}</div></details>` : "";
  return `<h1 class="rc-h" data-dr="focus-title">${esc(one.title)}</h1>${meta.length ? `<p class="rc-meta">${meta.map((m) => `<span data-dr="label">${esc(m)}</span>`).join("")}</p>` : ""}${bad}${wait}${sum}${props}${tr}`;
}

/** Подпись в шапке: «на связи 18:41» (сегодня) / «на связи 02.11» — до 3 слов. */
export function onAir(iso, now = Date.now()) {
  const f = (t, o) => new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Warsaw", ...o }).format(new Date(t));
  const day = { day: "2-digit", month: "2-digit" };
  return "на связи " + (f(iso, day) === f(now, day) ? f(iso, { hour: "2-digit", minute: "2-digit" }) : f(iso, day));
}

/** Экран целиком. st: { data, open, one, busy } */
export function recScreen(st, { I, esc }) {
  const h = st.data?.connected ? st.data.health : null;
  const sub = h && h.level === "ok" && h.since ? `<span class="rc-sub" data-dr="caption">${esc(onAir(h.since))}</span>` : "";
  const body = st.open
    ? `<button class="rc-back" data-rc="back" data-dr="btn" aria-label="Назад к записям">${I("back")}<span>Записи</span></button>${oneHtml(st.one, { I, esc, busy: st.busy })}`
    : `<header class="rc-top"><h1 data-dr="title">Записи</h1>${sub}</header>${listHtml(st.data, { I, esc })}`;
  return `<div class="vrc"><div class="rc-w">${body}</div></div>`;
}

export function createRecords({ api, I, esc, toast, errText, onChange, isOpen }) {
  const st = { data: null, at: 0, open: null, one: null, busy: null, timer: 0 };
  async function load(fresh = false) {
    if (!fresh && st.data && Date.now() - st.at < 60_000) return;
    st.at = Date.now();
    try { const j = await api("owner-app-data", { action: "recordings" }); st.data = j?.recordings || { connected: false, error: "нет данных" }; }
    catch (e) { if (e?.message === "no_session") return; st.data = { connected: false, error: errText(e) }; }
    onChange();
    poll();
  }
  /** Пока экран открыт и что-то в работе — обновлять раз в 20 с. */
  function poll() {
    clearTimeout(st.timer);
    const busy = st.data?.items?.some((i) => !["done", "failed"].includes(i.status)) || (st.one && !["done", "failed"].includes(st.one.status));
    if (busy && isOpen()) st.timer = setTimeout(() => { load(true); if (st.open) openOne(st.open, true); }, 20_000);
  }
  async function openOne(id, quiet = false) {
    st.open = String(id);
    if (!quiet) { st.one = null; onChange(); }
    try { const j = await api("owner-app-data", { action: "recording", id: Number(id) }); st.one = j.recording; }
    catch (e) { if (e?.message === "no_session") return; st.one = { loadError: errText(e) }; }
    onChange();
    poll();
  }
  async function take(n) {
    if (!st.one || st.busy) return;
    st.busy = "t" + n; onChange();
    try {
      const j = await api("owner-app-data", { action: "rec_take", id: st.one.id, n });
      const p = st.one.proposals.find((x) => x.n === n); if (p) p.work_id = j.task?.id || true;
      toast(j.created === false ? "Уже в накопителе" : "Добавил в накопитель");
    } catch (e) { toast(errText(e)); }
    st.busy = null; onChange();
  }
  async function retry() {
    if (!st.one || st.busy) return;
    st.busy = "r"; onChange();
    try { await api("owner-app-data", { action: "rec_retry", id: st.one.id }); toast("Запись снова в очереди"); await openOne(st.one.id, true); }
    catch (e) { toast(errText(e)); }
    st.busy = null; load(true);
  }
  /** Клик; true — обработан. */
  function click(t) {
    const d = t?.dataset || {};
    if (d.rec) { openOne(d.rec); return true; }
    if (d.rc === "back") { st.open = null; st.one = null; onChange(); load(true); return true; }
    if (d.rc === "retry") { retry(); return true; }
    if (d.rctake) { take(Number(d.rctake)); return true; }
    return false;
  }
  return {
    load, click,
    screen: () => recScreen(st, { I, esc }),
    /** Красная строка над Накопителем. */
    boardHtml: () => recAlarm(st.data, { I, esc }),
    route: () => st.open || "",
    setRoute: (sub) => { if (sub && /^\d{1,12}$/.test(sub)) openOne(sub); else { st.open = null; st.one = null; } },
  };
}
