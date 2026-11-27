// CEOroom v1 — календарь + накопитель + «Спросить». Без сборки: supabase-js (vendor/supabase.js) + этот модуль.
// Данные — функции приватного проекта owner-app-data и owner-ask с JWT владельца (вход по коду на почту + TOTP).
// «Говорить» — живой разговор со Светланой: voice.js (функция owner-voice); из задачи (фокус, режим разработки) — с её контекстом.
// Диктовка — микрофон у каждого поля ввода: dictate.js (функция owner-transcribe, mode=dictate).
// «Утро» — режим утра: окно поверх всего, пока не пройдены шаги (музыка, «Как спал» + Garmin): morning.js; плейлист — music.js.
// «Письма» — черновики Светланы с kontakt@florakovalev.com, отправка только кнопкой владельца: mail.js (функция owner-mail).
// «Восстановление» — агент разгрузки (чек-ин дня голосом, бриф, неделя, выходные) колонкой на столе: recovery.js.
// «Безопасность» — что сменить (задачи «Безопасность: …») и реестр ключей без значений: security.js.
// «Записи» — записи с iPhone, которые пришли сами (Летописец): список, итог, поручения «В накопитель», красная строка: records.js.
// «Агенты» — задачи, порученные агентам (Альбина, Светлана, поиск гостей YouTube), что ждёт решения: колонка на доске, agents.js.
// «Доска» — канбан всех задач накопителя (Новое / В работе / Ждёт меня / Готово; Система / Компания) и режим фокуса
// на одной задаче (история, прогресс, ссылки, «написать главному чату», помидор): kanban.js.
// v3 «Пункт управления» (31.10, макет (закрытая папка)/redesign-apple/v3): стартовый экран и экраны «Задачи» (канбан с ролями),
// «Разработка» (режим FDE, 3–5 задач с Claude), «Ещё» (прежние Календарь / Доска / Накопитель / Безопасность): home.js + roles.js,
// вёрстка home.css; тема Светлая / Средняя / Тёмная — <html data-theme> (localStorage ceoroom.theme), действует и на прежние экраны.
// Режим разработки (только localhost и ?dev=1): запросы идут на локальный scripts/dev-server.py, который сам
// добавляет служебный ключ; в браузер ключ не попадает.

import { endVoice, flushVoiceDiag, openVoice, voiceActive } from "./voice.js";
import { initDictate, stop as stopDictation } from "./dictate.js";
import { createWorkSource, hhmm, isWorkId, WORK_POLL_MS, workTaskAction } from "./work-tasks.js";
import { musicOn, stopMusic } from "./music.js";
import { checkMorning, initMorning, morningOpen, openMorning, stopMorningRec } from "./morning.js";
import { authedFetch, currentSession, idbStore, isForeignOrigin, isTransient, mirroredStorage, storedSession } from "./session.js";
import { albinaLive, createAlbina, stats as albinaStats } from "./albina.js";
import { AGENT_ICONS, createAgents, JOB_ST, keyOfRef } from "./agents.js";
import { CAB_ICONS } from "./agents-cabinet.js";
import { isServiceLine, TITLE_ICONS, titleHtml } from "./task-title.js";
import { createMail } from "./mail.js";
import { createYoutube } from "./youtube.js";
import { createRecords, REC_ICONS } from "./records.js";
import { hiddenCount, hideItem, loadHidden, loadWaiting, saveHidden, visibleItems } from "./waiting.js";
import { createSecurity, isSecurityTask, SEC_ICONS } from "./security.js";
import { createKanban, KB_ICONS } from "./kanban.js";
import { bindRecovery, initRecovery, loadRecovery, recoveryBody, recoveryCards, recoveryClick, recoveryName, recoveryPending, recoveryScore, stopRecoveryRec } from "./recovery.js";
import { createNakopitel, MINE_COLS, NK_ICONS } from "./nakopitel.js";
import { createHome, V3_TABS } from "./home.js";
import { FOKUS_ICONS } from "./fokusnik.js";
import { applyTheme, loadTheme, ROLE_ICONS, saveTheme } from "./roles.js";
import { homeScreen, isHomeScreen, parseRoute, parseTask, routeHash, sameRoute, startRoute, taskHash } from "./route.js";
import { hcalHtml, HOME3_ICONS, HOUR_PX, moreSheetHtml, nextTheme, pmModel, sidebarHtml, startHour, tabbarHtml } from "./home3.js";
import { extTask, isExtKey, taskCardHtml, TK_ICONS } from "./task-card.js";
import { aboutOf, docsMeta, openDoc, voiceLines } from "./task-about.js";
import { taskContext } from "./voice-logic.js";

// Тестовая версия (test.ceoroom.pages.dev) отличается во вкладке: оранжевая иконка «ТЕСТ» и приставка в заголовке (Владимир 01.11).
if (location.hostname.startsWith("test.")) {
  document.title = "ТЕСТ · " + document.title;
  // каждой иконке — оранжевая пара того же размера: icons/icon-32.png → icons/icon-test-32.png, favicon.ico → icons/icon-test.ico
  const TEST_ICON = { "favicon.ico": "icons/icon-test.ico", "icons/icon.svg": "icons/icon-test.svg", "icons/icon-16.png": "icons/icon-test-16.png",
    "icons/icon-32.png": "icons/icon-test-32.png", "icons/apple-touch-icon.png": "icons/apple-touch-icon-test.png", "manifest.webmanifest": "manifest-test.webmanifest" };
  for (const l of document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')) {
    const to = TEST_ICON[l.getAttribute("href")];
    if (to) l.href = to;
  }
}

const CFG = window.CEOROOM;
const TZ = "Europe/Warsaw";
const DEV = ["localhost", "127.0.0.1"].includes(location.hostname) && new URLSearchParams(location.search).has("dev");
const AUTH_KEY = "ceoroom-auth";
let lsOk = null; try { lsOk = localStorage; } catch { /* хранилище запрещено */ }
// сессия: localStorage + запасная копия в IndexedDB (если Chrome потеряет localStorage — вход поднимется из копии)
const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.publishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: AUTH_KEY, storage: mirroredStorage(lsOk, idbStore()) },
});
// попросить браузер не вычищать хранилище сайта (вход, копия входа) при нехватке места
const keepStorage = () => { try { navigator.storage?.persist?.().catch(() => {}); } catch { /* старый браузер */ } };
// не основной сайт (localhost:8787 без ?dev=1, превью-ветка): у каждого адреса свой вход — показываем путь на основной
const FOREIGN = !DEV && isForeignOrigin(location.origin, CFG.appOrigin);
// вход сохранён на устройстве (supabase-js держит его при временном сбое и удаляет, только если refresh-токен недействителен)
const hasStored = () => { try { return !!storedSession(localStorage, AUTH_KEY); } catch { return false; } };
const root = document.getElementById("root");

// ── иконки (Lucide) ──
const P = {
  cal: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  calx: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m14 14-4 4"/><path d="m10 14 4 4"/>',
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>', down: '<path d="m6 9 6 6 6-6"/>', up: '<path d="m18 15-6-6-6 6"/>',
  spark: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  cal_in: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  stop: '<rect width="14" height="14" x="5" y="5" rx="2"/>',
  up_t: '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
  down_t: '<path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  unplug: '<path d="m19 5 3-3"/><path d="m2 22 3-3"/><path d="M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z"/><path d="M7.5 13.5 10 11"/><path d="M10.5 16.5 13 14"/><path d="m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z"/>',
  voice: '<path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/>',
  note: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  msg: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  work: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
  tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
  msgsq: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  listc: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',
  text: '<path d="M15 12H3"/><path d="M17 18H3"/><path d="M21 6H3"/>',
  hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
  alert: '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  shuffle: '<path d="m18 14 4 4-4 4"/><path d="m18 2 4 4-4 4"/><path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22"/><path d="M2 6h1.972a4 4 0 0 1 3.6 2.2"/><path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"/>',
  volume: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  paperclip: '<path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551"/>',
  pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  link: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
};
Object.assign(P, REC_ICONS, SEC_ICONS, AGENT_ICONS, CAB_ICONS, KB_ICONS, ROLE_ICONS, FOKUS_ICONS, TITLE_ICONS, NK_ICONS, TK_ICONS, HOME3_ICONS);
// тема v3: Светлая / Средняя / Тёмная (выбор в «Пункте управления»), до первой отрисовки
let THEME = loadTheme();
applyTheme(THEME);
const I = (n, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ── роли ──
const ROLES = ["specialist", "manager", "owner", "recovery"];
const ROLE = { specialist: "специалист", manager: "менеджер", owner: "собственник", recovery: "восстановление" };
const RC = { specialist: "var(--spec)", manager: "var(--mgr)", owner: "var(--own)", recovery: "var(--rec)" };
const rtag = (r) => r ? `<i style="background:${RC[r]}"></i>${ROLE[r]}` : `<i style="background:var(--none)"></i>без роли`;

// ── время по Варшаве ──
const fmtParts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
function wp(isoOrMs) {
  const p = {};
  for (const x of fmtParts.formatToParts(new Date(isoOrMs))) if (x.type !== "literal") p[x.type] = x.value;
  return { day: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute };
}
const todayW = () => wp(Date.now()).day;
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const dow = (d) => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7; // 0 = пн
const monday = (d) => addDays(d, -dow(d));
const WD = ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"];
const MON = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const MON1 = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const dnum = (d) => +d.slice(8, 10), dmon = (d) => +d.slice(5, 7) - 1, dyear = (d) => +d.slice(0, 4);
const hm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const tstr = (iso) => hm(wp(iso).min);
const dur = (min) => (min >= 60 ? `${Math.floor(min / 60)} ч${min % 60 ? " " + (min % 60) + " мин" : ""}` : `${min} мин`);
const durShort = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const dayLabel = (d) => `${dnum(d)} ${MON[dmon(d)]}`;
const WDL = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];

// ── состояние ──
const R0 = startTab(); // экран из адреса (#inbox…) или последний открытый — обновление страницы не выкидывает на «Пункт управления»
const S = {
  session: null, email: "", tab: R0.tab, view: localGet("view") || "week", anchor: todayW(),
  cal: null, calErr: null, tasks: null, tasksErr: null, menu: false,
  ask: { open: false, items: [] }, roleFor: null,
  mm: null, desk: null, deskErr: null, person: R0.person, card: parseTask(location.hash), cols: {}, drag: null, cardDocs: null, taskPushed: false, backPending: false,
  wait: null, waitErr: null, waitAt: 0, waitHidden: loadHidden(),
  // главная, три экрана (app/home3.js): экран (#home/cal|focus|company), вид календаря День / Неделя, меню слева свёрнуто
  hs: homeScreen(location.hash, localGet("hscreen")), hview: localGet("hview") === "day" ? "day" : "week", sbMini: localGet("sbmini") === "1", hcScrolled: "",
};
// «Альбина» — закупки как в ERP (app/albina.js); колонка «Закупки» Накопителя, окно закупки — в #layer
const albina = createAlbina({ api, I, esc, toast, closeLayer, onChange: () => { if (S.tab === "inbox" && !S.person) renderMain(); extRefresh(); } });
// «Безопасность» — раздел целиком в app/security.js; карточки задач и их кнопки — те же, что на доске (cardHtml, taskAct)
const security = createSecurity({ api, I, esc, toast, errText: (e) => errText(e), onChange: () => { if (S.tab === "sec") renderMain(); else renderSide(); } });
// «Письма» Светланы (app/mail.js): блок в окне Светланы и «Спросить», красная строка и плитка над доской «Задачи»
const mail = createMail({ api, I, esc, toast, onChange: () => { if (S.tab === "inbox" && !S.person) renderMain(); } });
// YouTube (owner-youtube): красная строка над доской «Задачи», только если источник сломан / не обновляется (app/youtube.js)
const youtube = createYoutube({ api, I, esc, toast, onChange: () => { if (S.tab === "inbox" && !S.person) renderMain(); } });
// «Записи» (app/records.js): экран «#rec» / «#rec/<id>»; красная строка над Накопителем, если поток записей сломан
const recs = createRecords({ api, I, esc, toast, errText: (e) => errText(e), isOpen: () => S.tab === "rec",
  onChange: () => { if (S.tab === "rec" || (S.tab === "inbox" && !S.person)) renderMain(); } });
if (R0.tab === "rec") recs.setRoute(R0.sub || ""); // обновил страницу на записи — она и откроется
// «Агенты» (app/agents.js, кабинет — app/agents-cabinet.js): вкладка «agents» (#agents…), окно поручения в #layer, «Поручить агенту»
// в окне задачи, метка агента на карточке
const agents = createAgents({ api, I, esc, toast, errText: (e) => errText(e), openTask: (k) => openCard(k), findTask: (k) => findTask(k), albinaLive, albinaStats,
  closeLayer: () => closeLayer(), nav: () => { if (S.tab !== "agents") goTab("agents"); else renderMain(); },
  onChange: () => { if ((S.tab === "inbox" && !S.person) || S.tab === "home" || S.tab === "agents") renderMain(); else renderSide(); renderNav(); extRefresh(); } });
if (R0.tab === "agents") agents.setRoute(R0.sub || ""); // обновил страницу на карточке агента — она и откроется
// «Доска» + режим фокуса (app/kanban.js): задачи — S.work.all (накопитель целиком), свои клики и клавиши
const kanban = createKanban({ api, I, esc, toast, errText: (e) => errText(e), work: () => S.work, isOpen: () => S.tab === "board" || S.tab === "inbox" || V3_TABS.has(S.tab),
  repaint: () => { if (S.tab === "board" || S.tab === "inbox" || V3_TABS.has(S.tab)) renderMain(); renderChrome(); }, onTask: (t) => putWorkTask(t),
  // v3: роль, «почему эта», следующая задача Фокусника и время по ролям — home.js / roles.js
  roleInfo: (t) => home.roleInfo(t), pickRole: (t) => home.openPicker(t), pickNext: (id) => home.pickNext(id),
  track: (t, src) => home.track(t, src), untrack: () => home.untrack(), onAct: () => { if (V3_TABS.has(S.tab) || S.tab === "inbox") renderMain(); },
  fokusLog: (kind, t) => home.fokusLog(kind, t), // «Фокусник»: взял / готово / пауза — след на его карточке
  openVoice: (task) => { closeLayer(); openVoice({ api, I, esc, toast, mail }, { task }); } });
