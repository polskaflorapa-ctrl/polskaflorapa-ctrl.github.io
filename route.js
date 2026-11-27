// Где ты в CEOroom — в адресе страницы (#inbox, #tasks, #inbox/Имя), запасной вариант — localStorage (01.11):
// после обновления страницы остаёшься на том же экране, кнопки «Назад» / «Вперёд» браузера ходят по экранам.
// Вкладка внутри Накопителя (Мои / Сотрудники) и отдел уже хранятся в nakopitel.js (ceoroom.nkview, ceoroom.chip).
// Открытая задача — «#task/<ключ>» поверх экрана (01.11, окно 9a): обновил страницу — окно открылось снова.
// Экран главной (01.11 вечер, три рисунка glavnaya-v3): «#home/cal» · «#home/focus» · «#home/company». Просто «#home» — последний
// выбранный (localStorage ceoroom.hscreen), иначе «Календарь».
// Кабинет «Агенты» (03.11): «#agents» — канбан, «#agents/map» — карта «Поток», «#agents/<ключ агента>[/quality]» — карточка агента.
// Логика без DOM — tests/route_test.ts.

/** Экраны, которые можно открыть по адресу: v3 (home.js V3_TABS) и прежние (календарь, доска, накопитель, безопасность). */
export const ROUTE_TABS = new Set(["home", "tasks", "dev", "more", "fokus", "cal", "board", "inbox", "sec", "agents", "rec"]);

/** «Записи» (03.11): «#rec» — список, «#rec/<id>» — итог одной записи. */
export const REC_SUB = /^\d{1,12}$/;

/** Экран кабинета «Агенты» после «#agents/»: map, ключ агента или ключ + «/quality». */
export const AGENTS_SUB = /^(map|[a-z][a-z0-9_]{1,40}(\/quality)?)$/;

/** Экраны главной «Пункт управления»: переключатель «Календарь · Фокус · Компания». */
export const HOME_SCREENS = Object.freeze(["cal", "focus", "company"]);
export const isHomeScreen = (s) => HOME_SCREENS.includes(s);

/**
 * Экран → кусок адреса после «#». Человек (S.person) — только у Накопителя, экран (screen) — у «home» (cal|focus|company)
 * и у «agents» (map | ключ агента[/quality]).
 * Неизвестный экран → "".
 * @param {string} tab
 * @param {string | null} [person]
 * @param {string | null} [screen]
 */
export function routeHash(tab, person = null, screen = null) {
  if (!ROUTE_TABS.has(tab)) return "";
  if (tab === "home") return "#home" + (isHomeScreen(screen) ? "/" + screen : "");
  if (tab === "agents") return "#agents" + (AGENTS_SUB.test(screen || "") ? "/" + screen : "");
  if (tab === "rec") return "#rec" + (REC_SUB.test(screen || "") ? "/" + screen : "");
  return "#" + tab + (tab === "inbox" && person ? "/" + encodeURIComponent(person) : "");
}

/** Адрес → { tab, person } или null (пусто, мусор, «#access_token=…» от входа Supabase). */
export function parseRoute(hash) {
  const m = /^#?([a-z]+)(?:\/(.*))?$/.exec(String(hash || ""));
  if (!m || !ROUTE_TABS.has(m[1])) return null;
  let person = null;
  if (m[1] === "inbox" && m[2]) { try { person = decodeURIComponent(m[2]) || null; } catch { person = null; } }
  if (m[1] === "home" && isHomeScreen(m[2])) return { tab: "home", person, screen: m[2] };
  if (m[1] === "agents" && AGENTS_SUB.test(m[2] || "")) return { tab: "agents", person, sub: m[2] };
  if (m[1] === "rec" && REC_SUB.test(m[2] || "")) return { tab: "rec", person, sub: m[2] };
  return { tab: m[1], person };
}

/** Экран главной при открытии: из адреса («#home/focus»), иначе сохранённый, иначе «Календарь». */
export function homeScreen(hash, stored) {
  const r = parseRoute(hash);
  return r?.screen || (isHomeScreen(stored) ? stored : "cal");
}

/** Экран при открытии: из адреса, иначе последний сохранённый, иначе «Пункт управления». */
export function startRoute(hash, stored) {
  return parseRoute(hash) || parseRoute(stored) || { tab: "home", person: null };
}

/**
 * Открытая задача (окно задачи, app/task-card.js) — свой адрес «#task/<ключ>»: «w:w123», «p:45», «s:7»; карточки Накопителя без
 * своей задачи (task-card.js extTask) — «d:<вопрос «Решить»>», «j:<поручение агенту>», «b:<закупка>», «r:<пункт Восстановления>»,
 * их id — любые символы (вопрос из Telegram — «tg:123:45»), в адресе закодированы. Не ключ задачи → "".
 */
const EXT_KEY = /^[djbr]:[^\s/]{1,160}$/;
export const taskHash = (key) => {
  const k = String(key || "");
  if (/^[wps]:[\w-]{1,64}$/.test(k)) return "#task/" + k;
  return EXT_KEY.test(k) ? "#task/" + k[0] + ":" + encodeURIComponent(k.slice(2)) : "";
};
/** Адрес → ключ задачи или null. Экран под окном задачи — последний сохранённый (startRoute берёт его из localStorage). */
export function parseTask(hash) {
  let s = String(hash || "");
  try { s = decodeURIComponent(s); } catch { return null; }
  const m = /^#?task\/(.+)$/.exec(s);
  if (!m) return null;
  return /^[wps]:[\w-]{1,64}$/.test(m[1]) || EXT_KEY.test(m[1]) ? m[1] : null;
}

/** Тот же ли экран (для «Назад»: не перерисовывать зря). */
export const sameRoute = (a, b) => !!a && !!b && a.tab === b.tab && (a.person || null) === (b.person || null)
  && (a.tab !== "home" || !a.screen || !b.screen || a.screen === b.screen) && (a.tab !== "agents" || (a.sub || "") === (b.sub || "")) && (a.tab !== "rec" || (a.sub || "") === (b.sub || ""));
