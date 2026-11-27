// «О задаче» — описание задачи на экране фокуса (app/kanban.js) и в режиме разработки (app/home.js).
// Жалоба Владимира 31.10 (задача 469): «нету описания задачи, нихуя не понятно» — заголовок есть, итог лежал в done_note и в файлах
// на Маке. Теперь первым блоком под заголовком — описание целиком: абзацы, ссылки кликабельны (без «[ссылка]»), служебные строки
// «task:<uuid>» скрыты. Разделы «Что это: / Что сделал Claude: / Что нужно от тебя: / Документы:» (правило docs/design-rules.md,
// раздел 10) — подписанными подблоками. «Что сделал Claude» — ещё и заметки done_note / ответ (без строк владельца).
// Пути «(закрытая папка)/…» на сайте бесполезны: если документ есть в RAG приватного проекта (rag_chunks source 'doc', source_id =
// путь без «(закрытая папка)/»), — кнопка «Открыть», текст показывается в CEOroom (owner-app-data action "doc", owner-app-data/docs.ts).
// Прежний длинный заголовок, перенесённый в описание строкой «Полностью: …», — первым абзацем (без префикса «[Люди]»).
// Логика без DOM (aboutOf, docRefs, stepsOf, hasDescription, richHtml, aboutHtml) — tests/task_about_test.ts.
// Окно документа (openDoc) — единственная часть с DOM.

import { plainTitle } from "./task-title.js";

export const ABOUT_ICONS = {
  filetext: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  helpc: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
};

