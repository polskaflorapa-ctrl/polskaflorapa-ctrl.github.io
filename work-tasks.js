// Рабочий накопитель владельца (owner_tasks рабочей системы) для стола CEOroom — только данные, без вёрстки.
// Источник: owner-app-data action "work_tasks" (витрина owner-feed op "owner_tasks"), запись — action "work_task"
// (op "owner_task_update"). Стол получает их как обычные задачи:
//   { id: "w<номер>", work_id, source: "work", title, detail, status: "open"|"in_progress"|"done", priority: "p1".."p4", due,
//     project, owner, owner_label, comments: [{ at, who, text }], role: null, why, answer, created_at, updated_at, done_at }
// Только owner vladimir / together (MINE): задачи Claude и решения на стол не идут. Исключение — задачи «Безопасность: …»
// (сменить пароль и т. п.): их делает владелец, кто бы ни поставил; они же — в разделе «Безопасность» (app/security.js).
// Колонки: in_progress → «В работе», open → «Общий список», done (закрыто за сутки) → «Выполнено».
// project — метка в начале заголовка «[CRM] …», иначе кто делает (Ты / Claude / Вместе / Решение).
// comments — строки обратной связи и заметок из done_note («— ДД.ММ ЧЧ:ММ Кто: текст»; прочие строки — без даты) + ответ на решение.

import { isSecurityTask } from "./security.js";

export const WORK_PREFIX = "w";
export const isWorkId = (id) => typeof id === "string" && /^w\d+$/.test(id);
const OWNER = { vladimir: "Ты", claude: "Claude", together: "Вместе", decision: "Решение" };
// На столе владельца — только его задачи и общие («Вместе»); задачи Claude и записи решений сюда не попадают.
export const MINE = new Set(["vladimir", "together"]);
const LINE = /^—\s+(\d{2}\.\d{2}(?:\s+\d{2}:\d{2})?)\s+([^:]{1,60}):\s*(.*)$/;

/** done_note (+ answer) → [{ at: "ДД.ММ ЧЧ:ММ" | null, who | null, text }] в порядке записи. */
export function parseComments(doneNote, answer) {
  const out = [];
  for (const raw of String(doneNote || "").split("\n")) {
    const l = raw.trim();
    if (!l) continue;
    const m = LINE.exec(l);
    if (m) out.push({ at: m[1], who: m[2].trim(), text: m[3] });
    else if (out.length && out[out.length - 1].at === null && out[out.length - 1].who === null) out[out.length - 1].text += "\n" + l;
    else out.push({ at: null, who: null, text: l });
  }
  if (answer) out.push({ at: null, who: "Ответ", text: String(answer) });
  return out;
}

/** Строка owner-app-data (WorkTask) → задача стола. */
export function toDeskTask(t) {
  return {
    id: WORK_PREFIX + t.id, work_id: t.id, source: "work", title: t.title, detail: t.detail || null,
    status: t.status, priority: t.priority || "p3", due: t.due || null,
    project: t.tag || OWNER[t.owner] || null, owner: t.owner || null, owner_label: OWNER[t.owner] || null,
    comments: parseComments(t.done_note, t.answer), role: null, why: t.why || null, answer: t.answer || null,
    created_at: t.created_at || null, updated_at: t.updated_at || null, done_at: t.done_at || null,
  };
}

/**
 * Загрузить рабочий накопитель. → { connected, at?, error?, tasks, all } (нет связи — tasks: [], all: [] и код ошибки).
 * tasks — стол «Задачи» (только MINE + «Безопасность: …»); all — «Доска» (app/kanban.js): и задачи Claude, без записей решений.
 */
export async function loadWorkTasks(api, fresh = false) {
  const j = await api("owner-app-data", { action: "work_tasks", fresh });
  const w = j?.work || {};
  if (!w.connected) return { connected: false, error: w.error || "нет данных", tasks: [], all: [] };
  const rows = (w.tasks || []).filter((t) => t.owner !== "decision");
  return {
    connected: true, at: w.at || null, stale: w.stale === true, ...(w.stale && w.error ? { error: w.error } : {}),
    tasks: rows.filter((t) => MINE.has(t.owner) || isSecurityTask(t)).map(toDeskTask), all: rows.map(toDeskTask),
  };
}

/** «ЧЧ:ММ» по Варшаве — для подписи «данные на …», когда накопитель отдан из кэша. */
export function hhmm(iso) {
  const t = Date.parse(iso || "");
  return Number.isFinite(t) ? new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(t)) : "";
}

export const WORK_MIN_MS = 60_000, WORK_FRESH_MS = 20_000, WORK_POLL_MS = 180_000;
/**
 * Один общий источник рабочего накопителя для всего CEOroom (стол, главная v3, «Доска», режим фокуса и разработки):
 *   · не чаще раза в minMs (60 с) — повторные вызовы (фокус окна, перерисовки, переходы) получают тот же ответ;
 *   · fresh (после своего действия, «Обновить») — не чаще раза в freshMs (20 с);
 *   · одновременные вызовы делят один запрос;
 *   · сервер не ответил, а прежний ответ был — остаётся прежний с stale:true (подпись «данные на ЧЧ:ММ»), а не пустой стол.
 * Опрос по таймеру — в app.js (WORK_POLL_MS, только пока вкладка видна).
 */
export function createWorkSource(api, { now = Date.now, minMs = WORK_MIN_MS, freshMs = WORK_FRESH_MS, load = loadWorkTasks } = {}) {
  let last = null, at = 0, flight = null;
  function get(fresh = false) {
    if (flight) return flight;
    if (last && now() - at < (fresh ? freshMs : minMs)) return Promise.resolve(last);
    flight = load(api, fresh).then((w) => {
      const keep = !w.connected && last?.connected;
      last = keep ? { ...last, stale: true, error: w.error } : w;
      at = now();
      return last;
    }).finally(() => { flight = null; });
    return flight;
  }
  return { get, peek: () => last, age: () => (last ? now() - at : Infinity) };
}

/**
 * Действие над задачей рабочего накопителя: "work" — взять в работу, "list" — вернуть в общий список, "done" — готово,
 * "reopen" — вернуть из готовых, "note" — только обратная связь. note (до 2000 знаков) уходит вместе с любым действием.
 * → обновлённая задача стола.
 */
export async function workTaskAction(api, task, op, note = "") {
  const id = task.work_id ?? Number(String(task.id).slice(WORK_PREFIX.length));
  const body = { action: "work_task", id, op };
  if (note && note.trim()) body.note = note.trim();
  const j = await api("owner-app-data", body);
  return toDeskTask(j.task);
}
