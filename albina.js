// «Альбина» — ассистент закупок, как в ERP (polska-flora-estimator app/asst.js + css/asst.css), вид дизайна C.
// Блок «Закупки» на доске: по каждому запросу — отправлено / ответили / новых / лучшая цена. Нажатие → окно: «Картина от Альбины»
// с кнопками решения, воронка, новые ответы, сравнение и лучшее предложение, «Кому пишем» + письмо + «Отправить», «Ждём ответа»
// + «Напомнить», без email; справа — чат с Альбиной по этой закупке (помнит закупку и разговор, ищет в интернете).
// Кнопки только ставят письма в очередь (как в ERP: отправляет скрипт Google из Gmail владельца). Денег нет: ни оплат, ни заказов.
// Данные: owner-app-data action "albina" (витрина owner-feed op "asst"), действия — "albina_act" (op "asst_act"). Пока витрины нет —
// ДЕМО (те же примеры, что в ERP), ничего не отправляется.
// Ничего из Альбины не теряется (владелец 29.10): все закупки (и закрытые), «Все контрагенты» — каждая фирма, кому писали и кто ответил,
// «Переписка» — вся цепочка с фирмой с текстами писем; на каждой цепочке — из какого ящика она идёт (у Альбины — Gmail владельца;
// ответ уходит из того же ящика). Под ответами чата — «В сравнение» и «Письмо», как в ERP.

