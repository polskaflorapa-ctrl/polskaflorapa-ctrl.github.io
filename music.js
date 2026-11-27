// CEOroom — «Утро»: утренний плейлист владельца (YouTube) в своём плеере — корпус-«железка» в духе настольных плееров
// конца 90-х: ЖК-табло (бегущая строка, время, номер трека), «волны» эквалайзера, назад / пауза-плей / стоп / вперёд,
// громкость, перемотка. Дизайн свой, без чужих логотипов и графики. Стили — app/player.css.
// Браузер включает звук только из жеста, поэтому плеер создаётся по нажатию «Утро» в шапке или шага «Музыка» (autoplay=1).
// Плеер живёт вне #root (в body): перерисовка шапки, календаря и стола его не трогает — музыка не прерывается. iframe
// после создания не переносится по DOM (перенос = перезагрузка): полный и свёрнутый вид — только CSS-сетка.
// Правила YouTube (developers.google.com/youtube/terms): видео не прятать (запрещён «фоновый» плеер), окно видео не меньше
// 200×200, ничего поверх плеера. Поэтому окно видео видно в обоих видах: в полном — 16:9 (не ниже 200), в свёрнутом — 200×200.
// Управление и данные (название, время, длительность, состояние, громкость) — IFrame Player API YouTube по его же протоколу
// postMessage (enablejsapi=1): те же функции playVideo / pauseVideo / nextVideo / previousVideo / stopVideo / seekTo /
// setVolume / mute и события onReady / onStateChange / onError / infoDelivery (поля getVideoData, getCurrentTime, getDuration).
// Скрипт www.youtube.com/iframe_api не грузим: CSP приложения пускает скрипты только свои (script-src 'self'), а чужой код
// на странице с сессией владельца — лишний риск. Настоящий спектр из iframe недоступен — эквалайзер декоративный.
// Треки лейблов («… - Topic») YouTube часто не отдаёт во встроенный плеер — на табло подсказка и ссылка
// «Открыть в YouTube Music». Позиция (для обычного экрана и для окна утра отдельно), вид и громкость — localStorage.

/** Плейлист утренней музыки (YouTube list=…). Сменить плейлист — только здесь. */
export const MORNING_PLAYLIST = "PLaH9AgTU98q8";
export const YT_ORIGIN = "https://www.youtube-nocookie.com";
const LS = "ceoroom.player";

/** Адрес встроенного плеера: youtube-nocookie, плейлист целиком, autoplay — только после нажатия.
 *  origin — адрес страницы: включает IFrame API (enablejsapi=1), без него плеер просто играет. */
export function playerUrl(list = MORNING_PLAYLIST, autoplay = true, origin = "") {
  const q = new URLSearchParams({ list, rel: "0", playsinline: "1" });
  if (autoplay) q.set("autoplay", "1");
  if (origin) { q.set("enablejsapi", "1"); q.set("origin", origin); }
  return `${YT_ORIGIN}/embed/videoseries?${q}`;
}

// ── логика без DOM (tests/music_test.ts) ──

/** Секунды → «м:сс» / «ч:мм:сс»; мусор и отрицательное → «0:00». */
export function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Код состояния YouTube → наше имя: -1 не начато, 0 конец, 1 играет, 2 пауза, 3 загрузка, 5 готов (после стопа). */
export function stateName(code) {
  return { "-1": "idle", 0: "ended", 1: "play", 2: "pause", 3: "buffer", 5: "cued" }[code] ?? "idle";
}

/** Что показать на табло словом. */
export const STATE_LABEL = { play: "ИГРАЕТ", pause: "ПАУЗА", buffer: "ЗАГРУЗКА", ended: "КОНЕЦ", cued: "СТОП", idle: "СТОП" };

/** Эквалайзер движется только во время игры. */
export const isPlaying = (s) => s.state === "play";

/** Кнопка пауза-плей: при игре или загрузке — пауза, иначе — плей. */
export const toggleCmd = (s) => (s.state === "play" || s.state === "buffer" ? "pauseVideo" : "playVideo");