const SERVICE_LINE = /^\s*task:[0-9a-f][0-9a-f-]{7,}\s*$/i;
const SERVICE_TOKEN = /\s*\btask:[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi;
/** Описание без служебных строк «task:<uuid>» и лишних пустых строк. */
export function cleanDetail(s) {
  return String(s ?? "").replace(/\r/g, "").split("\n").filter((l) => !SERVICE_LINE.test(l))
    .map((l) => l.replace(SERVICE_TOKEN, "").replace(/\s+$/, "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// Разделы описания: «Что это:», «Что сделал Claude (31.10):», «Что нужно от тебя:», «Документы:» — с начала строки,
// можно жирным «**…**» или после «- ».
const SEC_RE = /^\s*(?:[-*•]\s*)?(?:\*\*)?(что это|что сделал claude|что нужно от тебя|документы)(?:\s*\(([^)]{1,40})\))?\s*(?:\*\*)?\s*:\s*(?:\*\*)?\s*/i;
const SEC_ID = { "что это": "what", "что сделал claude": "did", "что нужно от тебя": "need", "документы": "docs" };
export const SECTIONS = Object.freeze([
  { id: "what", title: "Что это", icon: "helpc" },
  { id: "did", title: "Что сделал Claude", icon: "checkc" },
  { id: "need", title: "Что нужно от тебя", icon: "user" },
]);

// ── документы ──
const PF = "(закрытая папка)/";
const DOC_RE = /~\/pf-private\/([^\s,;«»"'()<>]+?\.(?:md|txt))(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_./~-])([\p{L}\p{N}_][\p{L}\p{N}_.-]*\.(?:md|txt))(?![\p{L}\p{N}_])/gu;
/**
 * Документы в тексте: «(закрытая папка)/папка/файл.md» и следом в той же строке «и план.md» (та же папка).
 * → [{ path: "папка/файл.md", name: "файл.md", at, len }] в порядке текста (at/len — место в строке-тексте целиком).
 */
export function docMatches(text) {
  const out = [];
  let lastDir = null, lineStart = 0;
  const s = String(text ?? "");
  for (const line of s.split("\n")) {
    lastDir = null;
    for (const m of line.matchAll(DOC_RE)) {
      let path = null;
      if (m[1]) { path = m[1]; lastDir = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : ""; }
      else if (lastDir !== null) path = lastDir + m[2];
      if (!path || path.includes("..")) continue;
      out.push({ path, name: path.slice(path.lastIndexOf("/") + 1), at: lineStart + m.index, len: m[0].length });
    }
    lineStart += line.length + 1;
  }
  return out;
}
/** Уникальные пути документов из нескольких текстов (порядок первого упоминания). */
export function docRefs(...texts) {
  const seen = new Set(), out = [];
  for (const t of texts) for (const d of docMatches(t)) if (!seen.has(d.path)) { seen.add(d.path); out.push(d.path); }
  return out;
}
export const docName = (path) => String(path || "").slice(String(path || "").lastIndexOf("/") + 1);

// ── заметки Claude (done_note / ответ) ──
const OWNER_WHO = /^(владимир|ты|вова|вован)$/i;
/** Строки done_note и ответ, кроме строк самого владельца («— 31.10 14:05 Владимир: …» из CEOroom). */
export function claudeNotes(t) {
  return (t?.comments || []).filter((c) => c && String(c.text || "").trim() && !(c.who && OWNER_WHO.test(String(c.who).trim())))
    .map((c) => ({ at: c.at || null, who: c.who && c.who !== "Ответ" ? c.who : null, text: cleanDetail(c.text) })).filter((c) => c.text);
}

// Витрина owner-feed (рабочий репо, маскирование clean → dropHealth) склеивает строки описания в одну через пробел.
// Разделы восстанавливаем: перед «Что это: / Что сделал Claude (…): / Что нужно от тебя: / Документы: / Полностью:» после
// конца предложения — новый абзац.
const SEC_INLINE = /([.!?…»)\]]|\n)[ \t]+(?=(?:что это|что сделал claude|что нужно от тебя|документы|полностью)(?:\s*\([^)]{1,40}\))?\s*:)/giu;
export const splitSections = (s) => String(s ?? "").replace(SEC_INLINE, "$1\n\n");

/**
 * Описание задачи → { intro, what, did, did_at, need, docs: [path], notes: [{at, who, text}], full_title, empty }.
 * intro — текст до первого раздела (или всё описание, если разделов нет). Разделы — как написаны, без заголовка-метки.
 * full_title — длинный заголовок целиком (на экране он обрезан до 2 строк). empty — нечего показать.
 */
export function aboutOf(t) {
  const text = splitSections(cleanDetail(t?.detail));
  const parts = { intro: [], what: [], did: [], need: [], docs: [] };
  let cur = "intro", didAt = null, fullLine = "";
  for (const line of text.split("\n")) {
    const fl = /^\s*полностью\s*:\s*(.+)$/i.exec(line); // прежний длинный заголовок, перенесённый в описание
    if (fl && !fullLine && cur === "intro") { fullLine = fl[1].trim(); continue; }
    const m = SEC_RE.exec(line);
    if (m) {
      cur = SEC_ID[m[1].toLowerCase()];
      if (cur === "did" && m[2]) didAt = m[2].trim();
      const rest = line.slice(m[0].length);
      if (rest.trim()) parts[cur].push(rest);
      continue;
    }
    parts[cur].push(line);
  }
  const j = (a) => a.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const cap = (x) => x.charAt(0).toLocaleUpperCase("ru") + x.slice(1); // «понять, что…» → «Понять, что…» под подписью раздела
  const notes = claudeNotes(t);
  const docs = docRefs(text, ...notes.map((n) => n.text));
  const unprefix = (x) => plainTitle(x); // одна функция заголовка (app/task-title.js): «[Люди] …», эмодзи, метки маскировки
  const title = unprefix(t?.title), full = unprefix(fullLine);
  const out = {
    intro: j(parts.intro), what: cap(j(parts.what)), did: cap(j(parts.did)), did_at: didAt, need: cap(j(parts.need)),
    docs, docs_text: j(parts.docs), notes, full_title: full && full !== title ? full : title.length > 60 ? title : "",
  };
  return { ...out, empty: !out.intro && !out.what && !out.did && !out.need && !docs.length && !notes.length };
}
/** Есть ли у задачи описание (правило «задача владельцу без описания не создаётся»): хоть 15 знаков осмысленного текста. */
export function hasDescription(t) {
  return cleanDetail(t?.detail).replace(/[\s\p{P}]+/gu, "").length >= 15;
}

/**
 * «Что сделать» — только настоящие шаги: строки списка «-», «•», «*», «–», «1.», «1)» в описании (до 6),
 * кроме строк-разделов («- Что это: …»). Нет списка — пусто, блок «Что сделать» не показывается.
 */
export function stepsOf(t) {
  return cleanDetail(t?.detail).split("\n").filter((l) => /^\s*(?:[-*•–]|\d{1,2}[.)])\s+\S/.test(l) && !SEC_RE.test(l))
    .map((l) => l.replace(/^\s*(?:[-*•–]|\d{1,2}[.)])\s*/, "").trim()).filter(Boolean).slice(0, 6);
}
/** Контекст для разговора со Светланой: шаги, а без них — описание по абзацам (до 8). */
export function voiceLines(t) {
  const s = stepsOf(t);
  if (s.length) return s;
  const a = aboutOf(t);
  return [a.intro, a.what && "Что это: " + a.what, a.did && "Что сделал Claude: " + a.did, a.need && "Что нужно от тебя: " + a.need,
    ...a.notes.map((n) => n.text)].filter(Boolean).flatMap((x) => x.split(/\n{2,}/)).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 8);
}