// «Пункт управления» и экраны v3 (app/home.js)
const home = createHome({ api, I, esc, toast, errText: (e) => errText(e), kanban, work: () => S.work, tab: () => S.tab, today: () => todayW(),
  personal: () => (S.tasks?.tasks || []).filter((t) => t.source !== "work"),
  waitCount: () => (S.wait ? visibleItems(S.wait.items, S.waitHidden).length : null), agents: () => agents.list(), recovery: () => recoveryScore(),
  onWork: (t) => putWorkTask(t), onPersonal: (t) => putPersonal(t), refresh: () => loadTasks(true), repaint: () => { if (V3_TABS.has(S.tab) || S.tab === "inbox") renderMain(); if (S.card) renderCard(); },
  go: (tab) => goTab(tab), agentsReload: () => agents.load(true), openAsk: () => openAsk(), openVoice: (task) => { closeLayer(); openVoice({ api, I, esc, toast, mail }, { task }); }, openCard: (key) => openCard(key),
  theme: () => THEME, setTheme: (id) => { THEME = saveTheme(id); applyTheme(THEME); renderNav(); },
  // главная, три экрана (app/home3.js)
  isDesk: () => isDesk(), screen: () => S.hs, setScreen: (id) => setScreen(id), calendar: (o) => homeCal(o), dayInfo: () => dayInfo(),
  pm: () => pmModel({ staff: staffTasks(), depts: S.desk?.depts || [], connected: !!S.desk?.staff?.connected, waitN: S.wait ? visibleItems(S.wait.items, S.waitHidden).length : null, today: todayW() }),
  nkEmbed: () => nk.view({ embed: true }) });
setInterval(() => home.tick(), 1000);
setInterval(() => { if (S.tab === "home" && document.visibilityState === "visible") tickNow(); }, 60_000);
// «Накопитель» вид 3b (app/nakopitel.js): Мои / Сотрудники, колонки вбок как в Todoist, карточка 112 px. Данные — те же, что у прежнего стола.
const nk = createNakopitel({ I, esc, today: () => todayW(),
  src: () => ({ work: S.work || { tasks: [], all: [] }, personal: myTasks().filter((t) => t.source !== "work"), focus: kanban.focusData(), roles: home.roles(),
    wait: S.wait ? visibleItems(S.wait.items, S.waitHidden) : null, jobs: agents.jobs(), agentName: (k) => agents.nameOf(k), jobFor: (k) => agents.jobForTask(k),
    buys: albina.cards(), rest: recoveryCards(), today: todayW(), now: Date.now() }),
  staff: () => (S.desk?.staff?.connected ? S.desk.staff.tasks : []), depts: () => S.desk?.depts || [],
  staffState: () => ({ connected: !!S.desk?.staff?.connected, loading: !S.desk && !S.deskErr, error: S.deskErr || S.desk?.staff?.error || "" }),
  workNote: () => { const w = S.work; return S.tasksErr ? S.tasksErr.replace(/<[^>]+>/g, "") : !w ? "Загружаю накопитель…" : !w.connected ? `Накопитель сейчас не ответил (${w.error || "нет данных"}). Обновлю сам.` : w.stale ? `Данные на ${hhmm(w.at)}: рабочая система сейчас не ответила.` : ""; },
  waitNote: () => { const w = S.wait; if (S.waitErr) return "Список не загрузился. Обновлю сам."; if (!w) return "Загружаю…"; const off = [!w.tasks?.connected ? "задачи" : "", !w.tg?.connected ? "Telegram" : ""].filter(Boolean); return off.length ? "Не подключено: " + off.join(", ") : ""; },
  hiddenWait: () => (S.wait ? hiddenCount(S.wait.items, S.waitHidden) : 0), agentsOn: () => true,
  alerts: () => mail.boardHtml() + youtube.boardHtml() + recs.boardHtml() + (albina.isDemo() ? `<p class="nk-focus">${I("box")}<span>Закупки — примеры: витрина Альбины ещё не подключена</span></p>` : ""),
  theme: () => THEME,
  hideWait: (id) => { S.waitHidden = hideItem(S.waitHidden, id); saveHidden(S.waitHidden); toast("Убрал из «Решить»"); },
  restBody: () => recoveryBody(), restBind: () => bindRecovery(),
  addTask: (f) => addTask(f), closeLayer: () => closeLayer(), repaint: () => { if ((S.tab === "inbox" && !S.person) || S.tab === "home") renderMain(); },
  // перетаскивание (01.11): правило и действие — те же, что у прежнего стола (dropAct / taskAct)
  dropAct: (key, col) => dropAct(key, col), move: (key, act) => taskAct(key, act),
  // панель Фокусника справа: задачи и время по ролям — home.js (тот же rankTasks, что «Сейчас»)
  fokus: () => home.panel(), take: (id) => home.take(id), fkSkip: (x) => home.fokusSkip(x) });
/** Новая личная задача из Накопителя: срок, приоритет, роль (017), «сразу в работу». → созданная задача | false. */
async function addTask(f) {
  if (!S.tasks) return false;
  const due = f.due === "today" ? todayW() : f.due === "tomorrow" ? addDays(todayW(), 1) : null;
  try {
    let j = await api("owner-app-data", { action: "task_create", title: f.title, detail: f.detail || null, priority: f.prio || "p4", due,
      ...(["owner", "manager", "specialist"].includes(f.role) ? { role: f.role } : {}) });
    if (f.where === "work") j = await api("owner-app-data", { action: "task_update", id: j.task.id, work: true }).catch(() => j);
    if (f.role) await api("owner-app-data", { action: "task_role", ref: "p" + j.task.id, role: f.role }).then(() => { const r = home.roles(); if (r?.connected) r.tasks["p" + j.task.id] = { role: f.role, by: "owner" }; }).catch(() => {});
    S.tasks.tasks.unshift(j.task); toast("Добавил: " + j.task.title); renderChrome();
    return j.task; // Накопитель (03.11): по id ставит новую первой в колонке и листает к ней
  } catch (er) { toast(errText(er)); return false; }
}
function putPersonal(t) {
  if (!t || !S.tasks) return;
  const i = S.tasks.tasks.findIndex((x) => x.source !== "work" && x.id === t.id);
  if (i >= 0) S.tasks.tasks[i] = t; else S.tasks.tasks.unshift(t);
}
function goTab(tab) {
  if (S.more) closeLayer();
  S.tab = tab; localSet("tab", S.tab); if (tab === "inbox") S.person = null; if (tab === "sec") security.load(); if (tab === "rec") recs.load(true);
  renderChrome(); renderMain();
  const m = document.getElementById("main"); if (m && (V3_TABS.has(tab) || tab === "agents")) m.scrollTop = 0;
  if (S.cal && S.calWant !== calWant()) loadCal(); // главная — всегда неделя, «Календарь» в виде «3 дня» — три дня
}
/** Обновлённая задача накопителя (из фокуса) → и в «Доску» (S.work.all), и на стол (S.tasks), если она там есть. */
function putWorkTask(t) {
  if (!t || !S.work) return;
  const put = (arr) => { if (!arr) return; const i = arr.findIndex((x) => x.id === t.id); if (i >= 0) arr[i] = t; };
  put(S.work.all); put(S.work.tasks); put(S.tasks?.tasks);
}
/** Стартовый экран: из адреса (#inbox, #tasks…), иначе последний открытый (localStorage), иначе «Пункт управления» (app/route.js).
 *  Для локальной проверки (?dev=1) сильнее всего ?s=home|tasks|dev|more|cal|board|inbox|sec. */
function startTab() {
  const s = DEV ? new URLSearchParams(location.search).get("s") : null;
  if (s && (V3_TABS.has(s) || ["cal", "board", "inbox", "sec", "agents", "rec"].includes(s))) return { tab: s, person: null };
  return startRoute(location.hash, localGet("route"));
}
/** Текущий экран → в адрес (новая запись истории — для «Назад») и в localStorage. Первый раз — без новой записи. */
function syncRoute() {
  const base = routeHash(S.tab, S.person, S.tab === "home" ? S.hs : S.tab === "agents" ? agents.route() : S.tab === "rec" ? recs.route() : null); if (!base) return;
  localSet("route", base);
  if (S.backPending) return; // окно задачи закрыто «назад» по истории — адрес сменит сам браузер
  // открытая задача — «#task/<ключ>» поверх экрана (app/route.js); открыл — новая запись истории, листал / закрыл — та же
  const h = (S.card && taskHash(S.card)) || base, onTask = !!parseTask(location.hash);
  if (h === location.hash) return;
  try {
    const u = location.pathname + location.search + h;
    const push = parseTask(h) ? !onTask : !onTask && !!parseRoute(location.hash);
    if (push) history.pushState(null, "", u); else history.replaceState(null, "", u);
    S.taskPushed = parseTask(h) ? push || S.taskPushed : false;
  } catch { /* без истории — останется localStorage */ }
}
/** «Назад» / «Вперёд» браузера или правка адреса руками → открыть тот экран. */
function onRoute() {
  const wasBack = S.backPending; S.backPending = false;
  if (!document.getElementById("main")) return;
  if (wasBack && !S.card) { syncRoute(); return; } // окно задачи закрыто кнопкой: история вернулась, экран уже нужный
  const tk = parseTask(location.hash);
  if (tk) { if (S.card !== tk) { S.taskPushed = false; openCard(tk); } return; } // «Вперёд» к задаче или адрес задачи руками
  if (S.card) { S.taskPushed = false; closeLayer(); } // «Назад» из окна задачи
  const r = parseRoute(location.hash);
  if (r?.screen && S.tab === "home" && r.screen !== S.hs) { S.hs = r.screen; localSet("hscreen", S.hs); renderMain(); return; } // «Назад» между экранами главной
  if (r?.tab === "agents") { // кабинет «Агенты»: канбан / карта / карточка агента — в адресе (#agents/<ключ>)
    if (S.tab === "agents" && (r.sub || "") === agents.route()) return;
    closeLayer(); agents.setRoute(r.sub || ""); if (S.tab === "agents") renderMain(); else goTab("agents"); return;
  }
  if (r?.tab === "rec") { // «Записи»: список / итог записи (#rec/<id>)
    if (S.tab === "rec" && (r.sub || "") === recs.route()) return;
    closeLayer(); recs.setRoute(r.sub || ""); if (S.tab === "rec") renderMain(); else goTab("rec"); return;
  }
  if (!r || sameRoute(r, { tab: S.tab, person: S.person, screen: S.hs })) return;
  if (r.screen) { S.hs = r.screen; localSet("hscreen", S.hs); }
  closeLayer();
  if (r.person) { S.tab = "inbox"; S.person = r.person; renderChrome(); renderMain(); } else goTab(r.tab);
}
addEventListener("popstate", onRoute);
addEventListener("hashchange", onRoute);
function localGet(k) { try { return localStorage.getItem("ceoroom." + k); } catch { return null; } }
function localSet(k, v) { try { localStorage.setItem("ceoroom." + k, v); } catch { /* приватный режим */ } }
const isDesk = () => matchMedia("(min-width:900px)").matches;