export const EMPTY = Object.freeze({
  ready: false, state: "buffer", title: "", author: "", videoId: "", time: 0, at: 0, duration: 0,
  index: -1, count: 0, volume: 100, muted: false, error: 0,
});

/** Сообщение от iframe: строка JSON или объект; чужое и битое → null. */
export function parseMsg(data) {
  if (data && typeof data === "object") return data;
  if (typeof data !== "string" || data[0] !== "{") return null;
  try { const o = JSON.parse(data); return o && typeof o === "object" ? o : null; } catch { return null; }
}

/** «Duran Duran - Topic» → «Duran Duran». */
export const cleanAuthor = (a) => String(a ?? "").replace(/\s+-\s+Topic$/i, "").trim();

/** Состояние плеера + сообщение IFrame API → новое состояние. now — Date.now() для расчёта времени между сообщениями. */
export function reduce(s, msg, now = 0) {
  if (!msg || typeof msg !== "object") return s;
  switch (msg.event) {
    case "onReady": return { ...s, ready: true };
    case "onStateChange": {
      const state = stateName(msg.info);
      return { ...s, state, at: now, error: state === "play" ? 0 : s.error };
    }
    case "onError": return { ...s, error: Number(msg.info) || 1 };
    case "initialDelivery":
    case "infoDelivery": {
      const i = msg.info;
      if (!i || typeof i !== "object") return s;
      const n = { ...s };
      if (msg.event === "initialDelivery") n.ready = true;
      if ("playerState" in i) n.state = stateName(i.playerState);
      if (Number.isFinite(i.currentTime)) { n.time = i.currentTime; n.at = now; }
      if (Number.isFinite(i.duration) && i.duration > 0) n.duration = i.duration;
      const v = i.videoData;
      if (v && typeof v === "object") {
        if (v.video_id && v.video_id !== s.videoId) { n.videoId = String(v.video_id); n.error = 0; n.duration = Number.isFinite(i.duration) && i.duration > 0 ? i.duration : 0; }
        if (v.title) n.title = String(v.title);
        if ("author" in v) n.author = cleanAuthor(v.author);
      }
      if (Number.isInteger(i.playlistIndex)) n.index = i.playlistIndex;
      if (Array.isArray(i.playlist)) n.count = i.playlist.length;
      if (Number.isFinite(i.volume)) n.volume = Math.max(0, Math.min(100, Math.round(i.volume)));
      if (typeof i.muted === "boolean") n.muted = i.muted;
      return n;
    }
  }
  return s;
}

/** Текущая позиция: во время игры — от последнего сообщения плюс прошедшее время (не дальше конца трека). */
export function posAt(s, now) {
  if (s.state !== "play" || !s.at) return s.time;
  const t = s.time + Math.max(0, now - s.at) / 1000;
  return s.duration ? Math.min(t, s.duration) : t;
}

/** Ошибка YouTube → текст для табло. 101/150 — владелец трека запретил встраивание. */
export function errorText(code) {
  if (!code) return "";
  if (code === 101 || code === 150) return "Этот трек не играет во встроенном плеере — открой в YouTube Music";
  if (code === 100) return "Трек удалён или скрыт — включи следующий";
  return "Трек не открылся — попробуй следующий";
}

/** Бегущая строка: ошибка, «исполнитель — название» или заглушка до первых данных. */
export function trackLine(s) {
  if (s.error) return errorText(s.error);
  if (!s.title) return "Утро · плейлист";
  return s.author ? `${s.author} — ${s.title}` : s.title;
}

/** «03/24» — номер трека в плейлисте; пока неизвестно — пусто. */
export function counter(s) {
  if (s.index < 0 || !s.count) return "";
  const w = Math.max(2, String(s.count).length);
  return `${String(s.index + 1).padStart(w, "0")}/${String(s.count).padStart(w, "0")}`;
}

/** Значок громкости: выкл / тихо / громко. */
export const volIcon = (s) => (s.muted || s.volume === 0 ? "vol0" : s.volume < 50 ? "vol1" : "vol2");

