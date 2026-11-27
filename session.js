// Сессия входа CEOroom: владелец входит один раз и остаётся в системе на этом устройстве, пока сам не нажмёт «Выйти».
// Временный сбой — НЕ выход: нет сети после сна ноутбука, iPhone вернулся из фона, 5xx у Supabase. supabase-js в таком
// случае оставляет сессию в хранилище, но getSession() отдаёт session: null + ошибку — раньше приложение принимало это
// за «не вошёл» и показывало экран входа. Теперь: ждём связь и повторяем.
// Экран входа — только если сессии нет совсем или Supabase ответил, что refresh-токен недействителен (тогда supabase-js
// сам удаляет сессию и шлёт SIGNED_OUT).
// Без DOM и без supabase-js — логика проверяется тестом tests/session_test.ts.

/** Временная ошибка сети/сервера (повторить позже), а не «сессия недействительна». */
export function isTransient(err) {
  if (!err) return false;
  if (err.name === "AuthRetryableFetchError" || err instanceof TypeError) return true;
  const st = Number(err.status);
  if (st === 0 || st === 408 || st === 429 || st >= 500) return true;
  return /failed to fetch|load failed|networkerror|network request|fetch failed|timed? ?out|offline/i.test(String(err.message || ""));
}

/** Сессия, сохранённая supabase-js в хранилище (storageKey), или null. Только чтение. */
export function storedSession(storage, key) {
  try {
    const v = JSON.parse(storage?.getItem(key) || "null");
    return v && typeof v === "object" && v.access_token && v.refresh_token && "expires_at" in v ? v : null;
  } catch {
    return null;
  }
}

/**
 * Текущая сессия без ложных выходов.
 * → { session } — вошёл; { session: null, offline: true } — вход сохранён, но сейчас нет связи; { session: null } — не вошёл.
 * hasStored() — есть ли сессия в хранилище (supabase-js держит её там при временной ошибке и удаляет при недействительной).
 */
export async function currentSession(auth, hasStored = () => false) {
  let r;
  try { r = await auth.getSession(); } catch (e) { r = { data: { session: null }, error: e }; }
  const session = r?.data?.session || null;
  if (session) return { session };
  if (r?.error && (isTransient(r.error) || hasStored())) return { session: null, offline: true };
  return { session: null };
}

/** Ответ функции «токен не принят»: 401 или наш 403 { error: "forbidden" } (функции owner-* отвечают так и на просроченный JWT). */
export const authRejected = (status, body) => status === 401 || (status === 403 && body?.error === "forbidden");

const err = (m) => Object.assign(new Error(m), { status: 0 });

/**
 * Запрос к функции с токеном владельца. send(accessToken) → { status, body }.
 * 401/403 forbidden → один раз обновить токен (refreshSession) и повторить. Сам никогда не выходит из системы:
 * выход возможен только если Supabase признал refresh-токен недействительным (это делает supabase-js, событие SIGNED_OUT).
 * Ошибки: "offline" — нет связи, вход сохранён; "no_session" — не вошёл.
 */
export async function authedFetch(auth, hasStored, send) {
  const s = await currentSession(auth, hasStored);
  if (s.offline) throw err("offline");
  if (!s.session) throw err("no_session");
  const res = await send(s.session.access_token);
  if (!authRejected(res.status, res.body)) return res;
  let fresh;
  try { fresh = await auth.refreshSession(); } catch (e) { fresh = { data: { session: null }, error: e }; }
  const ns = fresh?.data?.session;
  if (ns?.access_token) return await send(ns.access_token);
  if (fresh?.error && (isTransient(fresh.error) || hasStored())) throw err("offline");
  return res;
}

// ── запасная копия входа ──
// Сессия supabase-js лежит в localStorage. Chrome может потерять localStorage сайта целиком (так было 29.10: хранилище
// профиля пересоздано, вход на ceoroom.pages.dev пропал, хотя на сервере сессия жива) — и владелец снова вводит почту,
// код и TOTP. Поэтому каждую запись сессии дублируем в IndexedDB того же сайта и, если localStorage пуст, поднимаем
// вход оттуда. Безопасность та же: тот же сайт, тот же refresh-токен; выход (кнопка или отказ Supabase) стирает обе копии.

/**
 * Хранилище для supabase-js (auth.storage): primary — localStorage (синхронный), backup — { get, set, del } c Promise.
 * Читает из primary, при пустом — из backup и восстанавливает primary. Пишет и удаляет в обоих.
 */
export function mirroredStorage(primary, backup) {
  const pGet = (k) => { try { return primary?.getItem(k) ?? null; } catch { return null; } };
  const quiet = async (f) => { try { return await f(); } catch { return null; } };
  return {
    async getItem(k) {
      const v = pGet(k);
      if (v != null) {
        // вход сделан до появления копии — дописываем её, не задерживая чтение
        quiet(async () => { if ((await backup.get(k)) !== v) await backup.set(k, v); });
        return v;
      }
      const b = await quiet(() => backup.get(k));
      if (b == null) return null;
      try { primary?.setItem(k, b); } catch { /* приватный режим */ }
      return b;
    },
    async setItem(k, v) {
      try { primary?.setItem(k, v); } catch { /* приватный режим */ }
      await quiet(() => backup.set(k, v));
    },
    async removeItem(k) {
      try { primary?.removeItem(k); } catch { /* нет хранилища */ }
      await quiet(() => backup.del(k));
    },
  };
}

/** Ключ-значение в IndexedDB этого сайта: { get, set, del }. Без IndexedDB — пустышка (всё равно работает localStorage). */
export function idbStore(idb = globalThis.indexedDB, name = "ceoroom-auth-backup") {
  if (!idb) return { get: async () => null, set: async () => {}, del: async () => {} };
  let dbp = null;
  const db = () => dbp ??= new Promise((ok, fail) => {
    const r = idb.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; fail(r.error); };
  });
  const run = async (mode, f) => {
    const d = await db();
    return await new Promise((ok, fail) => {
      const tx = d.transaction("kv", mode);
      const req = f(tx.objectStore("kv"));
      tx.oncomplete = () => ok(req.result ?? null);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  };
  return {
    get: (k) => run("readonly", (s) => s.get(k)),
    set: (k, v) => run("readwrite", (s) => s.put(v, k)),
    del: (k) => run("readwrite", (s) => s.delete(k)),
  };
}

/** Открыт не основной сайт (localhost без ?dev=1, превью-ветка …ceoroom.pages.dev): вход здесь свой, отдельный. */
export const isForeignOrigin = (origin, main) => !!main && String(origin).replace(/\/$/, "") !== String(main).replace(/\/$/, "");