// ── сеть ──
async function api(fn, body) {
  const multipart = body instanceof FormData;
  const headers = multipart ? {} : { "Content-Type": "application/json" };
  const payload = multipart ? body : JSON.stringify(body);
  const post = async (url, h) => {
    const r = await fetch(url, { method: "POST", headers: h, body: payload });
    return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({ error: "http_" + r.status })) };
  };
  let res;
  if (DEV) res = await post(`/dev-api/${fn}`, headers);
  else {
    // токен просрочен/не принят → один раз обновить и повторить; временный сбой → «нет связи», но не экран входа
    try {
      res = await authedFetch(sb.auth, hasStored, (tok) =>
        post(`${CFG.supabaseUrl}/functions/v1/${fn}`, { ...headers, Authorization: "Bearer " + tok, apikey: CFG.publishableKey }));
    } catch (e) {
      if (e.message === "no_session") await boot();
      throw e;
    }
  }
  const j = res.body;
  if (!res.ok || j.error) { const e = new Error(j.error || "http_" + res.status); e.status = res.status; e.body = j; throw e; }
  return j;
}
const ERR = {
  forbidden: "Нет доступа: войди заново.", offline: "Нет связи с сервером — вход сохранён, повтори чуть позже.", rate_limited: "Слишком много вопросов за час — попробуй позже.", stt_failed: "Не удалось расшифровать голос.",
  audio_too_big: "Запись слишком длинная.", ai_failed: "ИИ сейчас не ответил — попробуй ещё раз.", search_failed: "Поиск сейчас не сработал.",
  not_found: "Задача не найдена — нажми «Обновить».", bad_state: "Задача уже в другом статусе — нажми «Обновить».",
  too_long: "Вопрос слишком длинный.", empty: "Пустой вопрос.", daily_limit: "Лимит ИИ на сегодня исчерпан — завтра снова.", internal_error: "Ошибка на сервере.", invalid_request: "Неверный запрос.",
};
const errText = (e) => ERR[e?.message] || (/^feed_error/.test(String(e?.message || "")) ? "Рабочая система не ответила — попробуй ещё раз." : null) || (String(e?.message || "").startsWith("http_") || e instanceof TypeError ? "Нет связи с сервером." : "Ошибка: " + esc(e?.message || e));
function toast(msg) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// ════════════════ вход ════════════════
function loginCard(inner) {
  root.innerHTML = `<div class="login"><div class="lcard"><div class="logo"><span class="mk">${I("cal")}</span>CEOroom</div>${inner}</div></div>`;
}
function showEmail(msg = "", err = false) {
  const away = FOREIGN ? `<div class="lwarn"><b>Это не основной CEOroom</b> (${esc(location.host)}). У каждого адреса свой вход;
    постоянный вход — только на основном сайте.</div><a class="btn pri block" href="${esc(CFG.appOrigin)}/">Открыть основной CEOroom</a>
    <p class="lsub">Или войти здесь (для проверки):</p>` : "";
  loginCard(`<h1>Вход</h1>${away}<p>Пришлём код на почту. Вход только для владельца.</p>
    <form id="f-email"><label class="sr" for="em">Почта</label>
    <input id="em" class="field" type="email" autocomplete="email" inputmode="email" required placeholder="Почта" value="${esc(S.email)}">
    <button class="btn ${FOREIGN ? "ghost" : "pri"} block" id="b-send">Получить код</button></form>
    <button class="btn ghost block" id="b-have" hidden>У меня уже есть код из письма</button><div class="lmsg ${err ? "err" : ""}" id="lmsg">${esc(msg)}</div>`);
  document.getElementById("b-have").onclick = () => {
    const em = document.getElementById("em").value.trim().toLowerCase();
    if (em) { S.email = em; showCode(); }
  };
  document.getElementById("f-email").onsubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById("em").value.trim().toLowerCase();
    const b = document.getElementById("b-send"); b.disabled = true;
    const m = document.getElementById("lmsg"); m.className = "lmsg"; m.textContent = "Отправляю…";
    const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
    b.disabled = false;
    if (error) {
      m.className = "lmsg err";
      m.textContent = /signup|not allowed|not found/i.test(error.message) ? "Эта почта не подходит для входа."
        : /rate|seconds|too many/i.test(error.message) ? "Писем с кодом слишком много (Supabase: не больше 2 в час). Код из последнего письма действует 15 минут — введи его." : "Не получилось: " + error.message;
      if (/rate|seconds|too many/i.test(error.message)) document.getElementById("b-have").hidden = false;
      return;
    }
    S.email = email; showCode();
  };
}
function showCode(msg = "", err = false) {
  loginCard(`<h1>Код из письма</h1><p>Отправили на ${esc(S.email)}. Код действует 15 минут.</p>
    <form id="f-code"><label class="sr" for="cd">Код</label>
    <input id="cd" class="field code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,8}" maxlength="8" required placeholder="000000">
    <button class="btn pri block" id="b-ok">Войти</button></form>
    <button class="btn ghost block" id="b-back">Другая почта</button><div class="lmsg ${err ? "err" : ""}" id="lmsg">${esc(msg)}</div>`);
  document.getElementById("b-back").onclick = () => showEmail();
  document.getElementById("cd").focus();
  document.getElementById("f-code").onsubmit = async (e) => {
    e.preventDefault();
    const token = document.getElementById("cd").value.replace(/\D/g, "");
    const { error } = await sb.auth.verifyOtp({ email: S.email, token, type: "email" });
    if (error) return showCode(/expired|invalid/i.test(error.message) ? "Код неверный или устарел." : "Не получилось: " + error.message, true);
    await afterLogin();
  };
}
// Нет связи, но вход сохранён: не выкидываем на экран входа, ждём сеть и подключаемся сами.
let offlineTimer = null;
function showOffline() {
  S.offline = true;
  clearTimeout(offlineTimer);
  offlineTimer = setTimeout(() => { if (S.offline && document.visibilityState === "visible") boot(); }, 15_000);
  if (S.cal || S.tasks) { toast("Нет связи с сервером — подключусь сам."); return; }
  loginCard(`<h1>Нет связи</h1><p>Вход сохранён — заново входить не нужно. Подключусь сам, как появится сеть.</p>
    <button class="btn pri block" id="b-retry">Повторить</button>`);
  document.getElementById("b-retry").onclick = () => boot();
}
async function afterLogin() {
  const { data: aal, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) return isTransient(error) || hasStored() ? showOffline() : showEmail();
  if (aal?.currentLevel === "aal2") return startApp();
  if (!aal?.currentLevel) return showEmail();
  // список факторов идёт в сеть: при сбое — ждём связь, а не включаем второй фактор заново
  const { data: f, error: fe } = await sb.auth.mfa.listFactors();
  if (fe) return isTransient(fe) || hasStored() ? showOffline() : showEmail();
  const totp = (f?.totp || []).filter((x) => x.status === "verified");
  if (totp.length) return showMfa(totp[0].id);
  return showEnroll();
}
function showMfa(factorId, msg = "") {
  loginCard(`<h1>Второй фактор</h1><p>Код из приложения-аутентификатора.</p>
    <form id="f-mfa"><input id="mf" class="field code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required placeholder="000000">
    <button class="btn pri block">Подтвердить</button></form>
    <button class="btn ghost block" id="b-out">Выйти</button><div class="lmsg err">${esc(msg)}</div>`);
  document.getElementById("mf").focus();
  document.getElementById("b-out").onclick = logout;
  document.getElementById("f-mfa").onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: document.getElementById("mf").value.replace(/\D/g, "") });
    if (error) return showMfa(factorId, "Код не подошёл.");
    startApp();
  };
}
async function showEnroll(msg = "") {
  const { data: f } = await sb.auth.mfa.listFactors();
  for (const x of f?.all || []) if (x.factor_type === "totp" && x.status !== "verified") await sb.auth.mfa.unenroll({ factorId: x.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "CEOroom" });
  if (error) { loginCard(`<h1>Второй фактор</h1><div class="lmsg err">Не удалось начать: ${esc(error.message)}</div>`); return; }
  loginCard(`<h1>Включи второй фактор</h1><p>Отсканируй код в приложении-аутентификаторе (Google Authenticator, 1Password и т. п.) и введи 6 цифр. Это нужно один раз.</p>
    <img class="qr" alt="QR-код для аутентификатора" src="${esc(data.totp.qr_code)}">
    <div class="secret">${esc(data.totp.secret)}</div>
    <form id="f-en"><input id="en" class="field code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required placeholder="000000">
    <button class="btn pri block">Подтвердить</button></form><div class="lmsg err">${esc(msg)}</div>`);
  document.getElementById("f-en").onsubmit = async (e) => {
    e.preventDefault();
    const { error: ve } = await sb.auth.mfa.challengeAndVerify({ factorId: data.id, code: document.getElementById("en").value.replace(/\D/g, "") });
    if (ve) { const el = document.querySelector(".lmsg"); el.textContent = "Код не подошёл — попробуй следующий."; return; }
    startApp();
  };
}
// «Выйти» — только на этом устройстве (scope local); вход на других устройствах остаётся.
async function logout() { stopDictation(); stopMusic(); stopRecoveryRec(false); stopMorningRec(false); await sb.auth.signOut({ scope: "local" }).catch(() => {}); S.cal = S.tasks = null; S.offline = false; showEmail(); }

// ════════════════ приложение ════════════════
async function startApp() {
  if (!DEV) { const { data } = await sb.auth.getSession(); S.session = data.session; keepStorage(); }
  render();
  initRecovery({ api, I, esc, toast, errText, repaint: () => { if ((S.tab === "inbox" && !S.person) || S.tab === "home") renderMain(); else renderSide(); extRefresh(); },
    onTask: (t) => { if (S.tasks) { S.tasks.tasks.unshift(t); renderChrome(); } } });
  initMorning({ api, I, esc, toast, errText, onChrome: () => renderChrome() });
  initDictate({ api, I, toast }); // микрофон у каждого поля ввода (app/dictate.js)
  flushVoiceDiag(api); // разговор оборвался закрытием страницы — его журнал в voice_client_log (app/voice.js)
  checkMorning();
  loadCal(); loadTasks(); loadRecovery(); security.load(); mail.load(); agents.load(); youtube.load(); recs.load();
}
/** Какие дни грузить: «3 дня» только на экране «Календарь» компьютера; главная и всё остальное — неделя с понедельника. */
function calWant() {
  const three = S.tab === "cal" && isDesk() && S.view === "three";
  return `${three ? S.anchor : monday(S.anchor)}:${three ? 3 : 7}`;
}
async function loadCal() {
  const want = calWant(), [start, n] = want.split(":"), three = n === "3";
  S.calWant = want;
  try {
    const j = await api("owner-app-data", { action: "calendar", start, days: three ? 3 : 7 });
    if (S.calWant !== want) return;
    S.cal = j; S.calErr = null;
  } catch (e) { if (e.message === "no_session") return; S.calErr = errText(e); }
  renderMain();
}
// Рабочий накопитель (витрина owner-feed, лимит 120 вызовов в час на всё) — один источник на весь CEOroom: стол, главная v3,
// «Доска», фокус и режим разработки читают S.work; запросы — только через workSrc.
const workSrc = createWorkSource(api);
let tasksAt = 0;
async function loadTasks(fresh = false) {
  tasksAt = Date.now();
  if (!S.desk || Date.now() - (S.deskAt || 0) > 60_000) { S.deskAt = Date.now(); loadDesk(); }
  if (!S.wait || Date.now() - (S.waitAt || 0) > 60_000) { S.waitAt = Date.now(); loadWait(); }
  if (Date.now() - (S.albAt || 0) > 60_000) { S.albAt = Date.now(); albina.load(); }
  agents.load(); // сам не чаще раза в минуту
  // личные задачи (owner_personal_tasks) + рабочий накопитель владельца (owner_tasks, app/work-tasks.js) — в одном списке стола
  // один общий источник (app/work-tasks.js): не чаще раза в 60 с, после своего действия — не чаще раза в 20 с
  const work = workSrc.get(fresh).catch((e) => workSrc.peek() || { connected: false, error: e.message, tasks: [], all: [] });
  try {
    const [j, w] = await Promise.all([api("owner-app-data", { action: "tasks" }), work]);
    S.work = w; S.tasks = { ...j, tasks: [...(j.tasks || []), ...w.tasks] }; S.tasksErr = null;
  }
  catch (e) { if (e.message === "no_session") return; S.tasksErr = errText(e); }
  kanban.load(fresh); kanban.restore(); kanban.refresh(); home.load(fresh);
  renderMain(); renderChrome(); if (S.card) renderCard();
}
async function loadWait(fresh = false) {
  try { S.wait = await loadWaiting(api, fresh); S.waitErr = null; }
  catch (e) { if (e.message === "no_session") return; S.waitErr = errText(e); }
  if (S.tab === "home") renderMain();
  if (S.tab === "inbox" && !S.person) { renderMain(); renderSide(); }
  if (S.card) renderCard(); // окно задачи (и «Решить» d:…) ждало эти данные — после обновления страницы с #task/…
}
async function loadDesk(fresh = false) {
  try { S.desk = await api("owner-app-data", { action: "desk", fresh }); S.deskErr = null; }
  catch (e) { if (e.message === "no_session") return; S.deskErr = errText(e); }
  if (S.tab === "inbox") { renderMain(); renderSide(); if (S.card) renderCard(); }
  else if (S.tab === "cal") renderMain(); // сроки поручений на календаре
}

function render() {
  // меню разделов слева — на всю высоту окна, справа колонка экрана (верх, тело, нижняя панель телефона)
  root.innerHTML = `<div class="shell"><nav class="sb" id="sb" aria-label="Разделы"></nav><div class="scol">
    ${DEV ? `<div class="devbar">Режим разработки: запросы идут через локальный сервер со служебным ключом</div>` : ""}
    <header class="topbar" id="topbar"></header>
    <div class="body"><aside class="side" id="side"></aside><main class="main" id="main"></main></div>
    <nav class="tabbar" id="tabbar"></nav></div>
    <button class="fab fab-voice" id="fab-voice" aria-label="Говорить со Светланой">${I("voice")}<span>Говорить</span></button>
    <button class="fab" id="fab" aria-label="Спросить">${I("mic")}<span>Спросить</span></button>
    <div id="layer"></div>
  </div>`;
  document.getElementById("fab").onclick = () => openAsk();
  document.getElementById("fab-voice").onclick = () => { closeLayer(); openVoice({ api, I, esc, toast, mail }); };
  renderChrome(); renderMain();
}
function todayOpenCount() {
  const td = todayW(), b = boardCols();
  return b.work.length + [...b.list, ...b.personal].filter((t) => t.due && t.due <= td).length;
}
function renderChrome() {
  const tb = document.getElementById("topbar"); if (!tb) return;
  const desk = isDesk(), cal = S.tab === "cal";
  const nkOn = S.tab === "inbox" && !S.person; // Накопитель 3b — тоже без прежних верха, панели и вкладок
  const agOn = S.tab === "agents"; // кабинет «Агенты» (03.11) — свой верх, как Накопитель
  const rcOn = S.tab === "rec"; // «Записи» (03.11) — свой верх
  document.querySelector(".shell")?.classList.toggle("v3s", V3_TABS.has(S.tab) || nkOn || agOn || rcOn); // v3: свой верх, без панели и вкладок
  document.querySelector(".shell")?.classList.toggle("ags", agOn);
  document.querySelector(".shell")?.classList.toggle("rcs", rcOn);
  document.querySelector(".shell")?.classList.toggle("nks", nkOn);
  document.querySelector(".shell")?.classList.toggle("vfs", S.tab === "fokus"); // карточка Фокусника: ровный фон по правилам экрана
  document.querySelector(".shell")?.classList.toggle("h3s", S.tab === "home"); // главная, три экрана (app/home3.css)
  // прежняя панель слева (мини-месяц, «Стол») — только там, где в ней есть своё; разделы — в меню слева (app/home3.js)
  document.querySelector(".shell")?.classList.toggle("noside", S.tab === "board" || S.tab === "sec");
  const td = todayW();
  let range = S.tab === "sec" ? "Безопасность" : S.tab === "board" ? "Доска" : "Накопитель";
  if (cal) {
    if (!desk) range = MON1[dmon(S.anchor)];
    else if (S.view === "day") range = `${WDL[dow(S.anchor)]}, ${dayLabel(S.anchor)}`;
    else {
      const a = S.view === "three" ? S.anchor : monday(S.anchor), b = addDays(a, S.view === "three" ? 2 : 6);
      range = dmon(a) === dmon(b) ? `${dnum(a)} – ${dayLabel(b)} ${dyear(b)}` : `${dayLabel(a)} – ${dayLabel(b)} ${dyear(b)}`;
    }
  }
  tb.innerHTML = `
    <button class="ib" data-go="home" aria-label="Пункт управления" title="Пункт управления">${I("grid")}</button>
    <div class="logo desk-only"><span class="mk">${I("cal")}</span>CEOroom</div>
    ${cal ? `<button class="btn-o desk-only" data-act="today">Сегодня</button>
      <button class="ib desk-only" data-act="prev" aria-label="Назад">${I("left")}</button><button class="ib desk-only" data-act="next" aria-label="Вперёд">${I("right")}</button>` : ""}
    <span class="range desk-only">${esc(range)}</span>
    <span class="ttl mob-only">${esc(range)}</span>
    <span class="sp"></span>
    <button class="btn-o music-btn ${musicOn() ? "on" : ""}" data-act="music" title="Открыть утро: «Как правильно», музыка и «Как спал»">${I(musicOn() ? "music" : "sun")}<span>Утро</span></button>
    <button class="ib" data-act="reload" aria-label="Обновить">${I("refresh")}</button>
    ${cal ? `<button class="ib mob-only" data-act="today" aria-label="Сегодня"><span class="todaybox">${dnum(td)}</span></button>` : ""}
    ${cal ? `<div class="seg desk-only">${[["day", "День"], ["three", "3 дня"], ["week", "Неделя"]].map(([v, l]) => `<button data-view="${v}" class="${S.view === v ? "on" : ""}">${l}</button>`).join("")}</div>` : ""}
    <button class="av" data-act="menu" aria-label="Аккаунт">VK</button>
    ${S.menu ? `<div class="menu"><div class="who">${esc(DEV ? "режим разработки" : S.session?.user?.email || "")}</div><button data-act="logout">${I("logout")}Выйти</button></div>` : ""}`;
  // телефон: нижняя панель Главная · Накопитель · Задачи · Календарь · Ещё (рисунок nav-sidebar); компьютер — меню слева
  document.getElementById("tabbar").innerHTML = tabbarHtml({ I, esc, tab: S.tab, more: !!S.more, badges: navBadges() });
  renderNav();
  renderSide();
}
/** Счётчики меню: Накопитель — открытое на сегодня, Агенты — ждут решения, Безопасность — что сменить. */
function navBadges() { return { inbox: S.tasks ? todayOpenCount() : 0, agents: agents.pending() || 0, sec: security.pending() || 0 }; }
function renderNav() {
  const el = document.getElementById("sb"); if (!el) return;
  el.classList.toggle("mini", S.sbMini);
  document.querySelector(".shell")?.classList.toggle("sbmini", S.sbMini);
  el.innerHTML = sidebarHtml({ I, esc, tab: S.tab, mini: S.sbMini, badges: navBadges(), theme: THEME, menu: S.menu, email: DEV ? "режим разработки" : S.session?.user?.email || "" });
}
/** Тема по кругу: Тёмная → Средняя → Светлая (кнопка в меню слева и в «Ещё»). */
function cycleTheme() {
  THEME = saveTheme(nextTheme(THEME)); applyTheme(THEME);
  renderChrome(); renderMain(); if (S.more) openMore();
}
/** «Ещё» на телефоне: Спросить, Говорить, Доска, Фокусник, Агенты, Разработка, Безопасность, Утро, Тема, Выйти. */
function openMore() {
  S.more = true;
  document.getElementById("layer").innerHTML = moreSheetHtml({ I, esc, theme: THEME, badges: navBadges() });
  renderChrome();
}