// ── текст → HTML ──
const URL_RE = /https?:\/\/[^\s<>"'`«»]+/g;
/**
 * Текст абзацами: ссылки кликабельны (адрес целиком, без «https://»), путь «(закрытая папка)/…» — только имя файла
 * (открыть документ — строкой в подблоке «Документы»).
 * @param {unknown} text @param {(s: unknown) => string} esc
 */
export function richHtml(text, esc) {
  const s = String(text ?? "");
  const marks = [];
  for (const m of s.matchAll(URL_RE)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, "");
    marks.push({ at: m.index, len: url.length, html: `<a class="ab-a" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a>` });
  }
  for (const d of docMatches(s)) {
    if (marks.some((x) => d.at < x.at + x.len && x.at < d.at + d.len)) continue; // путь внутри ссылки
    marks.push({ at: d.at, len: d.len, html: `<span class="ab-file">${esc(d.name)}</span>` }); // открыть — строкой в «Документы»
  }
  marks.sort((a, b) => a.at - b.at);
  let html = "", pos = 0;
  for (const m of marks) { if (m.at < pos) continue; html += esc(s.slice(pos, m.at)) + m.html; pos = m.at + m.len; }
  html += esc(s.slice(pos));
  return html.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p class="ab-p" data-dr="body">${p.replace(/\n/g, "<br>")}</p>`).join("");
}

/**
 * Блок «О задаче». o: { I, esc, docs: { [path]: { title } | false } | null (ещё не знаем) | "off" (сервер без документов),
 *   didExtra?: HTML (режим разработки: сообщения Claude из истории), didEmpty?: строка, когда Claude ещё ничего не писал }.
 */
export function aboutHtml(t, o) {
  const { I, esc } = o, a = aboutOf(t);
  const docs = o.docs && typeof o.docs === "object" ? o.docs : {};
  const rt = (x) => richHtml(x, esc);
  const sub = (id, title, icon, inner, aside = "") => `<div class="ab-s ab-${id}"><div class="ab-h">${I(icon)}<span data-dr="label">${esc(title)}</span>${aside}</div>${inner}</div>`;
  const out = [];
  if (a.full_title) out.push(`<p class="ab-p ab-ft" data-dr="body">${esc(a.full_title)}</p>`);
  if (a.intro) out.push(rt(a.intro));
  if (a.what) out.push(sub("what", "Что это", "helpc", rt(a.what)));
  const notes = a.notes.length ? `<ul class="ab-notes">${a.notes.map((n) => `<li>${n.at ? `<span class="ab-w">${esc(n.at)}</span>` : ""}<div>${rt(n.text)}</div></li>`).join("")}</ul>` : "";
  const did = (a.did ? rt(a.did) : "") + (o.didExtra || "") + notes;
  if (did || o.didEmpty) out.push(sub("did", "Что сделал Claude", "checkc", did || `<p class="ab-p t2" data-dr="body">${esc(o.didEmpty)}</p>`, a.did_at ? `<span class="ab-at">${esc(a.did_at)}</span>` : ""));
  if (a.need) out.push(sub("need", "Что нужно от тебя", "user", rt(a.need)));
  if (a.docs.length) {
    const rows = a.docs.map((p) => {
      const d = docs[p];
      return d ? `<button type="button" class="ab-row" data-kfdoc="${esc(p)}">${I("filetext")}<span class="ab-rt" data-dr="text">${esc(d.title || docName(p))}</span><span class="ab-go" data-dr="btn">Открыть</span></button>`
        : `<div class="ab-row off">${I("filetext")}<span class="ab-rt" data-dr="text">${esc(docName(p))}</span><span class="ab-go t2" data-dr="label">${o.docs === null ? "проверяю" : "только на Маке"}</span></div>`;
    }).join("");
    out.push(sub("docs", "Документы", "filetext", rows));
  }
  const body = out.length ? out.join("") : `<p class="ab-p t2" data-dr="body">Описания нет. Попроси Claude дописать — поле ниже.</p>`;
  return `<section class="card about" data-box><div class="ch">${I("note")}<span data-dr="section">О задаче</span></div>${body}</section>`;
}

// ── документы: сеть + окно ──
const DOC_CACHE = new Map(); // path → { title } | false
/** Какие документы есть в базе. → { [path]: { title } | false } | "off" (сервер ещё без action "doc"). */
export async function docsMeta(api, paths) {
  const need = (paths || []).filter((p) => !DOC_CACHE.has(p));
  if (need.length) {
    try {
      const j = await api("owner-app-data", { action: "doc", paths: need.slice(0, 20) });
      for (const p of need) DOC_CACHE.set(p, j?.docs?.[p] ? { title: String(j.docs[p].title || "") } : false);
    } catch { return "off"; }
  }
  return Object.fromEntries((paths || []).map((p) => [p, DOC_CACHE.get(p) ?? false]));
}

/** Markdown документа → простой HTML (первый заголовок, равный title, не повторяем): заголовки «#», списки «-», абзацы; ссылок в базе нет (они замаскированы при загрузке). */
export function docHtml(text, esc, title = "") {
  const out = [];
  let first = true;
  let list = null;
  const flush = () => { if (list) { out.push(`<ul class="dv-ul">${list.join("")}</ul>`); list = null; } };
  const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  for (const raw of String(text ?? "").split("\n")) {
    const l = raw.trimEnd();
    if (!l.trim()) { flush(); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(l);
    if (h && first && title && h[2].trim() === title.trim()) { first = false; continue; } // заголовок уже в шапке окна
    first = false;
    if (h) { flush(); out.push(`<h3 class="dv-h${h[1].length <= 2 ? " big" : ""}" data-dr="text">${inline(h[2])}</h3>`); continue; }
    const li = /^\s*(?:[-*•]|\d{1,2}[.)])\s+(.*)$/.exec(l);
    if (li) { (list ||= []).push(`<li data-dr="body">${inline(li[1])}</li>`); continue; }
    if (/^\s*\|?\s*:?-{3,}/.test(l)) continue; // строка-разделитель таблицы
    flush();
    out.push(`<p class="dv-p" data-dr="body">${inline(l.replace(/^\s*\|\s*|\s*\|\s*$/g, "").replace(/\s*\|\s*/g, " · "))}</p>`);
  }
  flush();
  return out.join("");
}

/** Окно документа поверх фокуса. h: { api, I, esc, toast, errText }. Esc / «Закрыть» — закрыть. */
export async function openDoc(h, path) {
  const { I, esc } = h;
  let el = document.getElementById("kdoc");
  if (!el) { el = document.createElement("div"); el.id = "kdoc"; document.body.appendChild(el); }
  const back = document.activeElement;
  el.className = "v3 kdoc"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Документ");
  const close = () => { el.remove(); document.removeEventListener("keydown", onKey, true); back?.focus?.(); };
  const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener("keydown", onKey, true);
  const frame = (title, inner) => `<div class="kd-in" data-box><div class="kd-top"><span class="kd-ic">${I("filetext")}</span><h2 class="kd-t" data-dr="focus-title">${esc(title)}</h2>
    <button type="button" class="btn3 ter" data-kd="close">${I("x")}<span>Закрыть</span></button></div><div class="kd-b">${inner}</div></div>`;
  el.innerHTML = frame(docName(path), `<p class="dv-p t2" data-dr="body"><span class="spin"></span> Загружаю документ</p>`);
  el.onclick = (e) => { if (e.target === el || e.target.closest?.("[data-kd=close]")) close(); };
  el.querySelector("[data-kd=close]")?.focus();
  try {
    const j = await h.api("owner-app-data", { action: "doc", path });
    if (!el.isConnected) return;
    el.innerHTML = frame(j.doc?.title || docName(path), docHtml(j.doc?.text || "", esc, j.doc?.title || "") || `<p class="dv-p t2" data-dr="body">Документ пустой.</p>`);
    el.querySelector("[data-kd=close]")?.focus();
  } catch (e) {
    if (!el.isConnected) return;
    const m = String(e?.message || "");
    el.innerHTML = frame(docName(path), `<p class="dv-p" data-dr="body">${/not_found/.test(m) ? "Этого документа нет в базе — он только на Маке." : /invalid_request/.test(m) ? "Показ документов ещё не выложен." : h.errText ? h.errText(e) : esc(m)}</p>`);
  }
}