/** Держать плеер целиком на экране (и видео всегда видно): левый верхний угол в пределах окна с отступом m. */
export function clampPos(p, size, vp, m = 8) {
  const maxX = Math.max(m, vp.w - size.w - m), maxY = Math.max(m, vp.h - size.h - m);
  const x = Number.isFinite(p?.x) ? p.x : maxX, y = Number.isFinite(p?.y) ? p.y : m;
  return { x: Math.round(Math.min(Math.max(x, m), maxX)), y: Math.round(Math.min(Math.max(y, m), maxY)) };
}

/** @typedef {{ getItem(k: string): string | null, setItem(k: string, v: string): void } | undefined} Store */

/** Настройки плеера в этом браузере: вид (свёрнут), громкость, позиция для обычного экрана (main) и окна утра (mo).
 *  @param {Store} store */
export function loadPrefs(store = globalThis.localStorage) {
  const d = { mini: false, vol: null, pos: { main: null, mo: null } };
  try {
    const o = JSON.parse(store?.getItem(LS) || "null");
    if (!o || typeof o !== "object") return d;
    const pt = (p) => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null);
    return {
      mini: o.mini === true,
      vol: Number.isFinite(o.vol) ? Math.max(0, Math.min(100, Math.round(o.vol))) : null,
      pos: { main: pt(o.pos?.main), mo: pt(o.pos?.mo) },
    };
  } catch { return d; }
}

/** @param {any} p @param {Store} store */
export function savePrefs(p, store = globalThis.localStorage) {
  try { store?.setItem(LS, JSON.stringify(p)); return true; } catch { return false; } // приватный режим
}

// ── плеер на странице ──