function renderSide() {
  const el = document.getElementById("side"); if (!el) return;
  const b = S.tasks ? boardCols() : null;
  // разделы — в меню слева (app/home3.js sidebarHtml); здесь — «Задача» и своё для экрана: мини-месяц и роли / «Стол»
  el.innerHTML = `<button class="create" data-act="new-task"><span class="plus">${I("plus")}</span>Задача</button>
    ${S.tab === "cal" ? miniMonth() + sideRoles() : S.tab === "sec" || S.tab === "board" ? "" : sideBoard(b)}`;
}
function sideBoard(b) {
  const it = (id, icon, title, n) => `<button class="nav" data-jump="${id}">${I(icon)}${title}<span class="n">${n ?? ""}</span></button>`;
  const wn = S.wait ? visibleItems(S.wait.items, S.waitHidden).length : "";
  return `<div class="side-h">Стол</div>${it("wait", "hourglass", "Ждут тебя", wn)}${it("list", "inbox", "Общий список", b?.list.length)}${it("work", "check", "Мои задачи", b?.work.length)}
    ${it("personal", "user", "Личное", b?.personal.length)}${it("agents", "bot", "Агенты", agents.pending() || "")}${it("recovery", "heart", recoveryName(), recoveryPending() || "")}${it("staff", "users", "Сотрудникам", S.desk?.staff?.connected ? staffTasks().filter((t) => sgrp(t)).length : "")}`;
}
function miniMonth() {
  const base = S.mm || S.anchor.slice(0, 7) + "-01";
  const first = base.slice(0, 7) + "-01", start = monday(first), td = todayW(), wk0 = monday(S.anchor);
  let c = ["П", "В", "С", "Ч", "П", "С", "В"].map((x) => `<span class="hd">${x}</span>`).join("");
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    const inWeek = S.view !== "three" && d >= wk0 && d <= addDays(wk0, 6);
    let cls = (d.slice(0, 7) !== first.slice(0, 7) ? "o" : "") + (inWeek ? " wk" + (d === wk0 ? " l" : d === addDays(wk0, 6) ? " r" : "") : "");
    if (d === td) cls += " td";
    c += `<button class="${cls}" data-day="${d}">${d === td ? `<b>${dnum(d)}</b>` : dnum(d)}</button>`;
  }
  return `<div class="mm"><div class="mm-h">${MON1[dmon(first)]} ${dyear(first)}<span class="ar">
    <button data-mm="-1" aria-label="Прошлый месяц">${I("left")}</button><button data-mm="1" aria-label="Следующий месяц">${I("right")}</button></span></div><div class="mm-g">${c}</div></div>`;
}
function sideRoles() {
  const sm = S.cal?.summary || [];
  const tot = { specialist: 0, manager: 0, owner: 0, recovery: 0 }; let tagged = 0;
  for (const s of sm) for (const r of ROLES) { tot[r] += s.minutes[r]; tagged += s.minutes[r]; }
  const label = S.view === "three" ? "3 дня" : "неделя";
  return `<div class="side-h">Роли<span class="r">${label}</span></div>` + ROLES.map((r) =>
    `<div class="rolechk"><span class="bx" style="background:${RC[r]}"></span>${ROLE[r][0].toUpperCase() + ROLE[r].slice(1)}<span class="pc">${tagged ? Math.round(tot[r] / tagged * 100) + "%" : "—"}</span></div>`).join("") +
    (tagged ? "" : `<div class="side-note">Нет данных: ни одно событие ещё не размечено ролью. Нажми на событие, чтобы выбрать роль.</div>`);
}

function renderMain() {
  const m = document.getElementById("main"); if (!m) return;
  syncRoute();
  if (V3_TABS.has(S.tab)) {
    // перерисовка по данным не сбивает набор: поле с фокусом и курсором возвращается
    const ae = document.activeElement, fid = ae && m.contains(ae) && ae.id ? ae.id : null, sel = fid && "selectionStart" in ae ? [ae.selectionStart, ae.selectionEnd] : null;
    const keep = S.tab === "home" ? [...m.querySelectorAll("[data-hcscroll]")].map((x) => x.scrollTop) : null; // прокрутка календаря
    m.innerHTML = home.view(S.tab); S.lastView = S.tab; home.bind();
    if (S.tab === "home") afterHome(m, keep);
    if (fid) { const el = document.getElementById(fid); if (el) { el.focus({ preventScroll: true }); if (sel) try { el.setSelectionRange(...sel); } catch { /* не текст */ } } }
    return;
  }
  if (S.tab === "rec") { // «Записи» (app/records.js)
    const same = S.lastView === "rec:" + recs.route(), y = m.scrollTop;
    m.innerHTML = recs.screen(); S.lastView = "rec:" + recs.route(); m.scrollTop = same ? y : 0;
    return;
  }
  if (S.tab === "agents") { // кабинет «Агенты» (app/agents.js → agents-cabinet.js): перерисовка не сбивает прокрутку и набор в поле
    const ae = document.activeElement, fid = ae && m.contains(ae) && ae.id ? ae.id : null, sel = fid && "selectionStart" in ae ? [ae.selectionStart, ae.selectionEnd] : null;
    const same = S.lastView === "agents:" + agents.route(), y = m.scrollTop, bx = m.querySelector("[data-agboard]")?.scrollLeft;
    m.innerHTML = agents.screen(); S.lastView = "agents:" + agents.route(); agents.bind(m);
    if (same) { m.scrollTop = y; const b = m.querySelector("[data-agboard]"); if (b && bx) b.scrollLeft = bx; } else m.scrollTop = 0;
    if (fid) { const el = document.getElementById(fid); if (el) { el.focus({ preventScroll: true }); if (sel) try { el.setSelectionRange(...sel); } catch { /* не текст */ } } }
    return;
  }
  if (S.tab === "inbox" && !S.person) {
    if (!S.tasks && !S.tasksErr) { m.innerHTML = `<div class="nk"><div class="nk-wrap"><p class="nk-note">Загружаю…</p></div></div>`; return; }
    const keepY = m.scrollTop;
    nk.paint(m); S.lastView = "inbox:"; S.cols = nk.order(); m.scrollTop = keepY; nk.bind(); // сверкой, без мигания (01.11)
    renderSide(); return;
  }
  const keep = m.querySelector(".gwrap")?.scrollTop;
  // доска: та же раскладка → сохранить прокрутку колонок и доски (перерисовка после каждого действия)
  const vk = S.tab + ":" + (S.person ?? ""), same = S.lastView === vk;
  const cs = [...m.querySelectorAll("[data-scroll]")].map((x) => [x.dataset.scroll, x.scrollTop]);
  const bl = m.querySelector(".board")?.scrollLeft, bt = m.querySelector(".bwrap")?.scrollTop;
  m.innerHTML = S.tab === "cal" ? calView() : S.tab === "sec" ? secView() : S.tab === "board" ? kanban.view() : personView();
  S.lastView = vk;
  if (same && S.tab !== "cal") {
    for (const [k, v] of cs) { const x = m.querySelector(`[data-scroll="${k}"]`); if (x) x.scrollTop = v; }
    if (bl && m.querySelector(".board")) m.querySelector(".board").scrollLeft = bl;
    if (bt && m.querySelector(".bwrap")) m.querySelector(".bwrap").scrollTop = bt;
  }
  const g = m.querySelector(".gwrap");
  if (g) {
    if (keep != null && S.calScrolled) g.scrollTop = keep;
    else if (S.cal) { g.scrollTop = Math.max(0, ((wp(Date.now()).min / 60) - S.grid.h0 - 1.5) * S.grid.rh); S.calScrolled = true; }
  }
  renderSide();
}

// ── главная, три экрана (app/home3.js): календарь как в Google, Power Manager, Накопитель внутри ──
/** Дни календаря главной: неделя (компьютер) или выбранный день (телефон, «День»); mini — сегодня (экран «Фокус»). */
function homeDays(variant, phone) {
  if (variant === "mini") return [todayW()];
  if (!phone && S.hview === "week") return Array.from({ length: 7 }, (_, i) => addDays(monday(S.anchor), i));
  return [S.anchor];
}
function homeCal({ variant, phone }) {
  const days = homeDays(variant, phone), m = calModel(days);
  for (const d of days) lanes(m.byDay[d]);
  const any = Object.values(m.n).some((v) => v > 0);
  const note = S.calErr ? S.calErr.replace(/<[^>]+>/g, "") : !S.cal ? "" : !S.cal.gcal?.connected ? "Google Календарь не подключён." : S.cal.gcal.error ? "Google Календарь не ответил." : !any && variant !== "mini" ? "На эти дни ничего не запланировано." : "";
  return hcalHtml({ days, byDay: m.byDay, allday: m.allday, free: S.cal?.free || [], summary: S.cal?.summary || [], today: todayW(), nowMin: wp(Date.now()).min,
    loading: !S.cal, note, anchor: S.anchor, week: Array.from({ length: 7 }, (_, i) => addDays(monday(S.anchor), i)) },
  { I, esc, view: variant === "mini" || phone ? "day" : S.hview, variant, phone, wp, hm, rh: phone ? HOUR_PX.phone : HOUR_PX.desk });
}
/** Сегодня: сколько встреч (Google, осмотры, встречи, обучение) и сколько свободно до конца дня — строка Фокусника. */
function dayInfo() {
  if (!S.cal) return null;
  const td = todayW(), m = calModel([td]), now = wp(Date.now()).min;
  const meetings = m.byDay[td].filter((x) => x.k !== "task" && x.k !== "slot").length;
  let freeMin = 0;
  for (const f of S.cal.free || []) {
    const a = wp(f.start), b = wp(f.end); if (a.day > td || b.day < td) continue;
    const x = Math.max(a.day < td ? 0 : a.min, now), y = b.day > td ? 1440 : b.min;
    if (y > x) freeMin += y - x;
  }
  return { meetings, freeMin };
}
/** После отрисовки главной: прокрутка календаря к текущему часу (первый раз) или прежняя, доска Накопителя. */
function afterHome(m, keep) {
  const key = `${S.hs}:${S.hview}:${S.anchor}:${isDesk()}`;
  [...m.querySelectorAll("[data-hcscroll]")].forEach((x, i) => {
    if (keep?.[i] != null && S.hcScrolled === key) { x.scrollTop = keep[i]; return; }
    const rh = +x.dataset.rh || 48, today = !!x.querySelector(".hc-col.today");
    x.scrollTop = Math.max(0, startHour(wp(Date.now()).min, x.clientHeight / rh, today) * rh - 8); // −8: подпись часа не срезана
  });
  if (S.cal) S.hcScrolled = key;
  S.cols = nk.order(); nk.bind();
}
/** Красная линия «сейчас» — раз в минуту без перерисовки страницы. */
function tickNow() {
  const min = wp(Date.now()).min;
  for (const el of document.querySelectorAll("[data-hcnow]")) el.style.top = (min / 60) * (+el.closest("[data-hcscroll]")?.dataset.rh || 48) + "px";
}
/** Календарь главной: Сегодня / ‹ › / День / Неделя (неделя — шаг 7 дней, день — 1). */
function homeCalAct(a) {
  const before = monday(S.anchor), phone = !isDesk(), view = phone ? "day" : S.hview;
  if (a === "day" || a === "week") { S.hview = a; localSet("hview", a); }
  else if (a === "today") S.anchor = todayW();
  else if (a === "prev" || a === "next") S.anchor = addDays(S.anchor, (a === "prev" ? -1 : 1) * (view === "week" ? 7 : 1));
  S.hcScrolled = ""; renderMain();
  if (monday(S.anchor) !== before || !S.cal) loadCal();
}
function setScreen(id) {
  if (!isHomeScreen(id) || id === S.hs) return;
  S.hs = id; localSet("hscreen", id); S.hcScrolled = ""; renderMain();
  const m = document.getElementById("main"); if (m) m.scrollTop = 0;
}

