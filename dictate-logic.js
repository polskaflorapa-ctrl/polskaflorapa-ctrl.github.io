// Чистая логика диктовки CEOroom (без DOM и сети) — покрыта tests/dictate_logic_test.ts. Экран и запись — app/dictate.js.
//
// Как режем длинную диктовку (он диктует по несколько минут, с паузами):
//   кусок не короче CUT_MIN_MS; дальше режем на первой паузе ≥ CUT_PAUSE_MS (слово не рвётся — в паузе нечего терять);
//   пауз нет — режем на CUT_MAX_MS (новый кусок начинается ДО остановки старого — без дыры). Кусок без речи не шлём
//   (на тишине модели распознавания «слышат» субтитры). Пауза сама по себе запись НЕ останавливает; стоп — только нажатием,
//   уход со страницы, потолок MAX_TOTAL_MS или IDLE_STOP_MS полной тишины (забыл выключить).

export const CUT_MIN_MS = 20_000;
export const CUT_MAX_MS = 75_000;
export const CUT_PAUSE_MS = 700;
/** Уровень (RMS 0..1), выше которого считаем, что он говорит. */
export const VOICE_RMS = 0.015;
/** Меньше столько речи в куске — кусок не шлём. */
export const MIN_VOICE_MS = 350;
export const MAX_TOTAL_MS = 30 * 60_000;
export const IDLE_STOP_MS = 4 * 60_000;
/** Нажал и держит дольше — «рация»: отпустил = стоп. Короче — переключатель: нажал — пишет, нажал — стоп. */
export const HOLD_MS = 400;
/** Повторы отправки куска при сбое сети / сервера. */
export const RETRIES = 3;

/** Резать ли кусок сейчас. segMs — длина текущего куска, quietMs — сколько уже тишина. */
export function shouldCut({ segMs, quietMs }) {
  if (segMs >= CUT_MAX_MS) return true;
  return segMs >= CUT_MIN_MS && quietMs >= CUT_PAUSE_MS;
}

/** Кусок стоит слать: в нём была речь (по уровню). Нет анализатора (voicedMs = null) — шлём всё. */
export function worthSending(voicedMs) {
  return voicedMs == null || voicedMs >= MIN_VOICE_MS;
}

/** RMS по выборке байтового сигнала анализатора (getByteTimeDomainData: 128 = ноль). */
export function rmsOf(bytes) {
  if (!bytes || !bytes.length) return 0;
  let s = 0;
  for (let i = 0; i < bytes.length; i++) { const v = (bytes[i] - 128) / 128; s += v * v; }
  return Math.sqrt(s / bytes.length);
}

/** «0:42», «12:05». */
export function fmtTime(ms) {
  const t = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** Формат записи: что умеет браузер (Chrome — webm/opus, Safari — mp4/aac). */
export const MIMES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
export function pickMime(isSupported) {
  try { return MIMES.find((m) => isSupported?.(m)) || ""; } catch { return ""; }
}
/** Имя файла для owner-transcribe: расширение по типу (как в «Спросить»). */
export function audioName(mime) {
  const m = String(mime || "").toLowerCase();
  return "dictation." + (m.includes("mp4") || m.includes("aac") ? "m4a" : m.includes("ogg") ? "ogg" : m.includes("wav") ? "wav" : "webm");
}

/** Хвост уже продиктованного/написанного в поле — подсказка модели для связности кусков. */
export function contextTail(text, n = 300) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const cut = t.slice(-n), sp = cut.indexOf(" ");
  return sp > 0 && sp < 40 ? cut.slice(sp + 1) : cut;
}

const END_SENT = /[.!?…]["»)]?\s*$/;
/**
 * Вставить продиктованный кусок в текст поля на место курсора [start, end) с пробелами по краям.
 * Кусок после конца предложения — с большой буквы; кусок посреди фразы (резали на паузе) — первая буква строчная,
 * если это не имя/аббревиатура (второе слово-заглавная, «PR», «CEOroom» не трогаем). → { value, caret }.
 */
export function insertText(value, start, end, add) {
  const v = String(value ?? "");
  let a = String(add || "").replace(/\s+/g, " ").trim();
  if (!a) return { value: v, caret: Math.min(Math.max(0, end ?? v.length), v.length) };
  const s = Math.min(Math.max(0, Number.isInteger(start) ? start : v.length), v.length);
  const e = Math.min(Math.max(s, Number.isInteger(end) ? end : s), v.length);
  const before = v.slice(0, s), after = v.slice(e);
  const prev = before.replace(/\s+$/, "");
  if (prev && !END_SENT.test(prev) && /[\p{L}\d,;:—–-]$/u.test(prev)) a = lowerFirst(a);
  else if (!prev || END_SENT.test(prev)) a = upperFirst(a);
  const lead = before && !/\s$/.test(before) && !/^[.,!?;:…)»]/.test(a) ? " " : "";
  const tail = after && !/^[\s.,!?;:…)»]/.test(after) ? " " : "";
  const value2 = before + lead + a + tail + after;
  return { value: value2, caret: (before + lead + a).length };
}
function upperFirst(s) { return s.charAt(0).toLocaleUpperCase("ru") + s.slice(1); }
/** Первую букву — строчной, только если это обычное слово: «Завтра» → «завтра»; «Паша», «PR», «CEOroom» — как есть. */
function lowerFirst(s) {
  const w = s.split(/[\s,.;:!?]/)[0] || "";
  if (w.length < 2 || w !== upperFirst(w.toLocaleLowerCase("ru"))) return s; // аббревиатура / смешанный регистр
  if (NAMES.has(w.toLocaleLowerCase("ru"))) return s;
  return w.toLocaleLowerCase("ru") + s.slice(w.length);
}
/** Слова с большой буквы посреди фразы (имена, города, названия) — первую букву куска не опускаем. */
const NAMES = new Set([
  "паша", "мачей", "maciej", "кристина", "александра", "анна", "светлана", "альбина", "фокусник", "владимир", "илона", "данил", "каролина",
  "кельце", "бельско", "краков", "вроцлав", "катовице", "познань", "ченстохова", "польша", "polska", "claude", "клод", "supabase", "kommo",
]);

/**
 * Поле годится для диктовки. a — снимок атрибутов: { tag, type, inputmode, autocomplete, nodict, readonly, disabled, cls }.
 * Да: textarea, текстовые input (кроме кодов, почты, чисел, дат); нет: data-nodict, только чтение, поля входа (.field).
 */
export function eligible(a) {
  if (!a || a.nodict || a.readonly || a.disabled) return false;
  const tag = String(a.tag || "").toLowerCase();
  if (tag === "textarea") return true;
  if (tag !== "input") return false;
  const type = String(a.type || "text").toLowerCase();
  if (!["text", "search", ""].includes(type)) return false;
  if (["numeric", "decimal", "email", "tel", "url"].includes(String(a.inputmode || "").toLowerCase())) return false;
  if (/one-time-code|email|password|username|tel/.test(String(a.autocomplete || "").toLowerCase())) return false;
  if (/(^|\s)field(\s|$)/.test(String(a.cls || ""))) return false; // вход: почта и коды
  return true;
}

/** Длиннее maxlength поля — предупредить (не резать: он решит, как отправить). */
export function overLimit(value, maxLength) {
  const m = Number(maxLength);
  return m > 0 && String(value || "").length > m;
}