const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? few : many; };
const zl = (n) => (n == null ? "—" : Math.round(Number(n)).toLocaleString("pl-PL") + " zł");
const day = (iso) => { const d = new Date(iso); return d.getDate() + "." + String(d.getMonth() + 1).padStart(2, "0"); };
const when = (iso) => (iso ? new Date(iso).toLocaleString("ru-RU", { timeZone: "Europe/Warsaw", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const gmail = (t) => "https://mail.google.com/mail/u/0/#all/" + encodeURIComponent(t);
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : null);
// ящики: у Альбины все цепочки — Gmail владельца (её скрипт Google); kontakt@ — ящик Светланы (этап 3). Какой главный — решит владелец.
export const MAILBOX = { gmail: { t: "Gmail", addr: "owner@example.com" }, kontakt: { t: "kontakt@", addr: "kontakt@florakovalev.com" } };
const boxOf = (x) => MAILBOX[x?.mailbox] || MAILBOX.gmail;
const FIRM_ST = { found: "найдена", approved: "в очереди", sent: "отправлено", replied: "ответили", offer: "предложение", refused: "отказ", no_email: "без email", skipped: "пропущена" };

// рабочие дни (пн–пт) строго между днём отправки и днём d — как asst_workdays_since в ERP
const midnight = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
// живые данные витрины (не ДЕМО) — для окна поручения в «Агентах» (app/agents.js): цифры миссий Альбины
let LIVE = null;
export const albinaLive = () => LIVE;
export function workdaysBetween(fromIso, to) {
  let n = 0; const d = midnight(fromIso), end = midnight(to);
  for (d.setDate(d.getDate() + 1); d < end; d.setDate(d.getDate() + 1)) if (d.getDay() % 6 !== 0) n++;
  return n;
}
const remindFrom = (fromIso) => { const d = midnight(fromIso); do d.setDate(d.getDate() + 1); while (workdaysBetween(fromIso, d) < 2); return d; };
const canRemind = (f) => f.status === "sent" && f.sent_at && !f.last_reply_at && !f.remind_approved_at && f.email && workdaysBetween(f.sent_at, new Date()) >= 2;

// письма по фирме: туда / обратно / последнее — из общей ленты витрины (без текста)
export function letterCount(cid, D) {
  const out = {};
  for (const m of D.messages || []) {
    if (m.campaign_id !== cid) continue;
    const x = (out[m.firm_id] = out[m.firm_id] || { out: 0, in: 0, last: null, files: 0 });
    x[m.direction === "in" ? "in" : "out"]++; x.files += m.n_files || 0;
    if (m.at && (!x.last || m.at > x.last)) x.last = m.at;
  }
  return out;
}
export function stats(c, D) {
  const fs = D.firms.filter((f) => f.campaign_id === c.id), last = {};
  for (const o of D.offers) if (o.campaign_id === c.id) last[o.firm_id] = o; // последняя оферта фирмы
  const by = (fn) => fs.filter(fn), offers = Object.values(last);
  const fit = offers.filter((o) => o.fits === true && o.price_pln != null).sort((a, b) => a.price_pln - b.price_pln);
  const maybe = offers.filter((o) => o.fits == null && o.price_pln != null).sort((a, b) => a.price_pln - b.price_pln);
  return {
    firms: fs, last, offers, fit, best: fit[0] || maybe[0] || null,
    sent: by((f) => f.sent_at), replied: by((f) => f.last_reply_at),
    fresh: by((f) => f.last_reply_at && (!f.seen_at || Date.parse(f.seen_at) < Date.parse(f.last_reply_at))),
    refused: by((f) => f.status === "refused"), waiting: by((f) => f.sent_at && !f.last_reply_at),
    noMail: by((f) => f.status === "no_email"), draft: by((f) => f.status === "found" && f.email), queued: by((f) => f.status === "approved"),
    remind: by(canRemind), inFile: offers.filter((o) => o.price_pln == null && (o.attachments || []).length && o.fits !== false),
    letters: letterCount(c.id, D),
  };
}

// ДЕМО — пока витрина «Альбины» не выложена (те же примеры, что в ERP asst.js, без адресов и текстов писем)
function demo() {
  const gps = "demo-gps", ty = "demo-auto", firms = [], offers = []; let n = 0;
  const add = (cid, name, city, st, sent, extra = {}) => { const f = { id: "f" + ++n, campaign_id: cid, name, city: city || "", email: st === "no_email" ? null : "…", status: st, sent_at: sent, thread_id: null, ...extra }; firms.push(f); return f; };
  ["PanGPS", "Sklep Hadron"].forEach((x) => add(gps, x, "", "sent", "2026-10-01T10:38:00Z"));
  ["TrackGPS", "Tel-Inf", "Flotman", "NaviFleet", "SerwisFox", "Elcar", "ASnet GPS", "Gipsi", "Nawigato", "Bemex", "BSS24", "PetroVision", "FM Solutions"].forEach((x) => add(gps, x, "", "sent", "2026-10-02T09:44:00Z"));
  const z = add(gps, "Фирма-пример 2", "Город", "refused", "2026-10-02T09:44:00Z", { last_reply_at: "2026-10-02T09:55:27Z" });
  offers.push({ id: "o1", campaign_id: gps, firm_id: z.id, price_pln: null, fits: false, fit_note: "не передают данные во внешние системы", summary_ru: "Отказ: не передают данные во внешние системы.", attachments: [] });
  add(gps, "Фирма-пример", "Город", "no_email", null, { phone: "000 000 000", note: "только телефон" });
  add(gps, "Teltonika Polska", "", "no_email", null, { note: "только форма на сайте" });
  ["Салон 1", "Салон 2", "Салон 3", "Салон 4", "Салон 5", "Салон 6", "Салон 7", "Салон 8"].forEach((x) => add(ty, x, "", "sent", "2026-10-02T10:14:00Z"));
  const r = add(ty, "Салон 9", "Город", "offer", null, { last_reply_at: "2026-10-01T12:10:53Z", seen_at: "2026-10-02T12:00:00Z" });
  offers.push({ id: "o2", campaign_id: ty, firm_id: r.id, price_text: "во вложении", price_pln: null, fits: null, summary_ru: "Прислали 4 оферты во вложении.", attachments: [{ name: "oferta.pdf" }] });
  return {
    demo: true, firms, offers, cards: [], messages: [], campaigns: [
      { id: gps, title: "GPS-трекеры для служебных машин", status: "active", goal: "FMC150 + CAN для служебных машин, данные на наш сервер или API, скрытый монтаж.", chips: ["FMC150 + CAN", "наш сервер / API", "скрытый монтаж"], subject: "", body: "" },
      { id: ty, title: "Авто для офиса (пример)", status: "active", goal: "Одна машина, из наличия.", chips: ["1 шт."], subject: "", body: "" },
    ],
  };
}

export function createAlbina({ api, I, esc, toast, closeLayer, onChange }) {
  const A = { D: null, err: null, open: null, chat: {}, box: null, thread: null, threads: {}, all: false };
  const chip = (cls, t) => `<span class="as-chip ${cls}">${esc(t)}</span>`;
  const firmOf = (id) => A.D.firms.find((f) => f.id === id) || null;

  async function load() {
    try {
      const j = await api("owner-app-data", { action: "albina" });
      const a = j.albina || {};
      A.D = a.connected ? { demo: false, campaigns: a.campaigns || [], firms: a.firms || [], offers: a.offers || [], messages: a.messages || [], cards: a.cards || [] } : demo();
      A.err = null;
      LIVE = A.D.demo ? null : A.D;
    } catch (e) { if (e.message === "no_session") return; A.D = A.D || demo(); A.err = e.message; }
    onChange();
    if (A.open) render(true);
  }

  // ── блок «Закупки» на доске ──
  function campRow(c) {
    const s = stats(c, A.D), base = Math.max(1, s.sent.length);
    const st = c.status === "closed" ? chip("wait", "закрыта") : s.fresh.length ? chip("new", s.fresh.length + " " + plural(s.fresh.length, "новый", "новых", "новых"))
      : s.draft.length ? chip("warn", "ждёт «Отправить»") : s.queued.length ? chip("wait", "отправляется")
      : s.remind.length ? chip("warn", "можно напомнить") : chip("wait", "ждём");
    const price = s.best ? zl(s.best.price_pln) : s.inFile.length ? "PDF" : "—";
    const w = (n) => (n / base * 100).toFixed(2) + "%";
    const okN = s.offers.filter((o) => o.fits !== false).length;
    const bar = s.sent.length ? `<div class="as-bar" aria-hidden="true"><i class="r" style="width:${w(s.refused.length)}"></i><i class="o" style="width:${w(okN)}"></i><i class="i" style="width:${w(Math.max(0, s.replied.length - s.refused.length - okN))}"></i></div>` : "";
    const sub = [];
    if (s.best) sub.push("лучшее: " + (firmOf(s.best.firm_id)?.name || "?") + " — " + zl(s.best.price_pln));
    else if (s.inFile.length) sub.push(s.inFile.length + " " + plural(s.inFile.length, "оферта", "оферты", "оферт") + " с ценой во вложении");
    if (s.refused.length) sub.push(s.refused.length + " " + plural(s.refused.length, "отказ", "отказа", "отказов"));
    if (s.waiting.length) sub.push(s.waiting.length + " ждём");
    if (s.draft.length) sub.push(s.draft.length + " к отправке");
    const first = s.draft.length && !s.sent.length;
    return `<button class="as-camp" type="button" data-asc="${esc(c.id)}"><div class="as-camp-t"><b>${esc(c.title)}</b>${st}</div>
      <div class="as-nums"><div><b>${first ? s.draft.length : s.sent.length}</b><small>${first ? "к отправке" : "отправлено"}</small></div>
      <div><b>${s.replied.length}</b><small>ответили</small></div><div class="${s.fresh.length ? "hl" : ""}"><b>${s.fresh.length}</b><small>новых</small></div>
      <div><b>${esc(price)}</b><small>лучшая цена</small></div></div>${bar}${sub.length ? `<small class="as-sub">${esc(sub.join(" · "))}</small>` : ""}</button>`;
  }
  function tileHtml() {
    if (!A.D || !A.D.campaigns.length) return "";
    return `<section class="as-box" aria-label="Закупки"><div class="as-h">${I("tag")}<b>Закупки</b>${A.D.demo ? chip("warn", "ДЕМО") : ""}
      <span class="as-ai">${I("spark")}Альбина</span>${A.D.demo ? `<small class="as-dn">витрина рабочей системы ещё не подключена — примеры</small>` : ""}</div>
      <div class="as-row">${A.D.campaigns.map(campRow).join("")}</div></section>`;
  }

  // ── окно закупки ──
  function verdict(o) { return !o ? "" : o.fits === true ? chip("ok", "подходит") : o.fits === false ? chip("bad", "не подходит") : chip("wait", "неясно"); }
  function offerFacts(o) {
    if (!o) return "";
    const rows = [];
    if (o.price_pln != null || o.price_text) rows.push(["Цена", o.price_pln != null ? zl(o.price_pln) : o.price_text]);
    if (o.monthly_pln != null || o.monthly_text) rows.push(["В месяц", o.monthly_pln != null ? zl(o.monthly_pln) : o.monthly_text]);
    if (o.lead_time) rows.push(["Срок", o.lead_time]);
    if (o.conditions) rows.push(["Условия", o.conditions]);
    if (o.fit_note) rows.push(["Почему", o.fit_note]);
    if ((o.attachments || []).length) rows.push(["Вложения", o.attachments.map((a) => a.name).join(", ")]);
    return rows.length ? `<dl class="as-facts">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : "";
  }
  function recText(s) {
    const nm = (o) => firmOf(o.firm_id)?.name || "?";
    if (s.fit.length >= 2) { const [a, b] = s.fit; return `Лучшее сейчас: ${nm(a)} — ${zl(a.price_pln)}${a.lead_time ? ", " + a.lead_time : ""}. Следующее: ${nm(b)} — ${zl(b.price_pln)}, дороже на ${zl(b.price_pln - a.price_pln)}.`; }
    if (s.fit.length === 1) return `Пока одно подходящее: ${nm(s.fit[0])} — ${zl(s.fit[0].price_pln)}. Жду остальные ответы.`;
    let t = "Пока нет: нужно хотя бы одно подходящее предложение с ценой.";
    if (s.inFile.length) t += ` ${s.inFile.length} — цена во вложении, откройте письмо.`;
    return t;
  }
  function picture(k) {
    let lines = String(k.detail || "").split(/\n/).map((x) => x.trim()).filter(Boolean);
    const need = lines.find((x) => /^Нужно от (тебя|вас)/i.test(x));
    lines = lines.filter((x) => x !== need);
    const opts = k.options || [], open = k.status === "open" || k.status === "in_progress";
    const ans = !open && k.answer ? (opts.find((o) => o.k === k.answer) || {}).t || k.answer : "";
    return `<section class="as-pic"><div class="as-sec-h"><b>${I("spark")}Картина от Альбины</b><small>${esc(when(k.updated_at))}</small></div>
      <div class="as-pic-t">${esc(String(k.title || "").replace(/^\[[^\]]*\]\s*/, ""))}</div>
      ${lines.length ? `<ul>${lines.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      ${open && opts.length ? `<div class="as-need"><b>${esc(need || "Нужно от тебя: выбрать шаг")}</b><div class="as-btns">${opts.map((o, i) => `<button class="obtn${i ? "" : " pri"}" type="button" data-ascard="${esc(k.id)}" data-ask="${esc(o.k)}">${esc(o.t)}</button>`).join("")}</div></div>`
        : ans ? `<div class="as-need"><b>Твой ответ: ${esc(ans)}</b></div>` : ""}</section>`;
  }
  function body(c) {
    const s = stats(c, A.D), D = A.D;
    let h = `<div class="as-chips">${c.status === "draft" ? chip("warn", "черновик") : c.status === "closed" ? chip("wait", "закрыта") : chip("ok", "идёт")}${D.demo ? chip("warn", "ДЕМО") : ""}
      <span class="as-chip box" title="${esc(boxOf(c).addr)}">${I("mail")}ящик: ${esc(boxOf(c).t)}</span>${(c.chips || []).map((t) => chip("wait", t)).join("")}</div>`;
    if (c.goal) h += `<p class="as-goal">${esc(c.goal)}</p>`;
    const card = (D.cards || []).find((k) => k.ref && k.ref.id === c.id);
    if (card) h += picture(card);
    h += `<div class="as-funnel"><div><b>${s.firms.filter((f) => f.status !== "skipped").length}</b><small>нашли</small></div><div><b>${s.sent.length}</b><small>отправили</small></div>
      <div><b>${s.replied.length}</b><small>ответили</small></div><div><b>${s.offers.filter((o) => o.fits === true).length}</b><small>подходят</small></div></div>`;
    if (s.fresh.length) h += `<section class="as-sec"><div class="as-sec-h"><b>Новые ответы · ${s.fresh.length}</b></div>${s.fresh.map((f) => {
      const o = s.last[f.id];
      return `<div class="as-reply"><div class="as-reply-h"><div><b>${esc(f.name)}${f.city ? " · " + esc(f.city) : ""}</b><small>${esc(when(f.last_reply_at))}</small></div>${verdict(o)}</div>
        <p class="as-quote">${esc(o?.summary_ru || "Ответ ещё не разобран — открой письмо.")}</p>${offerFacts(o)}
        <div class="as-btns"><button class="obtn" type="button" data-asthread="${esc(f.id)}">${I("msgsq")}Переписка</button>${f.thread_id ? `<a class="obtn" href="${esc(gmail(f.thread_id))}" target="_blank" rel="noopener noreferrer">${I("link")}Открыть в Gmail</a>` : ""}<button class="obtn" type="button" data-asseen="${esc(f.id)}">${I("check")}Прочитано</button></div></div>`;
    }).join("")}</section>`;
    if (s.offers.length || s.sent.length) {
      const r = (o) => (o.fits === true ? 0 : o.fits == null ? 1 : 2);
      const rows = s.offers.slice().sort((a, b) => r(a) - r(b) || (a.price_pln == null) - (b.price_pln == null) || (a.price_pln || 0) - (b.price_pln || 0));
      const mark = (o) => (o.fits === true ? `<td class="yes">${I("check")}</td>` : o.fits === false ? `<td class="no">${I("x")}</td>` : "<td>?</td>");
      h += `<section class="as-sec"><div class="as-sec-h"><b>Сравнение</b><small>заполняет ИИ из ответов</small></div><div class="as-tbl"><table><thead><tr><th>Фирма</th><th>Цена</th><th>В месяц</th><th>Срок</th><th>Итог</th></tr></thead><tbody>
        ${rows.map((o) => { const f = firmOf(o.firm_id) || {}; const v = f.note === "вариант из чата Альбины" ? " " + chip("ai", "из чата") : "";
          return `<tr${v ? ' class="as-var"' : ""}><td>${esc(f.name)}${v}</td><td class="n">${esc(o.price_pln != null ? zl(o.price_pln) : o.price_text || "—")}</td><td class="n">${esc(o.monthly_pln != null ? zl(o.monthly_pln) : o.monthly_text || "—")}</td><td>${esc(o.lead_time || "—")}</td>${mark(o)}</tr>`; }).join("")}
        ${s.waiting.length ? `<tr class="dim"><td colspan="5">ещё ${s.waiting.length} — ждём ответа</td></tr>` : ""}</tbody></table></div>
        <div class="as-rec"><b>${I("spark")}Лучшее предложение</b>${esc(recText(s))}</div></section>`;
    }
    if (s.draft.length) h += `<section class="as-sec"><div class="as-sec-h"><b>Кому пишем · ${s.draft.length}</b><small>email с их сайтов</small></div>${s.draft.map((f) => `<label class="as-li"><input type="checkbox" data-asfirm="${esc(f.id)}" checked><div><b>${esc(f.name)}</b><small>${esc(f.city || "")}</small><code>${esc(f.email)}</code></div>${safeUrl(f.source_url) ? `<a href="${esc(f.source_url)}" target="_blank" rel="noopener noreferrer">сайт</a>` : ""}</label>`).join("")}</section>
      <section class="as-sec"><div class="as-sec-h"><b>Письмо</b></div><div class="as-subj">${esc(c.subject || "")}</div><pre class="as-letter">${esc(c.body || "")}</pre></section>
      <div id="asSendBox"><button class="obtn pri wide" type="button" data-assend>${I("send")}Отправить <span id="asSendN">${s.draft.length}</span> писем</button>
      <p class="as-note">Письма уйдут с твоего Gmail, каждому отдельно, в течение ~10 минут. Нажатие = твоё «да» на этот список и этот текст.</p></div>`;
    if (s.queued.length) h += `<p class="as-note">${I("hourglass")}${s.queued.length} писем в очереди — скрипт отправит в течение ~10 минут.</p>`;
    if (s.waiting.length) h += `<section class="as-sec"><div class="as-sec-h"><b>Ждём ответа · ${s.waiting.length}</b></div>${s.waiting.map((f) => {
      const r = f.remind_approved_at ? (f.reminded_at ? "напомнили " + day(f.reminded_at) : "напоминание в очереди") : "напомнить с " + day(remindFrom(f.sent_at));
      return `<button class="as-li as-lib" type="button" data-asthread="${esc(f.id)}"><div><b>${esc(f.name)}</b><code>${esc(f.email || "")}</code></div><span class="as-when">отпр. ${esc(day(f.sent_at))}<br>${esc(r)}</span></button>`;
    }).join("")}<div id="asRemBox">${s.remind.length ? `<button class="obtn" type="button" data-asremind>${I("refresh")}Напомнить ${s.remind.length} ${plural(s.remind.length, "фирме", "фирмам", "фирмам")}</button>` : `<button class="obtn" type="button" disabled>${I("refresh")}Напомнить</button>`}
      <p class="as-note">Напоминание — когда фирма молчит 2 рабочих дня, один раз и только после твоего нажатия.</p></div></section>`;
    if (s.noMail.length) h += `<section class="as-sec"><div class="as-sec-h"><b>Без email · ${s.noMail.length}</b></div>${s.noMail.map((f) => `<div class="as-li"><div><b>${esc(f.name)}${f.city ? " · " + esc(f.city) : ""}</b><small>${esc(f.note || "")}</small></div>${f.phone ? `<code class="as-when">${esc(f.phone)}</code>` : ""}</div>`).join("")}</section>`;
    h += allFirms(c, s);
    return h;
  }
  // ── все контрагенты закупки: каждая фирма, кому писали и кто ответил; нажатие → вся переписка ──
  function allFirms(c, s) {
    const fs = s.firms.slice().sort((a, b) => ((s.letters[b.id] || {}).last || "").localeCompare((s.letters[a.id] || {}).last || "") || a.name.localeCompare(b.name));
    if (!fs.length) return "";
    const shown = A.all ? fs : fs.slice(0, 12);
    const row = (f) => {
      const n = s.letters[f.id] || { out: 0, in: 0, last: null, files: 0 };
      return `<button class="as-li as-lib" type="button" data-asthread="${esc(f.id)}"><div><b>${esc(f.name)}${f.city ? " · " + esc(f.city) : ""}</b>
        <small>${esc(FIRM_ST[f.status] || f.status || "")}${f.email ? " · " + esc(f.email) : f.phone ? " · " + esc(f.phone) : ""}</small></div>
        <span class="as-when">${n.out || n.in ? `${I("send")}${n.out} · ${I("inbox")}${n.in}${n.files ? " · " + I("paperclip") + n.files : ""}` : "писем нет"}${n.last ? "<br>" + esc(day(n.last)) : ""}</span></button>`;
    };
    return `<section class="as-sec"><div class="as-sec-h"><b>${I("users")}Все контрагенты · ${fs.length}</b><small>ящик ${esc(boxOf(c).t)} · ${(A.D.messages || []).filter((m) => m.campaign_id === c.id).length} писем</small></div>
      ${shown.map(row).join("")}${fs.length > shown.length ? `<button class="obtn" type="button" data-asall>Показать всех · ещё ${fs.length - shown.length}</button>` : ""}</section>`;
  }

  // ── вся переписка с одной фирмой (тексты писем — по запросу, op "thread") ──
  function firmFacts(f) {
    const rows = [];
    if (f.email) rows.push(["Email", [f.email, ...(f.emails || []).filter((x) => x !== f.email)].join(", ")]);
    if (f.phone || (f.phones || []).length) rows.push(["Телефон", [f.phone, ...(f.phones || [])].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(", ")]);
    if (f.nip) rows.push(["NIP", f.nip]);
    if (f.region || f.serves_area) rows.push(["Охват", [f.region, f.serves_area].filter(Boolean).join(" · ")]);
    if (f.google_rating != null) rows.push(["Google", f.google_rating + (f.google_reviews != null ? " · " + f.google_reviews + " отзывов" : "")]);
    if (f.score_fit != null || f.score_reliability != null) rows.push(["Оценка", [f.score_reliability != null ? "надёжность " + f.score_reliability : "", f.score_capacity != null ? "мощность " + f.score_capacity : "", f.score_fit != null ? "подходит " + f.score_fit : ""].filter(Boolean).join(" · ")]);
    for (const [k, v] of [["Сертификаты", f.certifications], ["Гарантия", f.guarantee], ["Страховка", f.insurance], ["Цена", f.price_note], ["Риски", f.red_flags], ["Заметка", f.note]]) if (v) rows.push([k, v]);
    return rows.length ? `<dl class="as-facts">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : "";
  }
  function threadHtml() {
    const f = firmOf(A.thread), t = A.threads[A.thread] || {}, box = boxOf(f);
    if (!f) return "";
    let h = `<div class="as-th-h"><button class="obtn" type="button" data-asback>${I("left")}К закупке</button>
      <span class="as-chip box" title="${esc(box.addr)}">${I("mail")}ящик: ${esc(box.t)}</span>${f.status ? chip("wait", FIRM_ST[f.status] || f.status) : ""}</div>
      <section class="as-sec"><div class="as-sec-h"><b>${esc(f.name)}${f.city ? " · " + esc(f.city) : ""}</b>${safeUrl(f.website || f.source_url) ? `<a class="as-lnk" href="${esc(f.website || f.source_url)}" target="_blank" rel="noopener noreferrer">${I("link")}${esc(host(f.website || f.source_url))}</a>` : ""}</div>${firmFacts(f)}</section>`;
    if (A.D.demo) return h + `<p class="as-note">ДЕМО: переписка появится, когда витрина рабочей системы отдаст письма Альбины.</p>`;
    if (t.err) return h + `<p class="as-note">${I("alert")}${esc(t.err === "not_deployed" ? "Переписка из CEOroom ещё не подключена к рабочей системе." : "Не получилось загрузить переписку: " + t.err)}</p>`;
    if (!t.letters) return h + `<p class="as-note">${I("hourglass")}Загружаю переписку…</p>`;
    const offerBy = {};
    for (const o of t.offers || []) if (o.message_id) offerBy[o.message_id] = o;
    h += `<section class="as-sec"><div class="as-sec-h"><b>${I("msgsq")}Переписка · ${t.letters.length}</b><small>${esc(box.addr)}</small></div>
      ${t.letters.length ? t.letters.map((m) => {
        const o = offerBy[m.id], st = m.direction === "out" && m.status !== "sent" ? (m.status === "failed" ? chip("bad", "ошибка") : chip("wait", "в очереди")) : "";
        return `<article class="as-letter-i ${m.direction}"><div class="as-letter-h"><b>${m.direction === "in" ? esc(f.name) + " → мы" : "мы → " + esc(f.name)}</b>
          ${m.kind === "reminder" ? chip("warn", "напоминание") : ""}${st}<small>${esc(when(m.at))}</small></div>
          ${m.subject ? `<div class="as-subj">${esc(m.subject)}</div>` : ""}<pre class="as-letter">${esc(m.body || "(без текста)")}</pre>
          ${(m.attachments || []).length ? `<div class="as-files">${I("paperclip")}${esc(m.attachments.map((a) => a.name).join(", "))}</div>` : ""}
          ${o ? `<div class="as-rec"><b>${I("spark")}Разбор Альбины</b>${esc(o.summary_ru || "")}</div>${offerFacts(o)}` : ""}</article>`;
      }).join("") : `<p class="as-note">Писем с этой фирмой пока нет.</p>`}
      <p class="as-note">${I("mail")}Ответ в эту цепочку уйдёт из того же ящика — ${esc(box.t)} (${esc(box.addr)}): через чат Альбины справа или кнопкой «Напомнить».</p>
      ${f.thread_id ? `<a class="obtn" href="${esc(gmail(f.thread_id))}" target="_blank" rel="noopener noreferrer">${I("link")}Открыть в Gmail</a>` : ""}</section>`;
    return h;
  }
  async function threadLoad(id) {
    const t = (A.threads[id] = A.threads[id] || {});
    if (t.letters || t.loading || A.D.demo) return;
    t.loading = true;
    try { const j = await api("owner-app-data", { action: "albina_act", op: "thread", firm_id: id }); t.letters = j.letters || []; t.offers = j.offers || []; t.err = null; }
    catch (e) { t.err = e.message; }
    t.loading = false;
    if (A.thread === id) render(true);
  }

  // ── чат с Альбиной ──
  function md(t) { // безопасный мини-формат: строки «- » → список, **жирный**
    const out = []; let ul = false;
    for (const l of esc(t).split(/\n/)) {
      const m = l.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)$/);
      if (m) { if (!ul) { out.push("<ul>"); ul = true; } out.push(`<li>${m[1]}</li>`); continue; }
      if (ul) { out.push("</ul>"); ul = false; }
      if (l.trim()) out.push(`<p>${l}</p>`);
    }
    if (ul) out.push("</ul>");
    return out.join("").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  }
  function chatMsg(m) {
    if (m.role === "user") return `<div class="as-m me"><div class="as-bub">${m.voice ? I("mic") : ""}${esc(m.content)}</div><span class="as-meta">${esc(when(m.created_at))}</span></div>`;
    const src = (m.sources || []).map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="${esc(x.title)}">${esc(host(x.url))}</a>`).join("");
    const btn = [];
    if (m.variant) btn.push(m.added_at ? `<span class="as-done">${I("check")}в сравнении</span>` : `<button class="obtn" type="button" data-asvar="${esc(m.id)}">${I("plus")}В сравнение: ${esc(m.variant.name)}</button>`);
    if (m.letter) btn.push(m.queued_at ? `<span class="as-done">${I("check")}письмо в очереди</span>` : `<button class="obtn" type="button" data-asletter="${esc(m.id)}">${I("mail")}Письмо: ${esc(m.letter.firm || m.letter.to || "фирме")}</button>`);
    return `<div class="as-m al"><div class="as-bub">${md(m.content)}</div>${src ? `<div class="as-src">${src}</div>` : ""}${btn.length ? `<div class="as-btns" data-asmb="${esc(m.id)}">${btn.join("")}</div>` : ""}<span class="as-meta">${esc(when(m.created_at))}</span></div>`;
  }
  function chatHtml(c) {
    const st = A.chat[c.id] || {};
    let list;
    if (A.D.demo) list = `<div class="as-empty">ДЕМО: чат заработает, когда витрина рабочей системы отдаст закупки Альбины.</div>`;
    else if (st.off) list = `<div class="as-empty">Чат с Альбиной из CEOroom ещё не подключён к рабочей системе.</div>`;
    else if (!st.list) list = `<div class="as-empty">Загружаю разговор…</div>`;
    else if (!st.list.length) list = `<div class="as-empty">Спроси Альбину голосом или текстом: цены, аналоги, «а если сделать самим?». Она знает эту закупку и все ответы фирм.</div>`;
    else list = st.list.map(chatMsg).join("");
    if (st.busy) list += `<div class="as-m al"><div class="as-bub as-think">Альбина думает и ищет…</div></div>`;
    return `<aside class="as-chat" aria-label="Чат с Альбиной"><div class="as-chat-h"><span class="as-av">А</span><div><b>Альбина</b><small>чат по этой закупке</small></div></div>
      <div class="as-mem">Помнит требования, письма, цены и весь разговор.</div><div class="as-msgs" id="asMsgs">${list}</div>
      ${A.D.demo || st.off ? "" : `<form class="as-input" id="asForm"><textarea id="asAsk" rows="2" maxlength="2000" placeholder="Спроси Альбину…" aria-label="Вопрос Альбине"></textarea>
        <button class="rbtn send" aria-label="Отправить">${I("send")}</button></form>`}
      <p class="as-hint">Альбина сама ничего не отправляет: письма — только по твоей кнопке.</p></aside>`;
  }
  async function chatLoad(c) {
    const st = (A.chat[c.id] = A.chat[c.id] || {});
    if (st.list || st.loading || st.off || A.D.demo) return;
    st.loading = true;
    try { st.list = (await api("owner-app-data", { action: "albina_act", op: "chat_history", campaign_id: c.id })).messages || []; }
    catch (e) { if (e.message === "not_deployed") st.off = true; else st.list = []; }
    st.loading = false; renderChat(c);
  }
  async function chatSend(c, text) {
    const st = (A.chat[c.id] = A.chat[c.id] || {});
    text = String(text || "").trim(); if (!text || st.busy) return;
    st.list = [...(st.list || []), { id: "tmp", role: "user", content: text, created_at: new Date().toISOString() }];
    st.busy = true; renderChat(c);
    try {
      const ms = (await api("owner-app-data", { action: "albina_act", op: "chat_ask", campaign_id: c.id, text })).messages;
      st.list = st.list.filter((m) => m.id !== "tmp").concat(ms || []);
    } catch (e) {
      st.list = [...st.list.filter((m) => m.id !== "tmp"), { id: "u" + Date.now(), role: "user", content: text, created_at: new Date().toISOString() },
        { id: "e" + Date.now(), role: "assistant", content: e.message === "not_deployed" ? "Чат из CEOroom ещё не подключён к рабочей системе." : "Не получилось ответить — попробуй ещё раз.", created_at: new Date().toISOString() }];
    }
    st.busy = false; renderChat(c);
  }
  function renderChat(c) {
    const a = document.querySelector(".as-chat"); if (!a || A.open !== c.id) return;
    const keep = document.getElementById("asAsk")?.value || "";
    a.outerHTML = chatHtml(c);
    const f2 = document.getElementById("asAsk"); if (f2) f2.value = keep;
    wireChat(c);
    const ms = document.getElementById("asMsgs"); if (ms) ms.scrollTop = ms.scrollHeight;
  }
  function wireChat(c) {
    const f = document.getElementById("asForm"), ta = document.getElementById("asAsk"); if (!f) return;
    ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } };
    f.onsubmit = (e) => { e.preventDefault(); const t = ta.value; ta.value = ""; chatSend(c, t); };
  }

  function render(quiet) {
    const c = A.D?.campaigns.find((x) => x.id === A.open);
    const l = document.getElementById("layer");
    if (!c || !l) { A.open = null; return; }
    const keep = l.querySelector(".as-main")?.scrollTop;
    l.innerHTML = `<div class="mscrim" data-act="close-layer"></div><div class="as-sheet" role="dialog" aria-modal="true" aria-label="${esc(c.title)}">
      <header class="as-sh"><span class="as-ai">${I("spark")}Альбина</span><b>${esc(c.title)}</b><button class="ib" type="button" data-asclose aria-label="Закрыть">${I("x")}</button></header>
      <div class="as-layout"><div class="as-main">${A.thread ? threadHtml() : body(c)}<div class="as-toast" id="asToast" hidden></div></div>${chatHtml(c)}</div></div>`;
    if (quiet && keep) l.querySelector(".as-main").scrollTop = keep;
    wireChat(c); chatLoad(c);
    if (A.thread) threadLoad(A.thread);
    const ms = document.getElementById("asMsgs"); if (ms) ms.scrollTop = ms.scrollHeight;
  }
  function note(t) { const x = document.getElementById("asToast"); if (x) { x.textContent = t; x.hidden = false; } toast(t); }
  function confirmBox(box, text, yes, run) {
    const keep = box.innerHTML;
    box.innerHTML = `<div class="as-confirm"><p>${esc(text)}</p><div class="as-btns"><button class="obtn pri" type="button" data-asyes>${esc(yes)}</button><button class="obtn" type="button" data-asno>Отмена</button></div></div>`;
    box.querySelector("[data-asno]").onclick = () => { box.innerHTML = keep; };
    box.querySelector("[data-asyes]").onclick = (e) => { e.currentTarget.disabled = true; run(); };
  }
  async function act(body, ok) {
    if (A.D.demo) { note("Демо: ничего не отправлено и не сохранено."); render(true); return; }
    try { const j = await api("owner-app-data", { action: "albina_act", ...body }); note(ok(j)); load(); }
    catch (e) { note(e.message === "not_deployed" ? "Из CEOroom это пока нельзя — витрина рабочей системы ещё не подключена." : "Не получилось: " + e.message); }
  }
  // кнопки под ответом чата: после действия — перечитать разговор и закупку
  async function chatAct(c, body, ok) {
    if (A.D.demo) { note("Демо: ничего не отправлено и не сохранено."); return; }
    try {
      const j = await api("owner-app-data", { action: "albina_act", ...body }); note(ok(j));
      const st = A.chat[c.id]; if (st) st.list = null; chatLoad(c); load();
    } catch (e) { note(e.message === "not_deployed" ? "Из CEOroom это пока нельзя — витрина рабочей системы ещё не подключена." : "Не получилось: " + e.message); }
  }
  // клики внутри окна закупки; true — обработано
  function click(t) {
    const d = t.dataset;
    if (d.asc) { A.open = d.asc; A.thread = null; A.all = false; render(); return true; }
    if (!t.closest(".as-sheet")) return false;
    const c = A.D.campaigns.find((x) => x.id === A.open); if (!c) return true;
    if (d.asclose !== undefined) { A.open = null; A.thread = null; closeLayer(); return true; }
    if (d.asthread) { A.thread = d.asthread; render(); document.querySelector(".as-main")?.scrollIntoView({ block: "start" }); return true; }
    if (d.asback !== undefined) { A.thread = null; render(); return true; }
    if (d.asall !== undefined) { A.all = true; render(true); return true; }
    if (d.asvar) { t.disabled = true; chatAct(c, { op: "chat_variant", msg_id: d.asvar }, () => "Добавлено в сравнение."); return true; }
    if (d.asletter) {
      const m = (A.chat[c.id]?.list || []).find((x) => x.id === d.asletter); if (!m?.letter) return true;
      const box = t.closest("[data-asmb]");
      confirmBox(box, `Отправить с твоего Gmail? Кому: ${m.letter.firm || m.letter.to}. Тема: ${m.letter.subject || "—"}.`, "Да, отправить",
        () => chatAct(c, { op: "chat_letter", msg_id: d.asletter }, (j) => `Письмо в очереди${j.queued ? ": " + j.queued : ""}. Уйдёт с Gmail в течение ~10 минут.`));
      return true;
    }
    if (d.asseen) { t.disabled = true; act({ op: "seen", firm_id: d.asseen }, () => "Отмечено прочитанным."); return true; }
    if (d.ascard) { t.disabled = true; act({ op: "answer", card_id: +d.ascard, answer: d.ask }, () => "Принято. Альбина подготовит следующий шаг — письма только черновиками на твоё «Отправить»."); return true; }
    if (d.assend !== undefined) {
      const ids = [...document.querySelectorAll("[data-asfirm]:checked")].map((x) => x.dataset.asfirm);
      if (!ids.length) { note("Не выбрано ни одной фирмы."); return true; }
      confirmBox(document.getElementById("asSendBox"), `Отправить письмо ${ids.length} фирмам с твоего Gmail?`, `Да, отправить ${ids.length}`,
        () => act({ op: "send", campaign_id: c.id, firm_ids: ids }, (j) => `В очереди: ${j.queued || 0}. Уйдут в течение ~10 минут.`));
      return true;
    }
    if (d.asremind !== undefined) {
      const s = stats(c, A.D);
      confirmBox(document.getElementById("asRemBox"), `Напомнить: ${s.remind.map((f) => f.name).join(", ")}. Текст: «uprzejmie przypominam o naszym zapytaniu…» — коротко, по-польски, из твоего Gmail.`, "Да, напомнить",
        () => act({ op: "remind", campaign_id: c.id, firm_ids: s.remind.map((f) => f.id) }, (j) => `Напоминаний в очереди: ${j.queued || 0}.`));
      return true;
    }
    return false;
  }
  document.addEventListener("change", (e) => {
    if (!e.target.matches?.("[data-asfirm]")) return;
    const n = document.getElementById("asSendN"); if (n) n.textContent = document.querySelectorAll("[data-asfirm]:checked").length;
  });
  /** Закупки для колонки «Закупки» Накопителя (app/nakopitel.js): ответили / отправлено, новых, лучшая цена; null — ещё не загружено. */
  function cards() {
    if (!A.D) return null;
    return A.D.campaigns.map((c) => {
      const s = stats(c, A.D);
      return { id: c.id, title: c.title, goal: c.goal || "", closed: c.status === "closed", sent: s.sent.length, replied: s.replied.length, fresh: s.fresh.length,
        price: s.best?.price_pln != null ? zl(s.best.price_pln) : s.inFile.length ? "PDF" : "", demo: !!A.D.demo };
    });
  }
  /** Открыть окно закупки. */
  function open(id) { A.open = id; A.thread = null; A.all = false; render(); }
  return { load, tileHtml, cards, open, isDemo: () => !!A.D?.demo, click, isOpen: () => !!A.open, close: () => { A.open = null; A.thread = null; } };
}
