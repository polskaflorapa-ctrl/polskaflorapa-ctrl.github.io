// CEOroom — письма Светланы с ящика kontakt@florakovalev.com (функция owner-mail, контракт — в её index.ts).
// Светлана готовит черновик (голосом — инструмент draft_email в voice.js) → карточка «Отправить / Изменить / Отмена» в окне Светланы
// и в «Спросить», с предпросмотром письма целиком (текст + фирменная подпись, iframe без скриптов). Уходит письмо ТОЛЬКО по нажатию
// «Отправить» владельцем. Ящик не подключён / не работает — красная строка (тут и над доской «Задачи»), письма не уходят.
// Фирменное письмо (HTML из файлов, scripts/mail-draft-from-files.ts): карточка показывает вложения (имя, размер) и сколько
// картинок внутри письма; «Изменить» меняет только кому и тему (HTML и файлы — новым черновиком из файлов).
// Чистые функции (mailView, sendLabel, filesView, fmtSize) — без DOM, под тестом tests/mail_test.ts.

export const FROM = "kontakt@florakovalev.com";
const ST = { draft: ["Черновик", ""], sending: ["Отправляется", "info"], error: ["Не ушло", "crit"], sent: ["Ушло", "ok"], cancelled: ["Отменено", ""] };

/** Что показать: красная строка, открытые черновики, последние ушедшие (3). */
export function mailView(st) {
  const h = st?.health || {};
  const alarm = h.level === "not_connected" || h.level === "broken" ? h.text : null;
  return { alarm, drafts: st?.drafts || [], recent: (st?.recent || []).slice(0, 3) };
}
/** Подпись кнопки отправки: черновик — «Отправить», ошибка — «Отправить снова». */
export const sendLabel = (m) => (m.status === "error" ? "Отправить снова" : "Отправить");
/** Можно ли нажать «Отправить» сейчас: черновик без ошибок и ящик не сломан. */
export const canSend = (m, view) => !!m.can_send && !view.alarm;
/** Размер файла по-человечески: 940 Б · 27 КБ · 1,4 МБ. */
export function fmtSize(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} Б`;
  if (v < 1_048_576) return `${Math.round(v / 1024)} КБ`;
  return `${(v / 1_048_576).toFixed(1).replace(".", ",")} МБ`;
}
/** Вложения карточки: файлы (имя, размер) отдельно от картинок внутри письма (cid), общий размер. */
export function filesView(m) {
  const all = Array.isArray(m?.attachments) ? m.attachments : [];
  const files = all.filter((a) => !a.inline).map((a) => ({ name: String(a.filename || "файл"), size: fmtSize(a.size), mime: a.mime || "" }));
  const images = all.filter((a) => a.inline).length;
  return { files, images, total: fmtSize(all.reduce((n, a) => n + (Number(a.size) || 0), 0)), any: all.length > 0 };
}

const when = (iso) => (iso ? new Date(iso).toLocaleString("ru-RU", { timeZone: "Europe/Warsaw", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

export function createMail({ api, I, esc, toast, onChange = () => {} }) {
  const M = { st: null, loading: false, err: null, edit: null, prev: {}, busy: {}, at: 0 };

  async function load(fresh = false) {
    if (M.loading || (!fresh && M.st && Date.now() - M.at < 60_000)) return render();
    M.loading = true;
    try { M.st = await api("owner-mail", { action: "state" }); M.err = null; M.at = Date.now(); }
    catch (e) { M.err = e?.message === "forbidden" ? null : "Почта сейчас не отвечает."; }
    M.loading = false;
    for (const d of M.st?.drafts || []) if (!M.prev[d.id]) preview(d.id);
    render(); onChange();
  }

  async function preview(id) {
    M.prev[id] = { loading: true };
    try { const j = await api("owner-mail", { action: "preview", id }); M.prev[id] = { html: j.html }; }
    catch { M.prev[id] = { error: true }; }
    render();
  }

  /** Черновик от Светланы (голос). → ответ owner-mail или { error }. */
  async function draft(fields) {
    try {
      const j = await api("owner-mail", { action: "draft", ...fields });
      if (M.st) M.st.drafts = [j.mail, ...(M.st.drafts || []).filter((x) => x.id !== j.mail.id)];
      else await load(true);
      preview(j.mail.id); render(); onChange();
      return j;
    } catch (e) { return { error: e?.message || "draft_failed" }; }
  }

  function put(mail) {
    if (!M.st || !mail) return;
    const open = ["draft", "sending", "error"].includes(mail.status);
    M.st.drafts = (M.st.drafts || []).filter((x) => x.id !== mail.id);
    if (open) M.st.drafts.unshift(mail);
    if (mail.status === "sent") M.st.recent = [mail, ...(M.st.recent || []).filter((x) => x.id !== mail.id)];
  }

  async function act(action, id, extra = {}) {
    M.busy[id] = action; render();
    try {
      const j = await api("owner-mail", { action, id, ...extra });
      if (j.health) M.st = { ...M.st, ...j };
      put(j.mail);
      if (action === "update") { M.edit = null; preview(id); }
      if (action === "send") toast(j.mail?.status === "sent" ? `Письмо ушло с ${FROM}` : "Письмо не ушло: " + (j.mail?.error || "ошибка"));
      if (action === "cancel") toast("Черновик отменён");
    } catch (e) {
      const m = e?.message;
      toast(m === "mail_not_connected" ? "Почта kontakt@ не подключена — письмо не ушло, черновик сохранён."
        : m === "owner_only" ? "Отправить можно только из CEOroom под твоим входом."
        : m === "bad_state" ? "Письмо уже в другом статусе — обновляю." : m === "daily_limit" ? "Потолок писем на сутки." : "Не получилось: " + (m || "ошибка"));
      if (m === "bad_state") load(true);
    }
    delete M.busy[id]; render(); onChange();
  }

  function card(m, view) {
    const [stl, stc] = ST[m.status] || ST.draft;
    const busy = M.busy[m.id];
    const who = m.by === "svetlana" ? "Светлана подготовила" : "Черновик";
    const head = `<div class="ml-h">${I("mail")}<b>Письмо</b><span class="ui-pill${stc ? " " + stc : ""}">${stl}</span>
      <span class="ml-who">${esc(who)} · ${esc(when(m.created_at))}</span></div>`;
    if (M.edit === m.id) {
      return `<article class="ml-card" data-mid="${m.id}">${head}
        <form class="ml-form" data-mlform="${m.id}">
          <label>Кому<input name="to" value="${esc(m.to.join(", "))}" autocomplete="off" inputmode="email" maxlength="600"></label>
          <label>Тема<input name="subject" value="${esc(m.subject)}" maxlength="300"></label>
          ${m.html ? `<div class="ml-note">Фирменное письмо (HTML${m.attachments?.length ? " и файлы" : ""}) — здесь меняются только «Кому» и «Тема»; текст и файлы — новым черновиком.</div>`
            : `<label>Текст<textarea name="body" rows="8" maxlength="20000">${esc(m.body)}</textarea></label>
          <div class="ml-note">Подпись добавится сама.</div>`}
          <div class="ml-btns"><button class="ml-go" type="submit"${busy ? " disabled" : ""}>${I("check")}Сохранить</button>
            <button type="button" class="ml-b" data-ml="edit-cancel" data-id="${m.id}">Не менять</button></div>
        </form></article>`;
    }
    const pv = M.prev[m.id];
    const prev = pv?.html ? `<iframe class="ml-frame" sandbox="" referrerpolicy="no-referrer" title="Письмо целиком с подписью" srcdoc="${esc(pv.html)}"></iframe>`
      : pv?.loading ? `<div class="ml-body"><span class="spin"></span> Собираю письмо с подписью…</div>`
      : `<div class="ml-body">${esc(m.body)}</div>`;
    const ok = canSend(m, view);
    const fv = filesView(m);
    const files = fv.any ? `<div class="ml-files" aria-label="Вложения">
      ${fv.files.map((f) => `<span class="ml-file">${I("paperclip")}<span class="ml-fn">${esc(f.name)}</span><span class="ml-fs">${esc(f.size)}</span></span>`).join("")}
      ${fv.images ? `<span class="ml-fimg">${fv.images === 1 ? "1 картинка" : fv.images + (fv.images < 5 ? " картинки" : " картинок")} в письме</span>` : ""}
    </div>` : "";
    return `<article class="ml-card" data-mid="${m.id}">${head}
      <dl class="ml-f"><dt>От</dt><dd>${FROM}</dd><dt>Кому</dt><dd>${esc(m.to.join(", "))}</dd><dt>Тема</dt><dd>${esc(m.subject || "—")}</dd></dl>
      ${(m.problems || []).map((p) => `<div class="ml-warn">${I("alert")}<span>${esc(p)} — нажми «Изменить»</span></div>`).join("")}
      ${m.status === "error" && m.error ? `<div class="rc-alert" role="alert">${I("unplug")}<span>Не ушло: ${esc(m.error)}</span></div>` : ""}
      ${files}
      <div class="ml-prev"><div class="ml-cap">Так увидит получатель</div>${prev}</div>
      ${m.status === "sending" ? `<div class="ml-wait"><span class="spin"></span> Отправляю с ${FROM}…</div>` : `<div class="ml-btns">
        <button class="ml-go" data-ml="send" data-id="${m.id}"${ok && !busy ? "" : " disabled"}>${busy === "send" ? `<span class="spin"></span>` : I("send")}${sendLabel(m)}</button>
        <button class="ml-b" data-ml="edit" data-id="${m.id}"${m.can_edit && !busy ? "" : " disabled"}>${I("pencil")}Изменить</button>
        <button class="ml-b" data-ml="cancel" data-id="${m.id}"${m.can_edit && !busy ? "" : " disabled"}>${I("x")}Отмена</button></div>`}
    </article>`;
  }

  /** Блок писем для окна Светланы / «Спросить». Пусто, если нечего показать. */
  function html() {
    if (!M.st) return M.err ? `<div class="ml-sec"><div class="ml-warn">${I("alert")}<span>${esc(M.err)}</span></div></div>` : "";
    const v = mailView(M.st);
    if (!v.alarm && !v.drafts.length) return "";
    return `<section class="ml-sec" aria-label="Письма">
      ${v.alarm ? alarmHtml(v.alarm) : ""}
      ${v.drafts.map((m) => card(m, v)).join("")}
    </section>`;
  }
  const alarmHtml = (t) => `<div class="rc-alert ml-alarm" role="alert">${I("unplug")}<span>${esc(t)}. Письма не уходят.</span>
    <button class="chipbtn" data-ml="check"${M.busy.check ? " disabled" : ""}>${M.busy.check ? "Проверяю…" : "Проверить"}</button></div>`;

  /** Над доской «Задачи»: красная строка + сколько черновиков ждут. */
  function boardHtml() {
    if (!M.st) return "";
    const v = mailView(M.st);
    const n = v.drafts.filter((d) => d.status !== "sending").length;
    return (v.alarm ? alarmHtml(v.alarm) : "") +
      (n ? `<button class="ml-tile" data-ml="open">${I("mail")}<span>Письма Светланы ждут тебя: <b>${n}</b></span><span class="sp"></span>Открыть</button>` : "");
  }

  /** Перерисовать блок. Пока открыта правка — не трогаем (иначе сотрётся набранный текст), кроме force. */
  function render(force = false) {
    if (!force && M.edit && document.querySelector(`[data-mlform="${M.edit}"]`)) return;
    for (const el of document.querySelectorAll("#mail-box")) el.innerHTML = html();
  }

  /** Клик в блоке писем → true, если обработан. openAsk — открыть «Спросить» (там блок писем). */
  function click(t, openAsk) {
    const d = t.dataset || {};
    if (!d.ml) return false;
    const id = Number(d.id) || 0;
    if (d.ml === "open") { openAsk?.(); return true; }
    if (d.ml === "check") { (async () => { M.busy.check = 1; render(); onChange(); try { M.st = await api("owner-mail", { action: "check" }); M.at = Date.now(); } catch { /* строка останется */ } delete M.busy.check; render(); onChange(); })(); return true; }
    if (d.ml === "send" && id) { act("send", id); return true; }
    if (d.ml === "cancel" && id) { act("cancel", id); return true; }
    if (d.ml === "edit" && id) { M.edit = id; render(true); return true; }
    if (d.ml === "edit-cancel") { M.edit = null; render(true); return true; }
    return true;
  }

  document.addEventListener("submit", (e) => {
    const f = e.target.closest?.("[data-mlform]");
    if (!f) return;
    e.preventDefault();
    const fd = new FormData(f);
    const fields = { to: String(fd.get("to") || ""), subject: String(fd.get("subject") || "") };
    if (fd.has("body")) fields.body = String(fd.get("body") || ""); // фирменное письмо: без поля текста — текст не стирается
    act("update", Number(f.dataset.mlform), fields);
  });

  return { load, draft, render, html, boardHtml, click, state: () => M.st };
}