// значки — набор Lucide (как в app.js), свои — только те, которых нет в общем наборе
const PI = {
  prev: '<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" x2="5" y1="19" y2="5"/>',
  next: '<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" x2="19" y1="5" y2="19"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
  stop: '<rect width="14" height="14" x="5" y="5" rx="2"/>',
  load: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  vol0: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>',
  vol1: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/>',
  vol2: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  min: '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" x2="21" y1="10" y2="3"/><line x1="3" x2="10" y1="21" y2="14"/>',
  max: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/>',
  link: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
};
const ic = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PI[n]}</svg>`;
const ST_ICON = { play: "play", pause: "pause", buffer: "load", ended: "stop", cued: "stop", idle: "stop" };
const EQ = 14; // столбиков «волн»

let H = null;   // { I, onChange } из app.js / morning.js
let P = null;   // живой плеер: { el, frame, s, prefs, timers, off[] }

const box = () => document.getElementById("music");

export function musicOn() { return !!box(); }

/** Нажатие «Утро»: нет плеера — открыть и включить; есть — остановить. */
export function toggleMusic(helpers) {
  H = helpers;
  if (musicOn()) stopMusic(); else startMusic();
}

/** Шаг «Музыка» окна утра: включить плейлист, если он ещё не играет (повторное нажатие не останавливает). Нужен жест пользователя. */
export function playMorningMusic(helpers) {
  H = helpers;
  if (!musicOn()) startMusic();
}

export function stopMusic() {
  if (P) {
    P.timers.forEach(clearInterval);
    P.off.forEach((f) => f());
    P = null;
  }
  box()?.remove();
  document.body.style.removeProperty("--wp-h");
  H?.onChange?.();
}

function send(func, args = []) {
  const w = P?.frame.contentWindow;
  if (w) w.postMessage(JSON.stringify({ event: "command", func, args, id: 1, channel: "widget" }), YT_ORIGIN);
}

function template(mini = false) {
  // столбики эквалайзера: своя скорость и задержка у каждого — живые «волны» без настоящего спектра
  const bars = Array.from({ length: EQ }, (_, k) => `<i style="--d:${(0.42 + ((k * 37) % 23) / 40).toFixed(2)}s;--dl:-${((k * 53) % 17) / 20}s"></i>`).join("");
  return `<header class="wp-bar" title="Перетащи за полосу, чтобы переставить. Двойной щелчок — свернуть или развернуть">
      <span class="wp-led" aria-hidden="true"></span><b class="wp-name">Утро</b>
      <span class="wp-grip" aria-hidden="true"></span>
      <a class="wp-k wp-yt" href="https://music.youtube.com/playlist?list=${encodeURIComponent(MORNING_PLAYLIST)}" target="_blank" rel="noopener"
        aria-label="Открыть в YouTube Music" title="Открыть в YouTube Music (если трек не играет здесь)">${ic("link")}</a>
      <button class="wp-k" type="button" data-wp="mini" aria-label="${mini ? "Развернуть" : "Свернуть"}" title="${mini ? "Развернуть" : "Свернуть, музыка играет"}">${ic(mini ? "max" : "min")}</button>
      <button class="wp-k" type="button" data-wp="close" aria-label="Выключить музыку" title="Выключить">${ic("x")}</button>
    </header>
    <div class="wp-body">
      <div class="wp-lcd">
        <div class="wp-row">
          <span class="wp-st" aria-hidden="true">${ic("load")}</span>
          <span class="wp-time">0:00</span>
          <span class="wp-eq" aria-hidden="true">${bars}</span>
        </div>
        <div class="wp-mq" aria-live="polite"><span class="wp-mq-t"></span></div>
        <div class="wp-meta"><span class="wp-stx">ЗАГРУЗКА</span><span class="wp-cnt"></span><span class="wp-dur"></span></div>
      </div>
      <div class="wp-screen"><iframe src="${playerUrl(MORNING_PLAYLIST, true, location.origin)}" title="Утро — плейлист"
        allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
      <input class="wp-seek" type="range" min="0" max="0" step="1" value="0" aria-label="Позиция в треке">
      <div class="wp-deck">
        <div class="wp-tr">
          <button class="wp-b" type="button" data-wp="prev" aria-label="Предыдущий трек" title="Назад">${ic("prev")}</button>
          <button class="wp-b wp-pp" type="button" data-wp="play" aria-label="Пауза" title="Пауза">${ic("pause")}</button>
          <button class="wp-b" type="button" data-wp="stop" aria-label="Стоп" title="Стоп">${ic("stop")}</button>
          <button class="wp-b" type="button" data-wp="next" aria-label="Следующий трек" title="Вперёд">${ic("next")}</button>
        </div>
        <div class="wp-vol">
          <button class="wp-k" type="button" data-wp="mute" aria-label="Выключить звук" title="Звук">${ic("vol2")}</button>
          <input class="wp-volr" type="range" min="0" max="100" step="1" value="100" aria-label="Громкость">
        </div>
      </div>
    </div>`;
}

function startMusic() {
  const prefs = loadPrefs();
  const el = document.createElement("section");
  el.id = "music";
  el.className = "wp" + (prefs.mini ? " mini" : "");
  el.dataset.st = "buffer";
  el.setAttribute("aria-label", "Утро — музыкальный плеер");
  // referrerpolicy на самом iframe: у страницы no-referrer, а YouTube без Referer не играет (ошибка 153)
  el.innerHTML = template(prefs.mini);
  el.style.visibility = "hidden"; // до расстановки по месту
  document.body.appendChild(el);
  const $ = (q) => el.querySelector(q);
  P = { el, frame: $("iframe"), s: { ...EMPTY, volume: prefs.vol ?? 100 }, prefs, timers: [], off: [], seeking: false, last: {} };
  const on = (t, ev, f, o) => { t.addEventListener(ev, f, o); P.off.push(() => t.removeEventListener(ev, f, o)); };

  // ── связь с iframe (IFrame API: «listening» каждые 250 мс, пока плеер не ответит) ──
  let heard = false, tries = 0;
  const hello = setInterval(() => {
    if (heard || ++tries > 240) return clearInterval(hello);
    P?.frame.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YT_ORIGIN);
  }, 250);
  P.timers.push(hello);
  on(window, "message", (e) => {
    if (!P || e.source !== P.frame.contentWindow || e.origin !== YT_ORIGIN) return;
    const msg = parseMsg(e.data);
    if (!msg) return;
    if (!heard) {
      heard = true;
      send("addEventListener", ["onStateChange"]);
      send("addEventListener", ["onError"]);
      if (prefs.vol != null) send("setVolume", [prefs.vol]);
    }
    P.s = reduce(P.s, msg, Date.now());
    if (msg.event === "initialDelivery" && prefs.vol != null) P.s.volume = prefs.vol; // своё значение уже отправлено
    paint();
  });
  P.timers.push(setInterval(() => { if (P && isPlaying(P.s)) paintTime(); }, 500));

  // ── кнопки ──
  on(el, "click", (e) => {
    const b = e.target.closest("[data-wp]");
    if (!b || !P) return;
    const s = P.s;
    switch (b.dataset.wp) {
      case "prev": send("previousVideo"); break;
      case "next": send("nextVideo"); break;
      case "stop": send("stopVideo"); P.s = { ...s, state: "cued", time: 0, at: 0 }; break;
      case "play": {
        const f = toggleCmd(s);
        send(f);
        P.s = { ...s, state: f === "pauseVideo" ? "pause" : "buffer", time: posAt(s, Date.now()), at: Date.now() };
        break;
      }
      case "mute": {
        const m = !(s.muted || s.volume === 0);
        if (m) send("mute"); else { send("unMute"); if (!s.volume) { send("setVolume", [50]); P.s = { ...P.s, volume: 50 }; } }
        P.s = { ...P.s, muted: m };
        break;
      }
      case "mini": setMini(!P.prefs.mini); return;
      case "close": stopMusic(); return;
    }
    paint();
  });
  const volr = $(".wp-volr"), seek = $(".wp-seek");
  on(volr, "input", () => {
    const v = +volr.value;
    send("setVolume", [v]);
    if (P.s.muted && v > 0) send("unMute");
    P.s = { ...P.s, volume: v, muted: P.s.muted && v === 0 };
    paint();
  });
  on(volr, "change", () => { P.prefs.vol = +volr.value; savePrefs(P.prefs); });
  on(seek, "input", () => { P.seeking = true; $(".wp-time").textContent = fmtTime(+seek.value); fillRange(seek); });
  on(seek, "change", () => {
    const t = +seek.value;
    send("seekTo", [t, true]);
    P.seeking = false;
    P.s = { ...P.s, time: t, at: Date.now() };
    paint();
  });

  // ── перетаскивание за полосу заголовка ──
  const bar = $(".wp-bar");
  on(bar, "pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button,a")) return;
    const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    bar.setPointerCapture(e.pointerId);
    el.classList.add("drag");
    const move = (ev) => setPos({ x: ev.clientX - dx, y: ev.clientY - dy });
    const up = () => {
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", up);
      bar.removeEventListener("pointercancel", up);
      el.classList.remove("drag");
      if (!P) return;
      P.prefs.pos[ctx()] = { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0 };
      savePrefs(P.prefs);
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up);
    bar.addEventListener("pointercancel", up);
    e.preventDefault();
  });
  on(bar, "dblclick", (e) => { if (!e.target.closest("button,a")) setMini(!P.prefs.mini); });

  // ── место на экране: своё для обычного вида и для окна утра; держим целиком в окне ──
  on(window, "resize", () => place(true));
  const mo = new MutationObserver(() => { if (P && P.ctx !== ctx()) place(); });
  mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  P.off.push(() => mo.disconnect());
  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(() => place(true));
    ro.observe(el);
    P.off.push(() => ro.disconnect());
  }
  place();
  el.style.visibility = "";
  paint();
  H?.onChange?.();
}

const ctx = () => (document.body.classList.contains("mo-open") ? "mo" : "main");

function setMini(v) {
  if (!P) return;
  P.prefs.mini = v;
  savePrefs(P.prefs);
  P.el.classList.toggle("mini", v);
  const b = P.el.querySelector('[data-wp="mini"]');
  b.innerHTML = ic(v ? "max" : "min");
  b.setAttribute("aria-label", v ? "Развернуть" : "Свернуть");
  b.title = v ? "Развернуть" : "Свернуть, музыка играет";
  P.last.line = undefined; // ширина строки другая — пересчитать бегущую строку
  place(true);
  paint();
}

function setPos(p) {
  if (!P) return;
  const r = P.el.getBoundingClientRect();
  const c = clampPos(p, { w: r.width, h: r.height }, { w: innerWidth, h: innerHeight });
  P.el.style.left = `${c.x}px`;
  P.el.style.top = `${c.y}px`;
}

/** Поставить плеер: сохранённое место этого вида или по умолчанию (обычный — под шапкой справа, окно утра — внизу справа). */
function place(keep = false) {
  if (!P) return;
  const el = P.el, c = ctx(), r = el.getBoundingClientRect();
  document.body.style.setProperty("--wp-h", `${Math.round(r.height)}px`);
  if (keep && P.ctx === c) return setPos({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) });
  P.ctx = c;
  const saved = P.prefs.pos[c];
  if (saved) return setPos(saved);
  const edge = innerWidth >= 900 ? 16 : 8;
  if (c === "mo") return setPos({ x: innerWidth - r.width - edge, y: innerHeight - r.height - edge });
  const tb = document.getElementById("topbar")?.getBoundingClientRect();
  setPos({ x: innerWidth - r.width - edge, y: (tb?.bottom || 56) + 8 });
}

function fillRange(inp) {
  const max = +inp.max || 0;
  inp.style.setProperty("--p", `${max ? (100 * +inp.value) / max : 0}%`);
}

function paintTime() {
  if (!P || P.seeking) return;
  const t = posAt(P.s, Date.now()), seek = P.el.querySelector(".wp-seek");
  P.el.querySelector(".wp-time").textContent = fmtTime(t);
  seek.value = String(Math.floor(t));
  fillRange(seek);
}

/** Обновить корпус по состоянию — только то, что изменилось (иначе бегущая строка дёргается). */
function paint() {
  if (!P) return;
  const { el, s, last } = P, $ = (q) => el.querySelector(q);
  const set = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(v); } };
  set("st", s.state, (v) => { el.dataset.st = v; $(".wp-st").innerHTML = ic(ST_ICON[v]); });
  set("stx", STATE_LABEL[s.state], (v) => { $(".wp-stx").textContent = v; });
  set("err", !!s.error, (v) => el.classList.toggle("err", v));
  set("line", trackLine(s), (v) => marquee(v));
  set("cnt", counter(s), (v) => { $(".wp-cnt").textContent = v; });
  set("dur", Math.floor(s.duration), (v) => {
    $(".wp-dur").textContent = v ? fmtTime(v) : "";
    $(".wp-seek").max = String(v || 0);
  });
  const playing = s.state === "play" || s.state === "buffer";
  set("pp", playing, (v) => {
    const b = $(".wp-pp");
    b.innerHTML = ic(v ? "pause" : "play");
    b.setAttribute("aria-label", v ? "Пауза" : "Играть");
    b.title = v ? "Пауза" : "Играть";
  });
  set("vi", volIcon(s), (v) => {
    $('[data-wp="mute"]').innerHTML = ic(v);
    $('[data-wp="mute"]').setAttribute("aria-label", v === "vol0" ? "Включить звук" : "Выключить звук");
  });
  set("vol", s.muted ? 0 : s.volume, (v) => { const r = $(".wp-volr"); r.value = String(v); fillRange(r); });
  paintTime();
}

/** Бегущая строка: длинный текст едет по кругу (две копии), короткий стоит. Скорость — от длины. */
function marquee(text) {
  const box = P.el.querySelector(".wp-mq"), t = box.querySelector(".wp-mq-t");
  box.classList.remove("run");
  t.textContent = text;
  t.title = text;
  if (box.scrollWidth <= box.clientWidth + 1) return;
  const one = document.createElement("span"), two = document.createElement("span");
  one.textContent = text; two.textContent = text; two.setAttribute("aria-hidden", "true");
  t.replaceChildren(one, two);
  box.style.setProperty("--mq-d", `${Math.max(8, Math.round(text.length * 0.32))}s`);
  box.classList.add("run");
}