// ── календарь ──
function shownDays() {
  if (!isDesk() || S.view === "day") return [S.anchor];
  const a = S.view === "three" ? S.anchor : monday(S.anchor);
  return Array.from({ length: S.view === "three" ? 3 : 7 }, (_, i) => addDays(a, i));
}
function summaryOf(day) { return (S.cal?.summary || []).find((s) => s.day === day) || null; }
function assistLine(day) {
  const s = summaryOf(day), td = todayW();
  const when = day === td ? "сегодня" : dayLabel(day);
  let txt, bar = "", lg = "";
  if (!S.cal) txt = `${I("spark")}<span class="g">Загружаю…</span>`;
  else if (!s || s.owner_pct == null) {
    txt = `${I("spark")}Собственник ${when}: <span class="g">нет данных</span>`;
  } else {
    txt = `${I("spark")}Собственник ${when} <b>${dur(s.owner_minutes)} · ${s.owner_pct}%</b> <span class="g">от размеченного времени</span>`;
    bar = `<div class="rbar">${ROLES.map((r) => s.minutes[r] ? `<i class="${r}" style="flex:${s.minutes[r]}"></i>` : "").join("")}${s.untagged ? `<i class="rest" style="flex:${s.untagged}"></i>` : ""}</div>`;
    lg = `<span class="lg">${ROLES.map((r) => `<span class="rt" title="${ROLE[r]}"><i style="background:${RC[r]}"></i>${durShort(s.minutes[r])}</span>`).join("")}</span>`;
  }
  const g = S.cal?.gcal;
  const chip = !S.cal ? "" : !g?.connected ? `<span class="chip-off">${I("calx")}Google Календарь не подключён</span>`
    : g.error ? `<span class="chip-off err">${I("calx")}Google Календарь не ответил</span>` : "";
  return `<div class="assist"><div class="row">${txt}</div>${bar}${lg}${chip}</div>`;
}
// ── календарь как в ERP (owner-cal.js, вид v2): источники с цветом и счётчиком в легенде, загрузка дня в шапке, клетки по 30 мин ──
// «Мой календарь» — Google (ICS), «Решения» — окна фокуса (owner_focus_slots), «Сроки поручений» — поручения сотрудникам со сроком
// (стол desk), «Осмотры / Встречи / Обучение» — витрина owner-feed op "calendar" (cal.work; пока не выложена → «—» в легенде).
const CAL_SRC = [["insp", "Осмотры"], ["meet", "Встречи"], ["task", "Сроки поручений"], ["learn", "Обучение"], ["gcal", "Мой календарь"], ["slot", "Решения"]];
const CAL_KIND = { insp: "Осмотр", meet: "Встреча", task: "Срок поручения", learn: "Обучение", gcal: "Мой календарь", slot: "Решения" };
const SLOT = 30;
// [a, b] минут дня day (Варшава) для интервала start–end, или null
function spanOf(start, end, day) {
  const s = wp(start), en = wp(end);
  if (s.day > day || en.day < day || (en.day === day && en.min === 0 && s.day < day)) return null;
  const a = s.day < day ? 0 : s.min, b = en.day > day ? 1440 : en.min;
  if (b <= a && !(a === b && s.day === day)) return null;
  return [a, Math.max(b, a + 15)];
}
function calModel(days) {
  const m = { byDay: Object.fromEntries(days.map((d) => [d, []])), allday: [], n: Object.fromEntries(CAL_SRC.map(([k]) => [k, 0])), err: {}, ns: false };
  const seen = new Set();
  const count = (k, id) => { if (!seen.has(k + id)) { seen.add(k + id); m.n[k]++; } };
  const timed = (it, start, end) => { for (const d of days) { const sp = spanOf(start, end, d); if (sp) { m.byDay[d].push({ ...it, a: sp[0], b: sp[1] }); count(it.k, it.id); } } };
  const allday = (it, a, b) => { // a, b — YYYY-MM-DD включительно
    const i0 = days.findIndex((d) => d >= a && d <= b); if (i0 < 0) return;
    let i1 = i0; while (i1 + 1 < days.length && days[i1 + 1] <= b) i1++;
    m.allday.push({ ...it, i0, i1 }); count(it.k, it.id);
  };
  for (const e of S.cal?.events || []) {
    const k = e.kind === "focus" ? "slot" : "gcal";
    const it = { k, id: e.id, title: e.kind === "focus" ? "Решения" : e.title, full: e.title, sub: e.location ? String(e.location).split(",")[0] : "", role: e.role, st: e.status, ev: e.id };
    if (e.all_day) allday(it, wp(e.start).day, wp(Date.parse(e.end) - 1).day); else timed(it, e.start, e.end);
  }
  const w = S.cal?.work;
  if (w?.connected) for (const x of w.items || []) {
    const it = { k: x.kind, id: x.id, title: x.title || CAL_KIND[x.kind], sub: x.sub || "", done: !!x.done };
    if (x.all_day) allday(it, String(x.start).slice(0, 10), String(x.end || x.start).slice(0, 10));
    else timed(it, x.start, x.end || new Date(Date.parse(x.start) + 3600_000).toISOString());
  }
  for (const t of staffTasks()) {
    if (!t.due_at || !wOpen(t)) continue;
    const p = wp(t.due_at), it = { k: "task", id: t.id, title: t.title, sub: t.assignee || "", hi: normPrio(t.priority) === "p1", card: "s:" + t.id };
    if (p.min === 0) allday(it, p.day, p.day); else timed(it, t.due_at, new Date(Date.parse(t.due_at) + SLOT * 60_000).toISOString());
  }
  if (!S.cal) for (const [k] of CAL_SRC) m.err[k] = "load";
  else {
    if (!w?.connected) for (const k of ["insp", "meet", "learn"]) m.err[k] = w?.error === "not_deployed" || w?.error === "feed_not_configured" ? "Нет в витрине рабочей системы" : "Не загрузилось";
    if (!S.cal.gcal?.connected) m.ns = true; else if (S.cal.gcal.error) m.err.gcal = "Google Календарь не ответил";
  }
  if (!S.desk?.staff?.connected) m.err.task = S.desk ? "Нет связи с рабочей системой" : "load";
  return m;
}
// дорожки пересечений (как lanes в ERP)
function lanes(items) {
  items.sort((p, q) => p.a - q.a || q.b - p.b);
  let cluster = [], end = -1;
  const flush = () => { const n = Math.max(...cluster.map((x) => x.lane)) + 1; cluster.forEach((x) => (x.ln = n)); cluster = []; };
  for (const x of items) {
    if (x.a >= end && cluster.length) flush();
    const used = new Set(cluster.filter((y) => y.b > x.a).map((y) => y.lane));
    let c = 0; while (used.has(c)) c++;
    x.lane = c; cluster.push(x); end = Math.max(end, x.b);
  }
  if (cluster.length) flush();
  return items;
}
function busyMins(items) { // занято, мин: объединение интервалов (кроме сроков и «Решений»)
  const iv = items.filter((x) => x.k !== "task" && x.k !== "slot").map((x) => [x.a, x.b]).sort((p, q) => p[0] - q[0]);
  let sum = 0, cs = -1, ce = -1;
  for (const [a, b] of iv) { if (a > ce) { if (ce > cs) sum += ce - cs; cs = a; ce = b; } else ce = Math.max(ce, b); }
  if (ce > cs) sum += ce - cs;
  return sum;
}
function legendHtml(m) {
  return `<div class="ocal-leg">${CAL_SRC.map(([k, l]) => {
    const e = m.err[k];
    const c = e === "load" ? "" : k === "gcal" && m.ns ? `<em class="ns" title="Секрет OWNER_GCAL_ICS_URL не задан">не подключён</em>`
      : e ? `<em class="er" title="${esc(e)}">—</em>` : `<em>${m.n[k]}</em>`;
    return `<span class="ocal-lg ${k}"><i aria-hidden="true"></i>${l}${c}</span>`;
  }).join("")}</div>`;
}
function evHtml(it, d, td, nowMin, y, slotPx) {
  const n = Math.max(1, it.ln || 1), w = 100 / n, top = y(it.a), h = Math.max(y(it.b) - y(it.a), 14), short = h <= slotPx + 1;
  const tm = it.k === "task" ? hm(it.a) : `${hm(it.a)}–${hm(it.b)}`;
  const past = d < td || (d === td && it.b <= nowMin);
  const label = `${CAL_KIND[it.k]}, ${tm}, ${it.full || it.title}${it.sub ? ", " + it.sub : ""}${it.k === "gcal" || it.k === "slot" ? " · " + (it.role ? ROLE[it.role] : "без роли") : ""}`;
  const cls = `ocal-ev ${it.k}${it.k === "slot" ? (it.st === "accepted" ? " acc" : " prop") : ""}${it.done ? " done" : ""}${past && it.k !== "task" ? " past" : ""}${it.hi ? " hi" : ""}${short ? " short" : ""}${n > 1 ? " l" + Math.min(n, 3) : ""}`;
  const style = `top:${top}px;height:${h - 2}px;left:calc(${(w * it.lane).toFixed(3)}% + 1px);width:calc(${w.toFixed(3)}% - 3px)`;
  const rd = it.k === "gcal" || it.k === "slot" ? `<i class="ocal-rd" style="background:${it.role ? RC[it.role] : "var(--none)"}" aria-hidden="true"></i>` : "";
  const inner = it.k === "task" ? `<span class="ocal-ic" aria-hidden="true">${I("clock")}</span><span class="ocal-et">${titleHtml(it.title, { I, esc })}</span>`
    : `<span class="ocal-tm">${rd}${hm(it.a)}</span><span class="ocal-et">${it.k === "slot" ? I("spark") + " " : ""}${esc(it.title)}</span>${it.sub && !short ? `<span class="ocal-es">${esc(it.sub)}</span>` : ""}`;
  const attr = it.ev ? `data-ev="${esc(it.ev)}"` : it.card ? `data-card="${esc(it.card)}"` : "";
  const tag = attr ? "button" : "div";
  return `<${tag} ${tag === "button" ? 'type="button" ' : ""}class="${cls}" style="${style}" ${attr} title="${esc(label)}" aria-label="${esc(label)}"><span class="ocal-in">${inner}</span></${tag}>`;
}
function calView() {
  const days = shownDays(), desk = isDesk(), td = todayW(), nowMin = wp(Date.now()).min;
  const slotPx = desk ? 20 : 22, rh = slotPx * 2;
  const m = calModel(days);
  for (const d of days) lanes(m.byDay[d]);
  let h0 = 7, h1 = 21;
  for (const d of days) for (const x of m.byDay[d]) { h0 = Math.min(h0, Math.floor(x.a / 60)); h1 = Math.max(h1, Math.ceil(x.b / 60)); }
  if (days.includes(td)) { h0 = Math.min(h0, Math.floor(nowMin / 60)); h1 = Math.max(h1, Math.floor(nowMin / 60) + 1); }
  h0 = Math.max(0, h0); h1 = Math.min(24, h1);
  S.grid = { h0, rh };
  const y = (min) => (min / 60 - h0) * rh;
  const focusDay = days.includes(td) ? td : days[0];
  const wk = monday(S.anchor);
  const strip = desk ? "" : `<div class="wstrip">${Array.from({ length: 7 }, (_, i) => {
    const d = addDays(wk, i);
    const ks = [...new Set((S.cal?.events || []).filter((e) => wp(e.start).day === d).map((e) => e.kind === "focus" ? "slot" : "gcal"))];
    return `<button class="wd${d === S.anchor ? " on" : ""}${d === td ? " td" : ""}" data-day="${d}"><small>${WD[i]}</small><b>${dnum(d)}</b><span class="dots ocal">${ks.map((k) => `<i class="${k}" style="background:var(--c)"></i>`).join("")}</span></button>`;
  }).join("")}</div>`;
  const nn = `--ocal-n:${days.length}`;
  const head = `<div class="ocal-row ocal-hd" style="${nn}"><div></div>${days.map((d) => {
    const hrs = Math.round(busyMins(m.byDay[d]) / 30) / 2, we = dow(d) >= 5;
    const load = !S.cal ? "" : hrs > 0 ? String(hrs).replace(".", ",") + " ч занято" : "свободно";
    return `<div class="ocal-dh${d === td ? " today" : ""}${we ? " we" : ""}"><span class="ocal-dw">${WD[dow(d)]}</span><b class="ocal-dn">${dnum(d)}</b><span class="ocal-ld${hrs >= 6 ? " full" : ""}">${load}</span></div>`;
  }).join("")}</div>`;
  const allday = m.allday.length ? `<div class="ocal-row ocal-ad" style="${nn}"><div class="ocal-adl">весь день</div><div class="ocal-adg">${m.allday.map((e) => {
    const t = e.title + (e.sub ? " · " + e.sub : ""), attr = e.ev ? `data-ev="${esc(e.ev)}"` : e.card ? `data-card="${esc(e.card)}"` : "";
    const tag = attr ? "button" : "span";
    return `<${tag} class="ocal-ae ${e.k}" style="grid-column:${e.i0 + 1} / ${e.i1 + 2}" ${attr} title="${esc(CAL_KIND[e.k] + ": " + t)}">${e.k === "task" ? I("clock") : ""}${esc(t)}</${tag}>`;
  }).join("")}</div></div>` : "";
  const top = topTaskForFree();
  let cols = "";
  for (const d of days) {
    cols += `<div class="ocal-col${dow(d) >= 5 ? " we" : ""}${d === td ? " today" : ""}" data-cday="${d}">`;
    for (let i = 0; i < (h1 - h0) * 2; i++) cols += `<div class="ocal-slot${i % 2 ? "" : " hr"}"></div>`;
    for (const f of (S.cal?.free || []).filter((f) => wp(f.start).day === d)) {
      const a = wp(f.start).min, b = wp(f.end).min, t = y(a) + 2, ht = y(b) - y(a) - 4;
      if (ht < 30) continue;
      const narrow = desk && days.length > 3;
      cols += `<div class="free" style="top:${t}px;height:${ht}px"><div class="k">${I("spark")}Свободно${narrow ? "" : ` ${hm(a)}–${hm(b)}`}</div>
        ${top ? `<div class="tx">${narrow ? "Взять" : "Взять из накопителя"}: <b>${titleHtml(top.title, { I, esc })}</b></div>${ht > 70 ? `<div class="act"><button class="chipbtn pri" data-take="${top.id}" aria-label="Взять на сегодня">${I("cal_in")}Взять</button></div>` : ""}`
          : `<div class="tx">В накопителе нет задач на потом</div>`}</div>`;
    }
    cols += m.byDay[d].map((it) => evHtml(it, d, td, nowMin, y, slotPx)).join("");
    if (d === td && nowMin >= h0 * 60 && nowMin <= h1 * 60) cols += `<div class="ocal-now" style="top:${y(nowMin)}px"></div>`;
    cols += "</div>";
  }
  let hrs = "";
  for (let x = h0; x < h1; x++) hrs += `<span>${x === h0 ? "" : String(x).padStart(2, "0") + ":00"}</span>`;
  const any = Object.values(m.n).some((v) => v > 0);
  const note = S.calErr ? `<div class="calnote">${esc(S.calErr)}</div>` : S.cal && !any ? `<div class="calnote">На эти дни ничего не запланировано</div>` : "";
  return `<section class="view ocal">${strip}${legendHtml(m)}${assistLine(desk ? focusDay : S.anchor)}${head}${allday}
    <div class="gwrap"><div class="ocal-row ocal-tg" style="${nn}"><div class="ocal-hrs" aria-hidden="true">${hrs}</div>${cols}</div>${note}</div></section>`;
}
function topTaskForFree() {
  const td = todayW(), pr = { p1: 0, p2: 1, p3: 2, p4: 3 };
  const c = myTasks().filter((t) => !isWorkId(t.id) && t.status !== "done" && (!t.due || t.due > td));
  c.sort((a, b) => (a.role === "owner" ? 0 : 1) - (b.role === "owner" ? 0 : 1) || pr[a.priority] - pr[b.priority]);
  return c[0] || null;
}

