// CEOroom — режим «Утро»: чистая логика (без DOM и сети), покрыта tests/morning_test.ts.
// Утро включается само при первом открытии CEOroom с 04:00 до 12:00 по Варшаве, если сегодняшнее утро ещё не закрыто
// (пройдено или выключено). Сервер (owner_morning) главнее; запись в браузере — запасная, если сервер не ответил.

export const MORNING_TZ = "Europe/Warsaw";
/** Окно утра в минутах по Варшаве: с 04:00 (ночью не включается) до 12:00. */
export const MORNING_FROM = 4 * 60;
export const MORNING_UNTIL = 12 * 60;

const FMT = new Intl.DateTimeFormat("en-CA", { timeZone: MORNING_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** День (YYYY-MM-DD) и минуты от полуночи по Варшаве. */
export function warsawNow(nowMs = Date.now()) {
  const p = Object.fromEntries(FMT.formatToParts(new Date(nowMs)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}

/** Утро закрыто (пройдено или выключено) для этого дня по записи сервера или браузера. */
export const isClosed = (rec, day) => !!rec && rec.day === day && (rec.status === "done" || rec.status === "skipped");

/**
 * Показать окно утра само? Да — если сейчас утро по Варшаве и ни сервер, ни браузер не знают, что сегодняшнее утро закрыто.
 * server — {day, status} из owner_morning (null — записи нет или сервер не ответил), local — то же из localStorage.
 */
export function morningDue(nowMs, server, local) {
  const { day, min } = warsawNow(nowMs);
  if (min < MORNING_FROM || min >= MORNING_UNTIL) return false;
  return !isClosed(server, day) && !isClosed(local, day);
}

/** Какие шаги пройдены: done — отметки сервера/браузера {id: время}. */
export const stepsLeft = (steps, done) => steps.filter((s) => !done?.[s.id]);
/** Чем записать выключение: все шаги пройдены — «пройдено», иначе — «пропущено». */
export const closeStatus = (steps, done) => (stepsLeft(steps, done).length ? "skipped" : "done");
