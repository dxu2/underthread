// t-notes: 笔记 / Notes. A page to jot things down any time, like Apple Notes: ＋ opens a new page and you type straight into it; the
// first line is the title, headings / lists / checklists are styled as you type (noteedit.js), typing saves on its own (debounced, no
// save button, a quiet 「已保存」). ⋯ → 评论 shows the note rendered (md.js) with the md-comment layer of web/js/mdcomments.js on it,
// so a passage can be commented like an .md attachment in the viewer; 完成 goes back to editing.
// Files: one note = local/notes/<id>.md, first line `# Title` (core/notes.py, api/routes/notes.py); never in state.json, so saving does
// not wake every page's long poll. Desk: list column + editor column. Phone (更多 → 笔记): the list, a note opens over it, ‹ goes back.
// renderNotes() returns null: the frame is built once per visit and patched, the editor is never rebuilt while you type. Classes: nt-.
import { $, LS, fadeEdges } from "../../core/util.js";
import { ago } from "../../core/i18n.js";
import { UI } from "../../core/store.js";
import { toast } from "../../core/ui.js";
import { MOBQ, pageHead } from "./common.js";
import { hooks } from "../../app.js";
import { noteEditor } from "./noteedit.js";

const SAVE_MS = 700, LIST_MS = 30000;
const NT = { list: null, q: "", lq: "", cur: null, mode: "edit", state: "", busy: false, late: new Set(), op: 0, sel: null, keep: null, listY: 0, timer: 0, qT: 0, lt: 0, sig: "", gen: 0, ed: null };
const en = () => UI.lang === "en";
const L = (zh, e) => en() ? e : zh;
const H = { "Content-Type": "application/json", "X-Underthread": "1" };
const relOf = id => `local/notes/${id}.md`;
const textOf = c => `# ${c.title.trim()}\n\n${c.body}`;

function post(body) {
  return fetch("/api/notes", { method: "POST", headers: H, body: JSON.stringify(body) }).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); return j; });
}
function loadList() {
  const q = NT.q, g = ++NT.gen; NT.lt = Date.now();
  return fetch("/api/notes?q=" + encodeURIComponent(q), { cache: "no-store" }).then(r => r.json()).then(j => {
    if (g !== NT.gen) return;
    NT.list = j.notes || []; NT.lq = q;
    patchList(); patchEditor(); syncFromDisk(); saveLate();
  }).catch(() => { });
}

// ---------- frame ----------
const IC = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg viewBox="0 0 12 20" width="11" height="18" aria-hidden="true"><path d="M10 2 2 10l8 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2a1.5 1.5 0 0 0 1.5 1.3h6.2a1.5 1.5 0 0 0 1.5-1.3L17.5 7"/><path d="M10.2 10.8v6M13.8 10.8v6"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.6 15.6 4.4 4.4"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="7.5" r="3"/><path d="M12.5 7.5H20"/><circle cx="7" cy="16.5" r="3"/><path d="m5.6 16.6 1 1 2-2.2M12.5 16.5H20"/></svg>',
  more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12h.01M12 12h.01M16 12h.01" stroke-width="2.6"/></svg>',
  cmt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5Z"/></svg>',
};
function frameHTML() {
  return `<div class="nt-pg">
  <aside class="nt-lc">
    <div class="nt-lbar"><label class="nt-qw">${IC.search}<input class="nt-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="${L("搜索标题和正文", "Search titles and text")}" aria-label="${L("搜索笔记", "Search notes")}"></label>
      <button type="button" class="nt-new" data-nt-new aria-label="${L("新建一页", "New note")}" title="${L("新建一页", "New note")}">${IC.plus}</button></div>
    <div class="nt-rows" role="list"></div>
  </aside>
  <section class="nt-ec">
    <div class="nt-none"><p>${L("想到什么，随手写一页。", "Jot something down.")}</p><button type="button" class="nt-none-b" data-nt-new>${IC.plus}<span>${L("新建一页", "New note")}</span></button></div>
    <div class="nt-ed">
      <div class="nt-top">
        <button type="button" class="nt-back" data-nt-back aria-label="${L("返回笔记列表", "Back to notes")}">${IC.back}</button>
        <span class="nt-cmh">${IC.cmt}${L("评论", "Comments")}</span>
        <span class="nt-st" aria-live="polite"></span>
        <button type="button" class="nt-tb" data-nt-ck aria-label="${L("清单", "Checklist")}" title="${L("清单（这一行变成勾选项）", "Checklist (this line becomes a to-do)")}">${IC.check}</button>
        <button type="button" class="nt-tb" data-nt-more aria-haspopup="menu" aria-expanded="false" aria-label="${L("更多", "More")}" title="${L("更多", "More")}">${IC.more}</button>
        <button type="button" class="nt-done" data-nt-done>${L("完成", "Done")}</button>
        <div class="nt-menu" role="menu" hidden>
          <button type="button" role="menuitem" data-nt-cmt>${IC.cmt}<span>${L("评论", "Comments")}</span></button>
          <button type="button" role="menuitem" class="nt-mdel" data-nt-del>${IC.bin}<span>${L("删除", "Delete")}</span></button>
        </div>
      </div>
      <div class="nt-w"><div class="nt-edit" aria-label="${L("笔记", "Note")}"></div></div>
      <div class="nt-doc" tabindex="0"><div class="nt-docin md"></div></div>
    </div>
  </section>
</div>`;
}