// ── накопитель: доска как Todoist Board ──
// Колонки слева направо: «Общий список» (рабочий накопитель owner_tasks, не в работе) · «В работе» (взял сам: накопитель +
// личные) · «Личное» (owner_personal_tasks) · «Люди» (сотрудники по отделам → экран человека той же доской).
// Клик по карточке — окно задачи (описание, шаги, комментарии, панель справа). Перетаскивание: общий список / личное ↔ в работе.
// Любая задача приводится к одной модели normTask: id / title / detail / status / priority / due / project / labels / comments.
const isKnowledge = (t) => /^\s*\[Знание\]/i.test(t.title || ""); // база знаний Светланы, не задачи
const WST = { new: "новая", in_progress: "в работе", blocked: "застряла", wait: "ждёт приёмки", done: "готово", cancelled: "отменена" };
const PR = { p1: 0, p2: 1, p3: 2, p4: 3 };
const PRIO_IN = { urgent: "p1", high: "p2", monday: "p2", normal: "p3", medium: "p3", low: "p4", later: "p4", 1: "p1", 2: "p2", 3: "p3", 4: "p4" };
const normPrio = (v) => (/^p[1-4]$/.test(String(v)) ? String(v) : PRIO_IN[String(v ?? "").toLowerCase()] || "p4");
const PRIO_L = { p1: "Приоритет 1", p2: "Приоритет 2", p3: "Приоритет 3", p4: "Приоритет 4" };
const SRC = { w: { name: "Накопитель", icon: "inbox" }, p: { name: "Личное", icon: "user" }, s: { name: "Поручение", icon: "users" } };
const NOTE_RE = /^\s*—\s*(\d{2}\.\d{2})(?:\s+(\d{2}:\d{2}))?:\s*(.+)$/; // комментарий к личной задаче — строка в конце описания
const whenOf = (at) => (!at ? "" : /^\d{4}-\d{2}-\d{2}T/.test(at) ? dayLabel(wp(at).day) + " " + tstr(at) : String(at));
const initials = (n) => esc((n || "?").replace(/\(.*?\)/g, "").trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase());
const AVC = ["#5B87C5", "#2F9A6A", "#D18A5E", "#9886CF", "#C2185B", "#00838F", "#6D4C41", "#5F6368"];
const avColor = (n) => AVC[[...String(n || "")].reduce((a, c) => a + c.charCodeAt(0), 0) % AVC.length];

function normTask(r, src = isWorkId(r.id) ? "w" : "p") {
  const stage = r.status === "in_progress" ? "work" : ["done", "cancelled", "dropped"].includes(r.status) ? "done" : "list";
  let desc = String(r.detail ?? r.description ?? ""), comments = [];
  // служебные строки витрины («task:<uuid>», «дата · [ссылка]») — не описание; настоящие ссылки остаются
  desc = desc.split("\n").filter((l) => !l.trim() || !isServiceLine(l) || /https?:\/\//.test(l)).join("\n").trim();
  if (src === "p") {
    const rest = [];
    for (const line of desc.split("\n")) { const m = line.match(NOTE_RE); if (m) comments.push({ who: "Ты", when: m[1] + (m[2] ? " " + m[2] : ""), text: m[3] }); else rest.push(line); }
    desc = rest.join("\n");
  }
  if (src === "s") comments = (r.events || []).filter((e) => (e.kind === "comment" || e.kind === "ai_reply") && e.text)
    .map((e) => ({ who: e.who || (e.kind === "ai_reply" ? "ИИ" : "Система"), when: whenOf(e.at), text: e.text }));
  if (Array.isArray(r.comments)) comments = r.comments.map((c) => typeof c === "string" ? { who: null, when: "", text: c }
    : { who: c.who || c.author || null, when: whenOf(c.at || c.when), text: String(c.text || c.body || "") }).filter((c) => c.text);
  const due = r.due ? String(r.due).slice(0, 10) : r.due_at ? wp(r.due_at).day : null;
  const project = r.project || (src === "s" ? r.assignee || "Без исполнителя" : SRC[src].name);
  const labels = [];
  if (r.owner_label && r.owner_label !== project) labels.push(r.owner_label);
  if (Array.isArray(r.labels)) labels.push(...r.labels.map(String));
  if (src === "s" && (r.status === "blocked" || r.status === "wait")) labels.push(WST[r.status]);
  return {
    key: src + ":" + r.id, src, id: String(r.id), raw: r, title: String(r.title || ""), desc: desc.trim(), comments, due, prio: normPrio(r.priority),
    stage, status: String(r.status || ""), labels, project, steps: Array.isArray(r.steps) ? r.steps : [], late: !!due && due < todayW() && stage !== "done",
  };
}

function myTasks() { return (S.tasks?.tasks || []).filter((t) => !isKnowledge(t)); }
function staffTasks() { return S.desk?.staff?.connected ? S.desk.staff.tasks : []; }
function deptName(id) { return (S.desk?.depts || []).find((d) => d.id === id)?.name || "Без отдела"; }
function people() {
  const by = new Map();
  for (const t of staffTasks()) {
    const k = t.assignee || "Без исполнителя";
    if (!by.has(k)) by.set(k, { name: k, dept: t.dept || "other", tasks: [] });
    by.get(k).tasks.push(t);
  }
  return [...by.values()];
}
const wOpen = (t) => ["new", "in_progress", "blocked", "wait"].includes(t.status);
const sortT = (a, b) => PR[a.prio] - PR[b.prio] || (a.due || "9").localeCompare(b.due || "9") || a.title.localeCompare(b.title, "ru");
function boardCols() {
  const all = myTasks().map((t) => normTask(t));
  return {
    list: all.filter((t) => t.src === "w" && t.stage === "list").sort(sortT),
    work: all.filter((t) => t.stage === "work").sort(sortT),
    personal: all.filter((t) => t.src === "p" && t.stage === "list").sort(sortT),
    done: all.filter((t) => t.stage === "done"),
  };
}
function rawOf(key) {
  const src = key?.[0], id = key?.slice(2);
  if (!"wps".includes(src || "x") || key?.[1] !== ":") return null; // d: / j: / b: / r: — не задачи (extOf), действия задач к ним не применяются
  const arr = src === "s" ? staffTasks() : (S.tasks?.tasks || []);
  return arr.find((x) => String(x.id) === id) || null;
}
function findTask(key) { if (isExtKey(key)) return extOf(key); const r = rawOf(key); return r ? normTask(r, key[0]) : null; }
/**
 * Карточка Накопителя без своей задачи → модель окна 9a (task-card.js extTask): «Решить» (d:), поручение агенту (j:), закупка (b:),
 * пункт «Восстановления» (r:). 01.11, владелец: «Почему не открывается сразу? Окно» — промежуточных окон больше нет.
 */
function extOf(key) {
  const id = key.slice(2);
  const o = { now: Date.now(), agentName: (k) => agents.nameOf(k), statusName: (s) => JOB_ST[s]?.[1] || s, when: whenOf };
  if (key[0] === "d") { const it = (S.wait?.items || []).find((x) => x.id === id); return it ? extTask(key, it, o) : null; }
  if (key[0] === "j") {
    const j = (agents.jobs() || []).find((x) => String(x.id) === id); if (!j) return null;
    const tk = j.task_ref ? keyOfRef(j.task_ref) : null;
    return extTask(key, j, { ...o, taskKey: tk && rawOf(tk) ? tk : null });
  }
  if (key[0] === "b") { const b = (albina.cards() || []).find((x) => String(x.id) === id); return b ? extTask(key, b, o) : null; }
  if (key[0] === "r") { const r = (recoveryCards() || []).find((x) => x.id === id); return r ? extTask(key, r, o) : null; }
  return null;
}
/** Данные карточки d: / j: / b: / r: пришли или поменялись (ответ агента, закупка, Восстановление) — перерисовать открытое окно. */
function extRefresh() { if (S.card && isExtKey(S.card)) renderCard(); }

// срок как в Todoist: сегодня — зелёный, завтра — оранжевый, эта неделя — фиолетовый, просрочено — красный
function dueTag(t, cls0 = "tm") {
  if (!t.due) return "";
  const td = todayW(), d = t.due;
  const cls = t.stage === "done" ? "" : d < td ? "late" : d === td ? "today" : d === addDays(td, 1) ? "tmrw" : d <= addDays(td, 6) ? "week" : "";
  const txt = d === td ? "Сегодня" : d === addDays(td, 1) ? "Завтра" : d === addDays(td, -1) ? "Вчера"
    : d > td && d <= addDays(td, 6) ? WDL[dow(d)] : dayLabel(d) + (dyear(d) !== dyear(td) ? " " + dyear(d) : "");
  return `<span class="${cls0} due ${cls}">${I("cal")}${txt}</span>`;
}
const cbx = (t) => t.src === "s"
  ? `<span class="cb ro ${t.prio} st-${esc(t.status)}" aria-hidden="true">${I("check")}</span>`
  : `<button class="cb ${t.prio}" data-done="${esc(t.key)}" aria-label="${t.stage === "done" ? "Вернуть из готовых" : "Готово"}">${I("check")}</button>`;

const pill = (kind, text) => `<span class="ui-pill${kind ? " " + kind : ""}">${esc(text)}</span>`;
const flagP = (p) => `<span class="oh-pf" title="${PRIO_L[p]}">${I("flag")}P${p[1]}</span>`;
// группа поручения сотруднику (как groups в ERP owner-home.js): ждёт меня / просрочено / в работе / не начато
const SGRP = { wait: ["ждёт меня", "warn", "hourglass"], late: ["просрочено", "crit", "alert"], work: ["в работе", "info", "play"], new: ["не начато", "", "inbox"] };
function sgrp(raw) {
  if (raw.status === "wait") return "wait";
  if (!wOpen(raw)) return null;
  if (raw.due_at && Date.parse(raw.due_at) < Date.now()) return "late";
  return raw.status === "new" ? "new" : "work";
}
function stPill(t) {
  if (t.src === "s") { const g = sgrp(t.raw); return t.status === "blocked" ? pill("warn", "не получается") : g ? pill(SGRP[g][1], SGRP[g][0]) : pill("ok", WST[t.status] || t.status); }
  if (t.stage === "done") return pill("ok", "готово");
  if (t.late) return pill("crit", "просрочено");
  return t.stage === "work" ? pill("info", "в работе") : pill("", "не начато");
}
function cardHtml(t, o = {}) {
  const drag = t.src !== "s" && t.stage !== "done";
  const meta = [stPill(t), dueTag(t),
    t.steps.length ? `<span class="tm">${I("listc")}0/${t.steps.length}</span>` : "",
    t.comments.length ? `<span class="tm">${I("msgsq")}${t.comments.length}</span>` : "",
    o.who && t.src === "s" ? `<span class="tm w">${esc(t.raw.assignee || "")}</span>` : "",
    ...t.labels.filter((l) => !(t.src === "s" && (l === WST.blocked || l === WST.wait))).map((l) => `<span class="tm lbl">${I("tag")}${esc(l)}</span>`),
    t.src === "p" && t.raw.role ? `<span class="tm">${rtag(t.raw.role)}</span>` : "", t.src !== "s" ? agents.labelFor(t.key) : "", flagP(t.prio),
  ].join("");
  const proj = o.proj ? `<span class="tproj">${esc(t.project)}${I(SRC[t.src].icon)}</span>` : "";
  // действия на карточке (как в ERP): своё — «В работу» / «Вернуть»; поручение «ждёт меня» — «Принять» / «Вернуть»
  const acts = t.src === "s" ? (sgrp(t.raw) === "wait" ? `<div class="a"><button class="obtn pri" data-sacc="${esc(t.id)}">${I("check")}Принять</button><button class="obtn" data-card="${esc(t.key)}">${I("undo")}Вернуть</button></div>` : "")
    : t.stage === "done" ? "" : t.stage === "work" ? `<div class="a"><button class="obtn" data-qact="list" data-k="${esc(t.key)}">${I("undo")}Вернуть</button></div>`
    : `<div class="a"><button class="obtn" data-qact="work" data-k="${esc(t.key)}">${I("play")}В работу</button></div>`;
  return `<article class="tcard oh-cd${t.stage === "done" ? " done" : ""}${t.late || (t.src === "s" && sgrp(t.raw) === "late") ? " late" : ""}${S.card === t.key ? " sel" : ""}" data-card="${esc(t.key)}"${drag ? ' draggable="true"' : ""} tabindex="0">
    ${cbx(t)}<div class="tc"><div class="tc-t">${titleHtml(t.title, { I, esc })}</div>${t.desc ? `<div class="tc-d">${esc(t.desc.split("\n")[0])}</div>` : ""}
    <div class="tc-m">${meta}${proj}</div>${acts}</div></article>`;
}
function colHtml(c) {
  const body = c.body ?? (c.tasks.length ? c.tasks.map((t) => cardHtml(t, c.o)).join("") : c.top ? "" : `<div class="bempty">${c.empty}</div>`);
  return `<section class="bcol bcol-${c.id}${c.wide ? " wide" : ""}" data-drop="${c.id}"${c.tab ? ` data-tab="${c.tab}"` : ""}><header class="bcol-h">${c.icon ? I(c.icon) : ""}<h3>${esc(c.title)}</h3><span class="n">${c.n ?? c.tasks.length}</span>${c.sub ? `<span class="s">${esc(c.sub)}</span>` : ""}</header>
    <div class="bcol-b" data-scroll="${c.id}">${c.top || ""}${body}${c.foot || ""}</div></section>`;
}
const hint = (v, s = "") => `<div class="hint"><span class="hi">${I("unplug")}</span><div class="tx"><div class="v">${esc(v)}</div>${s ? `<div class="s">${esc(s)}</div>` : ""}</div></div>`;

// ── «Безопасность»: задачи «Безопасность: …» (накопитель + личные) теми же карточками, реестр ключей — security.js ──
function secView() {
  const ts = myTasks().map((t) => normTask(t)).filter(isSecurityTask).sort(sortT);
  S.cols = { sec: ts.map((t) => t.key) };
  return security.view({ tasks: ts, card: (t) => cardHtml(t, { proj: true }), hint, work: S.work, loading: !S.tasks && !S.tasksErr, tasksErr: S.tasksErr });
}

function personView() {
  const p = people().find((x) => x.name === S.person), name = S.person;
  const dep = (S.desk?.depts || []).find((x) => x.id === (p?.dept || "other"));
  const ts = (p?.tasks || []).map((t) => normTask(t, "s"));
  const byUpd = (a, b) => (b.raw.updated_at || "").localeCompare(a.raw.updated_at || "");
  const list = ts.filter((t) => t.stage === "list").sort((a, b) => (a.due || "9").localeCompare(b.due || "9") || sortT(a, b));
  const work = ts.filter((t) => t.stage === "work").sort(byUpd), done = ts.filter((t) => t.stage === "done").sort(byUpd);
  S.cols = { s_list: list.map((t) => t.key), s_work: work.map((t) => t.key), s_done: done.map((t) => t.key) };
  const late = ts.filter((t) => t.late).length;
  return `<section class="view"><div class="bwrap">
    <button class="back" data-act="people">${I("left")}Накопитель</button>
    <div class="phead"><span class="ps-av big" style="background:${avColor(name)}">${initials(name)}</span><div class="pt"><h2>${esc(name)}</h2>
      <div class="sub">${esc(dep?.name || "Без отдела")} · ${work.length} в работе · ${list.length} в списке${late ? ` · <span class="lt">${late} просрочено</span>` : ""}</div></div></div>
    ${(dep?.dash || []).length ? `<div class="dash"><span class="k">Дашборды отдела</span>${dep.dash.map((x) => `<a class="dlink" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${I("chart")}${esc(x.label)}</a>`).join("")}</div>` : ""}
    <div class="board">
      ${colHtml({ id: "s_list", title: "Общий список", sub: "новые и ждущие", tasks: list, top: p ? "" : `<div class="bempty">У человека нет задач в рабочей системе.</div>`, empty: "Ничего." })}
      ${colHtml({ id: "s_work", title: "В работе", tasks: work, empty: "Ничего." })}
      ${colHtml({ id: "s_done", title: "Готово", sub: "за 7 дней", tasks: done, empty: "Ничего." })}
    </div></div></section>`;
}

// ── окно задачи 9a (как в Todoist, рисунок 01.11): вёрстка — app/task-card.js + task-card.css, здесь — данные и обработчики ──
// Адрес «#task/<ключ>» (app/route.js): обновил страницу — окно открылось снова; «Назад» браузера закрывает окно.
function openCard(key) { if (S.card !== key) S.cardDocs = null; S.card = key; renderMain(); renderCard(); }
/** Данные задачи ещё грузятся (после обновления страницы с #task/…) — окно подождёт, а не закроется. */
const cardLoading = (key) => {
  const k = key?.[0];
  if (k === "d") return !S.wait && !S.waitErr;
  if (k === "j") return agents.jobs() === null;
  if (k === "b") return albina.cards() === null;
  if (k === "r") return recoveryCards() === null;
  return !S.tasks || (k === "s" && !S.desk && !S.deskErr);
};
/** Колонка задачи в Накопителе (nakopitel.js order → MINE_COLS), иначе — по статусу. */
function cardCol(t) {
  const id = Object.entries(S.cols || {}).find(([, a]) => a.includes(t.key))?.[0];
  const c = MINE_COLS.find((x) => x.id === id);
  if (c) return c.name;
  if (t.ext) return t.ext.col;
  return t.stage === "work" ? "В работе" : t.stage === "done" ? "Готово" : t.src === "p" ? "Личное" : "Общий список";
}
/** Документы задачи из описания — есть ли в базе (одна проверка на открытие окна, ответ кэшируется в task-about.js). */
async function cardDocs(t) {
  const key = t.key, paths = aboutOf({ title: t.title, detail: t.desc, comments: [] }).docs;
  if (!paths.length) { S.cardDocs = { key, map: {} }; return; }
  S.cardDocs = { key, map: null };
  const map = await docsMeta(api, paths);
  if (S.card !== key) return;
  S.cardDocs = { key, map }; renderCard();
}
function renderCard() {
  const l = document.getElementById("layer"), t = S.card && findTask(S.card);
  if (!t || !l) {
    if (S.card && cardLoading(S.card)) return; // откроется, когда придут задачи
    const had = !!S.card; S.card = null; S.cardDocs = null; if (l) l.innerHTML = ""; if (had) syncRoute(); return;
  }
  if (S.cardDocs?.key !== t.key) cardDocs(t);
  const old = l.querySelector(".tk9");
  const keepScroll = old?.querySelector(".tk-main")?.scrollTop, keepPage = old?.scrollTop;
  const sayEl = document.getElementById("tk-say"), draft = sayEl?.value || "", sayFocus = sayEl && document.activeElement === sayEl;
  const r = t.raw, ro = t.src === "s" || !!t.ext, agJob = ro ? null : agents.jobForTask(t.key);
  const ord = Object.values(S.cols || {}).find((a) => a.includes(t.key)) || [], i = ord.indexOf(t.key);
  const info = ro ? null : home.roleInfo(r);
  const hist = t.ext ? t.ext.hist : ro ? (r.events || []).filter((e) => e.kind === "status").slice(-12)
    .map((e) => ({ when: whenOf(e.at), text: `${e.who || "Система"} → ${WST[e.to_status] || e.to_status || ""}${e.text ? ": " + e.text : ""}` })) : [];
  l.innerHTML = taskCardHtml(t, {
    I, esc, col: cardCol(t), nav: { prev: i > 0, next: i >= 0 && i < ord.length - 1 }, focusMin: kanban.prefs()?.work || 0,
    role: info ? { ref: r.work_id ? "w" + r.work_id : "p" + r.id, name: info.name, icon: info.icon, role: info.role, sug: info.src === "rule" } : null,
    job: agJob ? { id: agJob.id, name: agents.nameOf(agJob.agent), waiting: agJob.waiting || 0 } : null,
    docs: S.cardDocs?.key === t.key ? (S.cardDocs.map ?? null) : null,
    dueText: (x) => (x.due ? dueTag(x, "x").replace(/<[^>]+>/g, "") : ""), dueInput: t.src === "p", prioEdit: t.src === "p",
    draft, hist, dept: t.src === "s" || (t.src === "d" && r.dept) ? deptName(r.dept) : "",
  });
  const el = l.querySelector(".tk9");
  if (keepScroll) el.querySelector(".tk-main").scrollTop = keepScroll;
  if (keepPage) el.scrollTop = keepPage;
  const due = document.getElementById("tk-due");
  if (due) due.onchange = () => taskAct(t.key, "due", due.value || null);
  const f = document.getElementById("tk-say-f");
  if (f) {
    const ta = document.getElementById("tk-say");
    const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, Math.round(innerHeight * 0.4)) + "px"; };
    if (ta.value) grow();
    if (sayFocus) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }
    ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const body = ta.value.trim(); if (!body) return;
      document.getElementById("tk-say-go").disabled = true;
      ta.value = "";
      if (!(await taskAct(t.key, "note", body))) { const nt = document.getElementById("tk-say"); if (nt) nt.value = body; }
    };
  }
  el.querySelector(".tk-more")?.addEventListener("toggle", (e) => { if (e.target.open) e.target.querySelector(".tk-mi")?.focus(); });
}
/** Сердце в поле «Сказать Светлане»: живой разговор со Светланой про эту задачу (voice.js, как «Говорить» на экране фокуса). */
function cardVoice() {
  const t = S.card && findTask(S.card); if (!t) return;
  const task = taskContext(t.title, voiceLines({ title: t.title, detail: t.desc, comments: t.raw.comments || [] }), []);
  closeLayer(); openVoice({ api, I, esc, toast, mail }, { task });
}

