// Заголовок задачи на экране — ОДНА функция для всех мест (Накопитель / «Компания», «В работе», «Задачи» v3, Доска, фокус,
// режим разработки, окно задачи, выбор роли, «Поручить агенту»).
// Правило Владимира 31.10 (docs/design-rules.md, раздел 3): служебные префиксы в квадратных скобках («[Люди]», «[Цели]»,
// «[Знание]», «[Мои бизнесы]», «[Портфель]», «[CRM]»…) текстом не показываем — вместо них маленький значок Lucide
// с подписью для диктора (aria-label) и подсказкой (title). Данные не меняются: префикс остаётся в заголовке накопителя.
// Только логика и строки, без DOM; проверки — tests/task_title_test.ts. Иконки (TITLE_ICONS) — в общий набор app.js.

/** Иконки Lucide для префиксов (users, user, target, book-open, briefcase, chart-pie, code, bot, route, scale, calendar, mail,
 *  shopping-cart, lightbulb, trophy, shield, video, tag). Ключи с «tg_», чтобы не пересекаться с остальным набором. */
export const TITLE_ICONS = {
  tg_users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  tg_user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  tg_target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  tg_book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  tg_brief: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
  tg_pie: '<path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"/><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/>',
  tg_code: '<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>',
  tg_bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
  tg_route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  tg_scale: '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
  tg_cal: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  tg_mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  tg_cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  tg_bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  tg_trophy: '<path d="M10 14.66v1.626a2 2 0 0 1-.976 1.696A5 5 0 0 0 7 21.978"/><path d="M14 14.66v1.626a2 2 0 0 0 .976 1.696A5 5 0 0 1 17 21.978"/><path d="M18 9h1.5a1 1 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"/><path d="M6 9H4.5a1 1 0 0 1 0-5H6"/>',
  tg_shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  tg_video: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  tg_tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
};

// префикс → значок; порядок важен (первое совпадение). Неизвестный префикс — tg_tag (подпись всё равно в aria-label / title).
const RULES = [
  [/^(люди|сотрудник|кадры|команд|персонал|hr\b|agent-hr|менеджер|бригад|brygad|оценщик|ekip)/i, "tg_users"],
  [/^(паш|паве|pawe|мачей|maciej|кристин|kristin|анн|ann[ay]\b|александр|aleksandr|богдан|данил|юр[аи]\b)/i, "tg_user"],
  [/^(цел|спринт|итог|план|стратег)/i, "tg_target"],
  [/^(знани|база знаний|ceoroom \/ знания|ментор|обучен|школ)/i, "tg_book"],
  [/^(портфел|финанс|деньг|ресурс|wydajno|бюджет)/i, "tg_pie"],
  [/^(мои бизнес|бизнес|проект|projekt|продукт|автосервис|питомник|филиал|катовице|франшиз|ниш)/i, "tg_brief"],
  [/^(агент|альбин|светлан|мозг|директор|новост|ии\b|ai\b|бот)/i, "tg_bot"],
  [/^(\d+\s*)?(штурман|маршрут)/i, "tg_route"],
  [/^(core|crm|erp|ceoroom|код|систем|github|инфра|дизайн|кабинет|карта системы|доступ|задачи|пульт|теребот|почта сервер)/i, "tg_code"],
  [/^(решени)/i, "tg_scale"],
  [/^(собрани|встреч|вечер|операционный ритм|регламент|календар)/i, "tg_cal"],
  [/^(почта|оферт|письм|запросы апдейтов)/i, "tg_mail"],
  [/^(закупк)/i, "tg_cart"],
  [/^(иде)/i, "tg_bulb"],
  [/^(игра|хамелеон|звани)/i, "tg_trophy"],
  [/^(безопасн)/i, "tg_shield"],
  [/^(youtube|ютуб)/i, "tg_video"],
];
/** Значок для префикса «[Люди]» → "tg_users". */
export function tagIcon(name) {
  const s = String(name || "").trim();
  for (const [re, ic] of RULES) if (re.test(s)) return ic;
  return "tg_tag";
}

const PREFIX = /^\s*\[([^\]\n]{1,60})\]\s*/;
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}️‍⃣]/gu;
// метки маскировки витрины рабочей системы (maskPII): в заголовке — словом без скобок, секрет — убрать
const MASKS = { "ссылка": "ссылка", "email": "почта", "адрес": "адрес", "gps": "место", "секрет": "" };
const MASK_RE = /\[(ссылка|email|адрес|gps|секрет)\]/g;
const clean = (s) => s.replace(EMOJI, "").replace(MASK_RE, (_m, k) => MASKS[k]).replace(/\s{2,}/g, " ").replace(/\s+([:,.;])/g, "$1").trim();
/**
 * «[Люди] [Идея] Паша: …» → { text: "Паша: …", tags: ["Люди", "Идея"] } (не больше 3 префиксов подряд в начале).
 * Эмодзи в заголовке не показываем («[CORE] 🛠 Maciej: …» → «Maciej: …»), метки маскировки «[ссылка]» — словом.
 */
export function splitTitle(s) {
  let text = String(s ?? "");
  const tags = [];
  let m;
  for (;;) {
    text = text.replace(/^[\s\p{Extended_Pictographic}️‍]+/u, "");
    if (tags.length >= 3 || !(m = PREFIX.exec(text)) || Object.hasOwn(MASKS, m[1].trim())) break;
    tags.push(m[1].trim()); text = text.slice(m[0].length);
  }
  text = clean(text);
  return { text: text || clean(String(s ?? "")) || String(s ?? "").trim(), tags: text ? tags : [] };
}
/**
 * Служебная строка описания задачи, а не шаг «Что сделать»: «task:<uuid>», «2026-10-13 21:04 · <ссылка>», строка из одной
 * ссылки или метки маскировки. Ссылки показываются отдельно (kanban.js linksOf), uuid — просто скрываем.
 */
export function isServiceLine(l) {
  const s = String(l ?? "").trim();
  return !s || /^task:\s*\S*$/i.test(s) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
    || /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?\s*·\s*(?:\[(?:ссылка|секрет)\]|https?:\/\/\S+)\s*$/i.test(s)
    || /^(?:\[(?:ссылка|секрет)\]|https?:\/\/\S+)$/i.test(s);
}
/** Текст без префиксов — для подписей, aria-label, «почему эта». */
export const plainTitle = (s) => splitTitle(s).text;

/** Обрезка по границе слова (как shortTitle главного экрана). */
function cut(t, max) {
  if (!max || t.length <= max) return t;
  const c = t.slice(0, max), sp = c.lastIndexOf(" ");
  return (sp > max * 0.6 ? c.slice(0, sp) : c).replace(/[\s,.;:—-]+$/, "") + "…";
}
/**
 * HTML заголовка: значки префиксов (до 2 разных) + текст. I(name) — функция иконок приложения, esc — экранирование.
 * max — обрезать текст по границе слова. Значок — <span class="tt-ic" role="img" aria-label="Люди" title="Люди">.
 */
export function titleHtml(s, { I, esc, max = 0 }) {
  const { text, tags } = splitTitle(s);
  const seen = new Set();
  const icons = tags.filter((n) => { const ic = tagIcon(n); if (seen.has(ic) || seen.size >= 2) return false; seen.add(ic); return true; })
    .map((n) => `<span class="tt-ic" role="img" aria-label="${esc(n)}" title="${esc(n)}">${I(tagIcon(n))}</span>`).join("");
  return icons + esc(cut(text, max));
}