function rowHTML(r) {
  const on = NT.cur && NT.cur.id === r.id;
  return `<button type="button" class="nt-r${on ? " on" : ""}" role="listitem" data-nt="${esc(r.id)}"><span class="nt-rt"><b>${r.title ? marked(r.title) : L("无标题", "Untitled")}</b><time datetime="${esc(r.t)}">${esc(ago(r.t))}</time></span><span class="nt-r2"><span class="nt-rf">${marked(r.hit || r.first) || L("（空白）", "(empty)")}</span>${NT.lq && r.n ? `<span class="nt-n">${L(`${r.n} 处`, r.n === 1 ? "1 match" : `${r.n} matches`)}</span>` : ""}</span></button>`;
}
/* r-improve-1210 P1: the words you search for, marked (NT.lq = the search this list answers) */
function marked(txt) {
  const ws = NT.lq.split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!ws.length) return esc(txt);
  return String(txt).split(new RegExp(`(${ws.join("|")})`, "gi")).map((x, i) => i % 2 ? `<mark class="nt-hit">${esc(x)}</mark>` : esc(x)).join("");
}
function patchList() {
  const pg = $("#pagebody > .nt-pg"); if (!pg) return;
  const box = $(".nt-rows", pg), L0 = NT.list;
  const sig = JSON.stringify([L0, NT.lq, NT.cur && NT.cur.id, UI.lang, Math.floor(Date.now() / 60000)]);
  if (sig === NT.sig) return; NT.sig = sig;
  if (!L0) { box.innerHTML = `<p class="nt-empty">${L("载入中…", "Loading…")}</p>`; return; }
  box.innerHTML = L0.length ? L0.map(rowHTML).join("") : `<p class="nt-empty">${NT.q ? L("没有找到。", "Nothing found.") : L("还没有笔记。点 ＋ 开第一页。", "No notes yet. Press + to start one.")}</p>`;
}
function patchEditor() {
  const pg = $("#pagebody > .nt-pg"); if (!pg) return;
  const c = NT.cur;
  pg.classList.toggle("has-cur", !!c);
  pg.classList.toggle("no-notes", !c && !!NT.list && !NT.list.length && !NT.q);
  pg.classList.toggle("open", !!c && MOBQ.matches);
  pg.dataset.mode = NT.mode;
  const cm = $("[data-nt-cmt]", pg), dl = $("[data-nt-del]", pg);
  cm.disabled = !c || !c.id; dl.disabled = !c;   // a note that is not saved yet has nothing to comment on
  setState(NT.state); fade();
}
/* the text fades at the edges it scrolls under (desk; css .nt-w / .nt-doc) */
function fade() { const b = boxes(), x = NT.mode === "cmt" ? b.d : b.w; if (x) fadeEdges(x, 24, true); }
function setState(s) {
  NT.state = s;
  const el = $("#pagebody > .nt-pg .nt-st"); if (!el) return;
  const txt = s === "saving" ? L("保存中…", "Saving…") : s === "saved" ? L("已保存", "Saved") : s === "error" ? L("没存上 · 点这里重试", "Not saved · tap to retry") : "";
  if (el.textContent !== txt) el.textContent = txt;
  el.className = "nt-st" + (s ? " is-" + s : "");
}