// ── действия: одна точка для накопителя (work_task через app/work-tasks.js) и личных задач (task_update / task_note) ──
const ACT_TOAST = { work: "Взял в работу", list: "Вернул из работы", done: "Готово", reopen: "Вернул из готовых", note: "Комментарий сохранён" };
const repaint = () => { renderMain(); renderChrome(); if (S.card) renderCard(); };
async function taskAct(key, act, val) {
  const raw = key?.[0] !== "s" ? rawOf(key) : null; if (!raw) return false;
  const prev = { ...raw };
  const st = { work: "in_progress", list: "open", done: "done", reopen: "open" }[act];
  if (st) raw.status = st;
  if (act === "prio") raw.priority = val;
  if (act === "due") raw.due = val;
  if (act !== "note") repaint();
  try {
    if (isWorkId(raw.id)) Object.assign(raw, await workTaskAction(api, raw, act, act === "note" ? val : ""));
    else {
      const body = act === "note" ? { action: "task_note", id: raw.id, body: val } : { action: "task_update", id: raw.id,
        ...({ work: { work: true }, list: { work: false }, done: { done: true }, reopen: { done: false }, prio: { priority: val }, due: { due: val } })[act] };
      Object.assign(raw, (await api("owner-app-data", body)).task);
    }
    if (ACT_TOAST[act]) toast(act === "done" ? "Готово: " + raw.title : ACT_TOAST[act]);
    return true;
  } catch (er) {
    for (const k of Object.keys(raw)) delete raw[k];
    Object.assign(raw, prev); toast(errText(er)); return false;
  } finally { repaint(); }
}

// «Принять» сданное поручение (как task_accept в ERP) — через витрину owner-feed op "task_accept" (PROPOSED: пока не выложена —
// подсказка и карточка с кнопкой «Ответить в рабочей системе»)
async function staffAccept(id) {
  const raw = staffTasks().find((t) => t.id === id); if (!raw) return;
  const prev = raw.status;
  raw.status = "done"; repaint();
  try {
    await api("owner-app-data", { action: "staff_task", id, op: "accept" });
    toast("Принято: " + raw.title); loadDesk(true);
  } catch (er) {
    raw.status = prev; repaint();
    if (er.message === "not_deployed") { toast("Принять отсюда пока нельзя — открой задачу в рабочей системе"); openCard("s:" + id); }
    else toast(errText(er));
  }
}

// ── перетаскивание карточки: «Общий список» / «Личное» ↔ «В работе» (на компьютере) ──
function dropAct(key, col) {
  const t = key && findTask(key); if (!t || t.src === "s" || t.stage === "done") return null;
  if (col === "work" && t.stage !== "work") return "work";
  if (t.stage === "work" && ((t.src === "w" && col === "list") || (t.src === "p" && col === "personal"))) return "list";
  return null;
}
const clearDnd = () => document.querySelectorAll(".dragging,.over,.dnd").forEach((x) => x.classList.remove("dragging", "over", "dnd"));
document.addEventListener("dragstart", (e) => {
  const c = e.target.closest?.('[draggable="true"][data-card]'); if (!c) return;
  S.drag = c.dataset.card; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", S.drag);
  requestAnimationFrame(() => { c.classList.add("dragging"); (document.getElementById("nk-board") || document.getElementById("board"))?.classList.add("dnd"); });
});
document.addEventListener("dragend", () => { S.drag = null; clearDnd(); });
document.addEventListener("dragover", (e) => {
  const z = e.target.closest?.("[data-drop]"); if (!z || !S.drag || !dropAct(S.drag, z.dataset.drop)) return;
  e.preventDefault(); e.dataTransfer.dropEffect = "move";
  document.querySelectorAll(".over").forEach((x) => x !== z && x.classList.remove("over")); z.classList.add("over");
});
document.addEventListener("drop", (e) => {
  const z = e.target.closest?.("[data-drop]"); if (!z || !S.drag) return;
  e.preventDefault();
  const k = S.drag, act = dropAct(k, z.dataset.drop); S.drag = null; clearDnd();
  if (act) taskAct(k, act);
});

// ── выбор роли ──
function openRole(target) {
  S.roleFor = target;
  const cur = target.role || null;
  document.getElementById("layer").innerHTML = `<div class="scrim" data-act="close-layer"></div>
    <div class="sheet rolesheet" role="dialog" aria-label="Роль"><div class="sheet-h"><h2>${titleHtml(target.title, { I, esc })}</h2><button class="ib" data-act="close-layer" aria-label="Закрыть">${I("x")}</button></div>
    <div class="sheet-b"><div class="sub">${esc(target.sub || "")}В какой роли это время?</div><div class="opts">
    ${ROLES.map((r) => `<button class="opt${cur === r ? " on" : ""}" data-setrole="${r}"><i style="background:${RC[r]}"></i>${ROLE[r][0].toUpperCase() + ROLE[r].slice(1)}</button>`).join("")}
    <button class="opt${cur ? "" : " on"}" data-setrole=""><i style="background:var(--none)"></i>Без роли</button></div></div></div>`;
}
async function setRole(role) {
  const t = S.roleFor; if (!t) return;
  const card = S.card; closeLayer(); S.card = card;
  try {
    if (t.kind === "task") {
      const j = await api("owner-app-data", { action: "task_update", id: t.id, role });
      const i = S.tasks.tasks.findIndex((x) => x.id === t.id); if (i >= 0) S.tasks.tasks[i] = j.task;
      renderMain(); if (S.card) renderCard();
    } else {
      await api("owner-app-data", t.kind === "focus" ? { action: "set_role", kind: "focus", id: t.id, role } : { action: "set_role", kind: "gcal", uid: t.uid, role, title: t.title });
      await loadCal();
    }
  } catch (e) { toast(errText(e)); }
}
function closeLayer() {
  if (voiceActive()) endVoice();
  S.ask.open = false; S.roleFor = null; albina.close(); nk.closeSheet();
  if (S.more) { S.more = false; renderChrome(); }
  if (agents.close()) return; // выбор ответственного закрылся — вернулись к карточке агента / форме нового агента
  const hadCard = !!S.card; S.card = null; S.cardDocs = null;
  const l = document.getElementById("layer"); if (l) l.innerHTML = "";
  if (hadCard && S.taskPushed && parseTask(location.hash)) { S.taskPushed = false; S.backPending = true; history.back(); } // закрыл окно = «Назад»
  if (hadCard && S.tab !== "cal") renderMain(); else if (hadCard) syncRoute();
}

