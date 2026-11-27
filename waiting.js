// «Ждут тебя» на столе CEOroom — только данные, без вёрстки.
// Источник: owner-app-data action "waiting" → { at, days, items, tasks:{connected,error?}, tg:{connected,chats?,error?} }.
// Пункт: { id, kind: request|blocked|comment|ask|tg, source: task|tg, who, dept, title, line, text, since, at, n, urgent, why, url }
// (срочные уже сверху). «Отвечено» — скрыть пункт только в этом браузере: id пункта → когда скрыт (localStorage, 30 дней).
// Новый комментарий / новое сообщение сотрудника — это новый id, пункт появится снова.

export const HIDE_KEY = "ceoroom.waitHidden";
const KEEP_MS = 30 * 86_400_000;

/** Скрытые пункты { id: ms }. Нет хранилища / мусор — пусто. */
export function loadHidden(store = globalThis.localStorage) {
  try {
    const o = JSON.parse(store?.getItem(HIDE_KEY) || "{}");
    return o && typeof o === "object" && !Array.isArray(o) ? o : {};
  } catch { return {}; }
}
export function saveHidden(h, store = globalThis.localStorage) {
  try { store?.setItem(HIDE_KEY, JSON.stringify(h)); } catch { /* приватный режим */ }
}
/** Скрыть пункт (новый объект); заодно выбросить скрытые раньше 30 дней. */
export function hideItem(h, id, now = Date.now()) {
  const out = {};
  for (const [k, v] of Object.entries(h || {})) if (typeof v === "number" && now - v < KEEP_MS) out[k] = v;
  out[id] = now;
  return out;
}
export const visibleItems = (items, h) => (items || []).filter((i) => !(h && h[i.id]));
export const hiddenCount = (items, h) => (items || []).filter((i) => h && h[i.id]).length;

/** Сколько ждёт: «12 мин», «3 ч», «2 дн». */
export function ageLabel(since, now = Date.now()) {
  const t = Date.parse(since || "");
  if (!Number.isFinite(t)) return "";
  const min = Math.max(0, Math.round((now - t) / 60_000));
  if (min < 60) return `${min} мин`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} ч`;
  return `${Math.floor(min / 1440)} дн`;
}

const DEPT = { management: "Руководство", estimators: "Оценка", production: "Производство", finance: "Финансы", hr: "Персонал",
  franchise: "Франшиза", marketing: "Маркетинг", it: "ИТ", serwis: "PF Serwis" };
export const deptLabel = (d) => DEPT[d] || "";

export async function loadWaiting(api, fresh = false) {
  return (await api("owner-app-data", { action: "waiting", fresh })).waiting;
}