// ---------- open / new / save / delete ----------
function fill() {
  const pg = $("#pagebody > .nt-pg"); if (!pg) return;
  const c = NT.cur;
  if (NT.ed) NT.ed.set(c ? c.title : "", c ? c.body : "");
  if (NT.mode === "cmt" && !(c && c.id)) NT.mode = "edit";
  patchEditor(); if (NT.mode === "cmt") showView(); else unmountView();
}
/* NT.op: the last thing you asked for wins. A note that arrives after you pressed ＋ (or another row) is not put over it. */
async function open(id, how) {   // how: "tap" = you picked it (the caret goes to its title), "auto" = the page did, "sync" = newer text from the disk
  const sync = how === "sync";
  const my = ++NT.op;
  await flush();
  const held = [...NT.late].find(x => x.id === id);   // its text has not reached the disk yet: what you typed, not the older file
  const j = held || await fetch("/api/note?id=" + encodeURIComponent(id), { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null);
  if (my !== NT.op || (sync && !canSync(NT.cur))) return;
  if (!j) { toast(L("这页找不到了，可能已经删掉。", "That note is gone (deleted?)."), true); loadList(); return; }
  const same = NT.cur && NT.cur.id === j.id;
  const prev = NT.cur;
  NT.cur = held || { id: j.id, title: j.title, body: j.body, mtime: j.mtime, dirty: false };
  if (prev && prev !== NT.cur && prev.dirty) save(prev);   // typed while this one was loading
  listPlace(prev);
  if (!same) NT.mode = "edit";
  if (!MOBQ.matches) LS.set("note", j.id);
  setState(""); fill(); NT.sig = ""; patchList();
  if (held) { setState("saving"); save(held); }
  if (same) return;
  /* r-improve-1206 P2: a note opens at its title, not at its last line. Picked on the desk: caret after the title; a phone waits for your tap (no keyboard popping up) */
  NT.keep = NT.sel = null; toTop();
  if (how === "tap" && !MOBQ.matches && NT.ed) NT.ed.focusTitle();
}
/* r-improve-1205 P4: the desk always shows a note: the one you had open last, else the newest. It only reads: no caret, nothing saved. */
function openRecent() {
  if (NT.cur || MOBQ.matches || !NT.list || !NT.list.length) return;
  const id = LS.get("note", "");
  open(NT.list.some(x => x.id === id) ? id : NT.list[0].id, "auto");
}
const boxes = () => { const pg = $("#pagebody > .nt-pg"); return pg ? { w: $(".nt-w", pg), d: $(".nt-doc", pg), page: MOBQ.matches ? $("#page") : null } : {}; };
const listPlace = prev => { const p = boxes().page; if (p && !prev) NT.listY = p.scrollTop; };   // a phone: where the list was, for ‹
function toTop() { const b = boxes(); for (const x of [b.w, b.d, b.page]) if (x) x.scrollTop = 0; }
function newNote() {   // synchronous up to focus(): iOS only opens the keyboard for a focus inside the tap
  NT.op++; const prev = NT.cur; if (prev && prev.dirty) save(prev);
  listPlace(prev);
  NT.cur = { id: null, title: "", body: "", mtime: null, dirty: false };
  NT.mode = "edit"; setState(""); fill(); NT.sig = ""; patchList();
  NT.keep = NT.sel = null; toTop();
  if (NT.ed) NT.ed.focusStart();
}
function changed() {
  const c = NT.cur; if (!NT.ed || !c) return;
  const t = NT.ed.title(), b = NT.ed.body();
  if (t === c.title && b === c.body) return;
  c.title = t; c.body = b; c.dirty = true;
  setState("saving");
  clearTimeout(NT.timer); NT.timer = setTimeout(save, SAVE_MS);
}
async function save(c = NT.cur) {
  if (c === NT.cur) clearTimeout(NT.timer);
  if (!c || !c.dirty) return;
  if (!c.id && !c.title.trim() && !c.body.trim()) { c.dirty = false; setState(""); return; }   // a fresh empty page is not a file yet
  if (NT.busy) { NT.late.add(c); return NT.busy; }   // sent as soon as the one on its way is back (this note or another)
  NT.late.delete(c); let ok = false;
  const snap = { title: c.title, body: c.body };
  NT.busy = post({ op: "save", id: c.id || undefined, title: snap.title, body: snap.body, base: c.mtime || undefined }).then(r => {
    const fresh = !c.id; ok = true;
    c.id = r.id; c.mtime = r.mtime;
    if (c.title === snap.title && c.body === snap.body) c.dirty = false;
    if (NT.cur === c) { setState(c.dirty ? "saving" : "saved"); if (fresh) { if (!MOBQ.matches) LS.set("note", c.id); patchEditor(); } }
    if (r.conflict) toast(L("另一台设备也改过这一页；它那一版已放进回收站，没丢。", "This note was also changed elsewhere; that version is kept in the trash."));
    const was = (NT.list || []).find(x => x.id === r.id) || {}, row = { id: r.id, title: r.title, first: r.first, mtime: r.mtime, t: r.t, size: r.size, hit: was.hit, n: was.n };   // while you search: the match stays until the next list
    if (NT.list && (!NT.q || (NT.list.some(x => x.id === r.id)))) { NT.list = [row].concat(NT.list.filter(x => x.id !== r.id)); patchList(); }
  }).catch(e => {
    if (NT.cur === c) setState("error");
    if (/deleted/.test(String(e && e.message))) toast(L("这一页已在别处删掉，内容还在你这里，复制走再新建一页。", "This note was deleted elsewhere. Copy your text into a new note."), true);
    else NT.late.add(c);   // the server was away: tried again with the next list (30 s) or the next save, also when you have left the note
  }).finally(() => { NT.busy = false; if (ok) return saveLate(); });
  return NT.busy;
}
function saveLate() {
  if (NT.busy) return NT.busy;
  for (const c of [...NT.late]) { if (c.dirty) return save(c); NT.late.delete(c); }
}
function flush() { return NT.cur && NT.cur.dirty ? save() : Promise.resolve(NT.busy || undefined); }
async function del() {
  const c = NT.cur; if (!c) return;
  if (!c.id) { NT.op++; NT.late.delete(c); NT.cur = null; fill(); openRecent(); return; }
  if (!(await UI.confirm({ title: L("删除这一页？", "Delete this note?"), text: L(`「${c.title.trim() || "无标题"}」会移到 local/notes/.trash/，需要时还能从那里找回。`, `"${c.title.trim() || "Untitled"}" moves to local/notes/.trash/; you can get it back from there.`), ok: L("删除", "Delete"), danger: true }))) return;
  await flush();
  try {
    await post({ op: "delete", id: c.id }); NT.late.delete(c);
    if (NT.cur === c) NT.cur = null;
    if (LS.get("note", "") === c.id) LS.set("note", "");
    if (NT.list) NT.list = NT.list.filter(x => x.id !== c.id);
    unmountView(); fill(); NT.sig = ""; patchList(); openRecent();
    toast(L("已移到回收站", "Moved to the trash"));
  } catch (e) { toast(L("没删掉：", "Could not delete: ") + (e && e.message || e), true); }
}
/* another device saved this note: take its text when you are not in the middle of typing here */
function canSync(c) {
  const a = document.activeElement;
  return !!c && !!c.id && !c.dirty && !NT.busy && !(a && a.closest && a.closest(".nt-w, .mdc-ui, .nt-menu"));
}
function syncFromDisk() {
  const c = NT.cur; if (!canSync(c) || !NT.list) return;
  const r = NT.list.find(x => x.id === c.id); if (!r || r.mtime === c.mtime) return;
  open(c.id, "sync");
}

// ---------- ⋯ → 评论: the note rendered by md.js with the md-comment layer; 完成 goes back to editing ----------
function showView() {
  const box = $("#pagebody > .nt-pg .nt-docin"), c = NT.cur; if (!box || !c) return;
  unmountView();
  box.innerHTML = window.md ? window.md(textOf(c)) : `<pre>${esc(textOf(c))}</pre>`;
  if (c.id && window.MDC) MDC.mount(box, { url: "/" + relOf(c.id) });
}
function unmountView() { const s = window.MDC && MDC._state && MDC._state(); if (s && s.box && s.box.classList.contains("nt-docin")) MDC.unmount(); }
async function setMode(m) {
  if (m === NT.mode) return;
  const b = boxes(), sc = b.page || b.w;
  if (m === "cmt") NT.keep = { y: sc ? sc.scrollTop : 0, sel: NT.sel };   // 完成 brings you back to this place, and to your caret if you had one
  NT.mode = m; menu(false);
  if (m === "cmt") { await flush(); showView(); } else unmountView();
  patchEditor();
  if (m === "cmt") { if (b.page) b.page.scrollTop = 0; return; }
  const k = NT.keep; NT.keep = null; if (!k) return;
  if (sc) sc.scrollTop = k.y;
  if (k.sel && NT.ed && !MOBQ.matches) NT.ed.focusAt(k.sel);
}
function menu(on) {
  const pg = $("#pagebody > .nt-pg"); if (!pg) return;
  const m = $(".nt-menu", pg), b = $("[data-nt-more]", pg);
  if (on == null) on = m.hidden;
  m.hidden = !on; b.setAttribute("aria-expanded", on);
}
function back() { NT.op++; flush(); NT.cur = null; unmountView(); fill(); NT.sig = ""; patchList(); const p = boxes().page; if (p) p.scrollTop = NT.listY; }

// ---------- wiring (once per built frame) ----------
function wire(pg) {
  pg.addEventListener("click", e => {
    const r = e.target.closest("[data-nt]"); if (r) { if (!NT.cur || NT.cur.id !== r.dataset.nt) open(r.dataset.nt, "tap"); else if (MOBQ.matches) patchEditor(); return; }
    if (e.target.closest("[data-nt-new]")) { newNote(); return; }
    if (e.target.closest("[data-nt-more]")) { menu(); return; }
    if (e.target.closest("[data-nt-cmt]")) { setMode("cmt"); return; }
    if (e.target.closest("[data-nt-done]")) { setMode("edit"); return; }
    if (e.target.closest("[data-nt-ck]")) { if (NT.ed && NT.cur) NT.ed.checklist(); return; }
    if (e.target.closest("[data-nt-del]")) { menu(false); del(); return; }
    if (!e.target.closest(".nt-menu")) menu(false);
    if (e.target.closest("[data-nt-back]")) { back(); return; }
    if (e.target.closest(".nt-st.is-error")) { if (NT.cur) { NT.cur.dirty = true; save(); } }
  });
  pg.addEventListener("scroll", e => { if (e.target.matches && e.target.matches(".nt-w, .nt-doc")) fade(); }, { capture: true, passive: true });
  pg.addEventListener("input", e => {
    if (e.target.closest(".nt-edit")) fade();
    if (e.target.matches(".nt-q")) { NT.q = e.target.value.trim(); clearTimeout(NT.qT); NT.qT = setTimeout(loadList, 180); }
  });
  pg.addEventListener("keydown", e => {
    if (e.key === "Escape" && !$(".nt-menu", pg).hidden) { menu(false); return; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && e.target.closest(".nt-w")) { e.preventDefault(); flush(); }
  });
  pg.addEventListener("focusin", e => { if (e.target.closest(".nt-edit")) NT.sel = null; });
  pg.addEventListener("focusout", e => { if (e.target.closest(".nt-edit")) { NT.sel = NT.ed.caretSeen(); flush(); } });
  /* the checklist button and the menu must not take focus from the text (the caret's line is the one that turns into a to-do) */
  pg.addEventListener("mousedown", e => { if (e.target.closest("[data-nt-ck]")) e.preventDefault(); });
  NT.ed = noteEditor($(".nt-edit", pg), { onChange: changed, ph: L("标题", "Title"), topInset: () => MOBQ.matches ? $(".nt-top", pg).getBoundingClientRect().bottom : $(".nt-w", pg).getBoundingClientRect().top + 20,
    botInset: () => MOBQ.matches ? 0 : innerHeight - $(".nt-w", pg).getBoundingClientRect().bottom });   /* the caret stays out of the fade */
}

/* desk: the two panels end just above the window's bottom edge (the masthead's height varies with skin and language) */
function fit() {
  const pg = $("#pagebody > .nt-pg"); if (!pg) return;
  if (MOBQ.matches) { pg.style.height = ""; return; }
  const page = $("#page"), top = pg.getBoundingClientRect().top + (page ? page.scrollTop : 0);
  let h = Math.round(innerHeight - top - 22); pg.style.height = Math.max(360, h) + "px";
  const over = page ? page.scrollHeight - page.clientHeight : 0;   // the page's own bottom padding: no scroll bar for a page that fits
  if (over > 0 && h > 360) { h = Math.max(360, h - over); pg.style.height = h + "px"; }
}
function renderNotes() {
  const body = $("#pagebody"); if (!body) return "";
  let pg = $(":scope > .nt-pg", body);
  if (!pg) {
    body.innerHTML = pageHead("notes") + frameHTML(); pg = $(":scope > .nt-pg", body); NT.sig = "";
    wire(pg);
    const q = $(".nt-q", pg); q.value = NT.q;
    patchList(); fill(); fit(); requestAnimationFrame(() => { fit(); fade(); });
    loadList().then(openRecent);   // a phone starts at the list
  } else {
    if (Date.now() - NT.lt > LIST_MS) loadList(); else patchList();
    patchEditor();
    if (NT.mode === "cmt" && NT.cur && NT.cur.id && window.MDC && !(MDC._state() && MDC._state().box && MDC._state().box.isConnected)) showView();   // the viewer took the comment layer and gave it back
  }
  body._hk = "";
  return null;
}

function wireNotes() {
  /* leaving the page (or the app) saves what is still pending, and the comment layer lets go of the note */
  hooks.push(k => { if (k === "page" && UI.page !== "notes") { if (NT.cur && NT.cur.dirty) save(NT.cur); unmountView(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { flush(); saveLate(); } });
  window.addEventListener("pagehide", () => {
    const c = NT.cur; if (!c || !c.dirty || NT.busy) return;   // a save already on its way (visibilitychange) must not be sent twice: a new note would be made twice
    try { fetch("/api/notes", { method: "POST", headers: H, keepalive: true, body: JSON.stringify({ op: "save", id: c.id || undefined, title: c.title, body: c.body, base: c.mtime || undefined }) }); } catch (_) { }
  });
  MOBQ.addEventListener("change", () => { if (UI.page === "notes") { patchEditor(); fit(); openRecent(); } });
  window.addEventListener("resize", () => { if (UI.page === "notes") { fit(); fade(); } });
}

export { renderNotes, wireNotes, NT };
