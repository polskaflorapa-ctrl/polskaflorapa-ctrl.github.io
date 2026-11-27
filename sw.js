// CEOroom: оболочка приложения офлайн (свои файлы). Данные, вход и функции Supabase — только из сети, не кешируются.
const CACHE = "ceoroom-v53";
const SHELL = ["./", "index.html", "styles.css", "security.css", "app.js", "session.js", "work-tasks.js", "waiting.js", "kanban.js", "kanban.css", "home.js", "home.css", "roles.js", "agents.js", "agents-cabinet.js", "agents.css", "voice.js", "voice-logic.js", "music.js", "player.css", "albina.js", "recovery.js", "security.js", "morning.js", "morning-logic.js", "morning-guide.js", "config.js", "vendor/supabase.js", "manifest.webmanifest", "manifest-test.webmanifest", "favicon.ico", "icons/icon.svg", "icons/icon-16.png", "icons/icon-32.png", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/icon-test.svg", "icons/icon-test.ico", "icons/icon-test-16.png", "icons/icon-test-32.png", "icons/apple-touch-icon-test.png", "icons/icon-test-192.png", "icons/icon-test-512.png", "mail.js", "youtube.js", "dictate.js", "dictate-logic.js", "dictate.css", "fokusnik.js", "fokusnik-view.js", "fokusnik.css", "task-about.js", "task-title.js", "nakopitel.js", "nakopitel.css", "route.js", "task-card.js", "task-card.css", "home3.js", "home3.css", "records.js", "records.css"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  // личный коннектор Claude (functions/_middleware.ts): вход и OAuth — только сеть, мимо кеша
  if (/^\/(mcp|authorize|token|register|jwks)(\/|$)|^\/\.well-known\//.test(u.pathname)) return;
  // сначала сеть (свежая версия после выкладки), без сети — копия
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request).then((m) => m || caches.match("index.html"))));
});
