// CEOroom — здоровье источника YouTube (функция owner-youtube, action "state"). Только красная строка над доской «Задачи»:
// «YouTube не работает — с …, причина» / «YouTube не обновляется — с …» + «Обновить сейчас» (action "sync").
// Не подключён (нет входа Google) или всё хорошо — ничего не показывает. Функция ещё не выложена — тоже тихо.
// Чистая функция ytView — без DOM, под тестом tests/youtube_test.ts.

/** Что показать: текст тревоги или null. */
export function ytView(st) {
  const h = st?.health || {};
  return { alarm: h.level === "broken" || h.level === "stale" ? h.text || "YouTube не обновляется" : null };
}

export function createYoutube({ api, I, esc, toast, onChange = () => {} }) {
  const Y = { st: null, at: 0, busy: false };
  async function load(fresh = false) {
    if (!fresh && Y.st && Date.now() - Y.at < 5 * 60_000) return;
    Y.at = Date.now();
    try { Y.st = await api("owner-youtube", { action: "state" }); } catch { Y.st = null; }
    onChange();
  }
  function boardHtml() {
    const v = ytView(Y.st);
    if (!v.alarm) return "";
    return `<div class="rc-alert" role="alert">${I("unplug")}<span>${esc(v.alarm)}. «Спросить» знает статистику каналов на момент последнего обновления.</span>
      <button class="chipbtn" data-yt="sync"${Y.busy ? " disabled" : ""}>${Y.busy ? "Обновляю…" : "Обновить сейчас"}</button></div>`;
  }
  /** Клик → true, если обработан. */
  function click(t) {
    if (t?.dataset?.yt !== "sync" || Y.busy) return false;
    Y.busy = true; onChange();
    api("owner-youtube", { action: "sync" })
      .then((j) => toast(j?.ok ? "YouTube обновлён" : "YouTube: не получилось — причина в красной строке"))
      .catch(() => toast("YouTube: не получилось обновить"))
      .finally(() => { Y.busy = false; load(true); });
    return true;
  }
  return { load, boardHtml, click };
}