// ── «Спросить» ──
function openAsk() {
  if (voiceActive()) endVoice();
  if (S.more) { S.more = false; renderChrome(); }
  S.ask.open = true;
  document.getElementById("layer").innerHTML = `<div class="scrim" data-act="close-layer"></div>
    <div class="sheet" role="dialog" aria-label="Спросить"><div class="sheet-h"><h2>Спросить</h2><button class="ib" data-act="close-layer" aria-label="Закрыть">${I("x")}</button></div>
    <div class="sheet-b" id="ask-b"></div>
    <form class="sheet-f" id="ask-f"></form></div>`;
  renderAskBody(); renderAskFoot(); mail.load();
  document.getElementById("askin")?.focus();
}
function answerHtml(a) {
  return esc(a).replace(/\[(\d+(?:\s*[,–-]\s*\d+)*)\]/g, (_, n) => `<sup>[${n}]</sup>`);
}
function renderAskBody() {
  const b = document.getElementById("ask-b"); if (!b) return;
  const it = S.ask.items;
  b.innerHTML = `<div id="mail-box">${mail.html()}</div>` + (!it.length ? `<div class="ask-empty">Спроси голосом или текстом: что обещал Кристине, что было по закупке, кто молчит по задачам. Ответ — только по найденному, с источниками.</div>`
    : it.map((x, i) => {
      if (x.pending) return `<div class="acard"><div class="q">${I(x.voice ? "mic" : "spark")}${esc(x.q || "Голосовой вопрос")}</div><div class="a"><span class="spin"></span> Ищу…</div></div>`;
      if (x.error) return `<div class="acard err"><div class="q">${I(x.voice ? "mic" : "spark")}${esc(x.q || "Голосовой вопрос")}</div><div class="a">${esc(x.error)}</div></div>`;
      const r = x.res, srcs = (r.sources || []).slice().sort((p, q) => (q.cited ? 1 : 0) - (p.cited ? 1 : 0) || p.n - q.n);
      const safeUrl = (u) => /^https?:\/\//i.test(u || "") ? u : null;
      return `<div class="acard"><div class="q">${I(x.voice ? "mic" : "spark")}${esc(r.question || x.q)}</div>
        <div class="a">${answerHtml(r.answer || "")}</div>
        ${srcs.length ? `<div class="srcs">${srcs.map((s) => `<div class="src${s.cited ? " cited" : ""}"><span class="n">${s.n}</span><div class="bd">
          <span class="lb">${esc(s.label || s.source)}${s.date ? " · " + esc(String(s.date).slice(0, 10)) : ""}</span><br>${esc(s.title || "")}
          ${safeUrl(s.url) ? ` <a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer" aria-label="Открыть источник">${I("link").replace('class="i ', 'style="width:12px;height:12px;vertical-align:-1px" class="i ')}</a>` : ""}</div></div>`).join("")}</div>` : ""}
        <div class="meta">${r.data_at ? "Данные на " + esc(new Date(r.data_at).toLocaleString("ru-RU", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })) : ""}${r.work_unavailable ? " · рабочая система недоступна, ответ только по личной базе" : ""}</div>
        ${r.id ? `<div class="rate"><button class="${x.rating === 1 ? "on" : ""}" data-rate="${i}:1" aria-label="Хороший ответ">${I("up_t")}Полезно</button><button class="${x.rating === -1 ? "on" : ""}" data-rate="${i}:-1" aria-label="Плохой ответ">${I("down_t")}Мимо</button></div>` : ""}</div>`;
    }).join(""));
  b.scrollTop = it.length ? b.scrollHeight : 0; // пока вопросов нет — сверху письма Светланы
}
function renderAskFoot() {
  const f = document.getElementById("ask-f"); if (!f) return;
  // микрофон — диктовка в поле (app/dictate.js): текст можно поправить перед отправкой
  f.innerHTML = `<textarea class="askin" id="askin" rows="1" placeholder="Спросить…" maxlength="1000" aria-label="Вопрос"></textarea>
    <button type="button" class="rbtn" data-dict-btn="askin" aria-label="Диктовать вопрос">${I("mic")}</button>
    <button class="rbtn send" id="asksend" aria-label="Отправить">${I("send")}</button>`;
  const ta = document.getElementById("askin");
  ta.oninput = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 120) + "px"; };
  ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } };
  f.onsubmit = (e) => { e.preventDefault(); const q = ta.value.trim(); if (q) { ta.value = ""; ta.oninput(); ask({ q }); } };
}
async function ask({ q, audio }) {
  const item = { q: q || "", voice: !!audio, pending: true };
  S.ask.items.push(item); renderAskBody();
  try {
    let body;
    if (audio) { body = new FormData(); body.append("audio", audio, "question." + (audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm")); }
    else body = { q };
    item.res = await api("owner-ask", body);
    if (item.res.status === "no_speech") { item.error = "Не разобрал вопрос в голосовом."; }
  } catch (e) { item.error = errText(e); }
  item.pending = false; renderAskBody();
}
async function rate(i, rating) {
  const x = S.ask.items[i]; if (!x?.res?.id) return;
  try { await api("owner-ask", { action: "rate", id: x.res.id, rating }); x.rating = rating; renderAskBody(); }
  catch (e) { toast(errText(e)); }
}
// ── клики ──
document.addEventListener("click", async (e) => {
  if (e.target.closest?.("#morning")) return; // клики окна утра — в morning.js
  document.querySelectorAll(".tk-more[open]").forEach((m) => { if (!m.contains(e.target)) m.open = false; }); // меню «Ещё» окна задачи
  if (kanban.onClick(e)) return; // «Доска» и режим фокуса — kanban.js
  if (home.onClick(e)) return; // «Пункт управления», «Задачи», «Разработка», выбор роли — home.js
  if (nk.onClick(e)) return; // «Накопитель» 3b: Мои / Сотрудники, отделы, колонки, «Отвечено», окна «Восстановление», «Новая задача» — nakopitel.js; клик по карточке — data-card → окно 9a
  const t = e.target.closest("button,[data-act],[data-card]");
  if (e.target.closest("a[href]")) return;
  if (!t) { if (S.menu) { S.menu = false; renderChrome(); } return; }
  const d = t.dataset;
  if ((d.agassign || d.agjob || d.asc) && S.card) { S.card = null; renderMain(); } // окно задачи сменяется окном агента / закупки
  if (albina.click(t)) return;
  if (agents.click(t)) return;
  if (mail.click(t, openAsk)) return;
  if (youtube.click(t)) return;
  if (recs.click(t)) { if (S.tab === "rec") syncRoute(); return; }
  if (d.act !== "menu" && S.menu && !t.closest(".menu,.sb-menu")) { S.menu = false; renderChrome(); }
  if (S.more && t.closest(".ms-sheet") && (d.go || d.jump || d.act === "music" || d.act === "logout")) closeLayer(); // «Ещё»: выбрал раздел — окно закрылось
  if (d.hc) { homeCalAct(d.hc); return; }
  if (d.hcday) { const need = monday(d.hcday) !== monday(S.anchor); S.anchor = d.hcday; if (isDesk() && S.tab === "home") { S.hview = "day"; localSet("hview", "day"); } S.hcScrolled = ""; renderMain(); if (need || !S.cal) loadCal(); return; }
  if (recoveryClick(t)) return;
  if (security.click(t)) return;
  if (d.go) { goTab(d.go); return; }
  if (d.qact) { taskAct(d.k, d.qact); return; }
  if (d.sacc) { staffAccept(d.sacc); return; }
  if (d.card) { openCard(d.card); return; }
  if (d.person !== undefined) { closeLayer(); S.tab = "inbox"; S.person = d.person; renderChrome(); renderMain(); return; }
  if (d.cardnav) { cardStep(+d.cardnav); return; }
  if (d.kfdoc && t.closest(".tk9")) { openDoc({ api, I, esc, toast, errText }, d.kfdoc); return; }
  if (d.tkvoice) { cardVoice(); return; }
  if (d.tact) { taskAct(S.card, d.tact); return; }
  if (d.tjob) { const [id, s] = d.tjob.split(":"); t.disabled = true; agents.setStatus(+id, s); return; } // поручение агенту из окна 9a (j:…)
  if (d.nkopen) { closeLayer(); nk.openSheet(d.nkopen); return; } // окно 9a пункта «Восстановления» → вся колонка
  if (d.prio) { taskAct(S.card, "prio", d.prio); return; }
  if (d.focus) { closeLayer(); kanban.openFocus(+d.focus); return; }
  if (d.jump === "agents") { closeLayer(); agents.setRoute(""); goTab("agents"); return; } // прежняя ссылка «Агенты» → кабинет агентов
  if (d.jump) { // прежние ссылки стола («Ждут тебя», «Восстановление»…) → колонка Накопителя 3b (nakopitel.js JUMP)
    closeLayer(); nk.jump(d.jump);
    S.tab = "inbox"; localSet("tab", "inbox"); S.person = null; renderChrome(); renderMain();
    const m = document.getElementById("main"); if (m) m.scrollTop = 0;
    nk.afterJump(); return;
  }
  if (d.view) { S.view = d.view; localSet("view", S.view); S.calScrolled = false; renderChrome(); renderMain(); loadCal(); return; }
  if (d.day) {
    const need = isDesk() && S.view === "three" ? true : monday(d.day) !== monday(S.anchor);
    S.anchor = d.day; S.mm = null; renderChrome(); renderMain(); if (need || !S.cal) loadCal(); return;
  }
  if (d.mm) { const b = S.mm || S.anchor.slice(0, 7) + "-01"; const dt = new Date(b + "T12:00:00Z"); dt.setUTCMonth(dt.getUTCMonth() + +d.mm); S.mm = dt.toISOString().slice(0, 7) + "-01"; renderSide(); return; }
  if (d.ev) {
    const ev = (S.cal?.events || []).find((x) => x.id === d.ev); if (!ev) return;
    const sub = ev.all_day ? "Весь день. " : `${tstr(ev.start)}–${tstr(ev.end)}. `;
    openRole(ev.kind === "focus" ? { kind: "focus", id: +ev.id.split(":")[1], title: ev.title, role: ev.role, sub } : { kind: "gcal", uid: ev.uid, title: ev.title, role: ev.role, sub });
    return;
  }
  if (d.trole) { const tk = isWorkId(d.trole) ? null : S.tasks.tasks.find((x) => x.id === +d.trole); if (tk) openRole({ kind: "task", id: tk.id, title: tk.title, role: tk.role, sub: "" }); return; }
  if (d.setrole !== undefined) { setRole(d.setrole || null); return; }
  if (d.done) { const tk = findTask(d.done); if (tk) taskAct(tk.key, tk.stage === "done" ? "reopen" : "done"); return; }
  if (d.take) {
    try {
      const j = await api("owner-app-data", { action: "task_update", id: +d.take, today: true });
      const i = S.tasks.tasks.findIndex((x) => x.id === +d.take); if (i >= 0) S.tasks.tasks[i] = j.task;
      toast("Взял на сегодня: " + j.task.title); renderMain(); renderChrome();
    } catch (er) { toast(errText(er)); }
    return;
  }
  if (d.rate) { const [i, r] = d.rate.split(":").map(Number); rate(i, r); return; }
  switch (d.act) {
    case "today": S.anchor = todayW(); S.mm = null; S.calScrolled = false; renderChrome(); renderMain(); loadCal(); break;
    case "prev": case "next": {
      const k = d.act === "prev" ? -1 : 1, step = S.view === "day" ? 1 : S.view === "three" ? 3 : 7;
      S.anchor = addDays(S.anchor, k * step); S.mm = null; renderChrome(); renderMain(); loadCal(); break;
    }
    case "reload": { // 01.11: в Накопителе кнопка крутится, пока грузится, потом «Обновлено ЧЧ:ММ» или «Не обновилось — нет связи»
      S.deskAt = S.waitAt = S.albAt = Date.now(); loadCal();
      const p = Promise.all([loadTasks(true), loadDesk(true), loadWait(true)]).then(() => !S.tasksErr && !S.deskErr && S.work?.connected !== false && !S.work?.stale);
      albina.load(); loadRecovery(); security.load(true); mail.load(true); agents.load(true); youtube.load(true); recs.load(true);
      if ((S.tab === "inbox" && !S.person) || S.tab === "home") nk.reloading(p);
      break;
    }
    case "wait-unhide": S.waitHidden = {}; saveHidden(S.waitHidden); renderMain(); renderSide(); break;
    case "people": S.person = null; S.tab = "inbox"; renderChrome(); renderMain(); break;
    case "music": openMorning(); break;
    case "sbmini": S.sbMini = !S.sbMini; localSet("sbmini", S.sbMini ? "1" : ""); renderNav(); break;
    case "theme-next": cycleTheme(); break;
    case "more": if (S.more) closeLayer(); else openMore(); break;
    case "menu": S.menu = !S.menu; renderChrome(); break;
    case "logout": S.menu = false; if (DEV) toast("В режиме разработки входа нет."); else logout(); break;
    case "new-task":
      S.tab = "inbox"; localSet("tab", "inbox"); S.person = null; renderChrome(); renderMain(); nk.openSheet("add"); break;
    case "close-layer": closeLayer(); break;
  }
});
function cardStep(k) {
  const o = Object.values(S.cols || {}).find((a) => a.includes(S.card)) || [], n = o[o.indexOf(S.card) + k];
  if (n) openCard(n);
}
document.addEventListener("keydown", (e) => {
  if (morningOpen()) return; // окно утра: горячие клавиши стола не работают
  if (kanban.onKey(e)) return; // режим фокуса: горячие клавиши стола не работают; Enter на карточке доски — фокус
  if (home.onKey(e)) return; // v3: Q — быстрое добавление, 1–5 / ⌘1–⌘5 — задачи режима разработки, Esc — закрыть выбор роли
  if (S.tab === "inbox" && !S.person && !S.card && nk.onKey(e)) return; // Накопитель: Q — новая задача, Enter — открыть, Esc — закрыть меню отделов
  if (S.tab === "agents" && !S.card && !document.getElementById("layer")?.innerHTML && agents.onKey(e)) return; // кабинет «Агенты»: Esc — панель → карточка → канбан
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "");
  if (e.key === "Escape" && document.getElementById("layer")?.innerHTML && !voiceActive()) closeLayer();
  else if (S.card && !typing && !S.roleFor && (e.key === "ArrowDown" || e.key === "j")) { e.preventDefault(); cardStep(1); }
  else if (S.card && !typing && !S.roleFor && (e.key === "ArrowUp" || e.key === "k")) { e.preventDefault(); cardStep(-1); }
  else if (!S.card && !typing && e.key === "Enter" && e.target?.dataset?.card) openCard(e.target.dataset.card);
});
let lastDesk = isDesk();
addEventListener("resize", () => { const d = isDesk(); if (d !== lastDesk) { lastDesk = d; S.calScrolled = false; renderChrome(); renderMain(); loadCal(); } });
setInterval(() => { if (S.tab === "cal" && document.visibilityState === "visible" && !S.roleFor && !S.ask.open) renderMain(); }, 60_000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && (S.cal || S.tasks)) { checkMorning(); loadCal(); loadTasks(); loadRecovery(); } });
// опрос задач раз в 3 мин, только пока вкладка видна (скрытая — молчит; при возврате обновит visibilitychange)
setInterval(() => { if (document.visibilityState === "visible" && S.tasks && !S.offline && Date.now() - tasksAt >= WORK_POLL_MS) loadTasks(); }, 30_000);

// ── запуск ──
async function boot() {
  if (DEV) return startApp();
  const s = await currentSession(sb.auth, hasStored);
  if (s.offline) return showOffline();
  S.offline = false; clearTimeout(offlineTimer);
  if (!s.session) return showEmail();
  S.email = s.session.user?.email || "";
  if (S.cal || S.tasks) { loadCal(); loadTasks(); return; } // приложение уже на экране — после сбоя связи просто обновляем данные
  return afterLogin();
}
// экран входа — только при настоящем выходе (кнопка «Выйти» или Supabase признал refresh-токен недействительным)
sb.auth.onAuthStateChange((ev) => {
  if (DEV) return;
  if (ev === "SIGNED_OUT") { S.offline = false; S.cal = S.tasks = null; showEmail(); }
  // связь вернулась и токен обновился, пока висел экран «Нет связи» — подключаемся (вне колбэка: в нём нельзя ждать supabase)
  else if (S.offline && (ev === "TOKEN_REFRESHED" || ev === "SIGNED_IN")) setTimeout(boot, 0);
});
addEventListener("online", () => { if (S.offline) boot(); else if (S.cal || S.tasks) { loadCal(); loadTasks(); } });
if ("serviceWorker" in navigator && !DEV) navigator.serviceWorker.register("sw.js").catch(() => {});
boot();
