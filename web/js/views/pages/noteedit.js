// t-notes v2: the 笔记 editor, one surface like Apple Notes. The first line is the title; headings, bullet / numbered lists, checklists
// and quotes are styled as you type and their markdown markers are not shown.
// How: a contenteditable box of line <div class="nl">s. Each line keeps its raw markdown line split in two: the marker
// (`## `, `- `, `  - [ ] `, `3. `, `> `) in data-p, drawn by CSS, and the rest as the line's only text. So the text is lossless by
// construction (raw = marker + text) and the browser does the typing, IME (pinyin) and autocorrect itself; the DOM is only touched
// when a line's kind changes (you typed `- ` at the start of a line) or for Enter / Backspace at a line start / paste / undo,
// which are done on the line model. Inline markdown (**bold**, links) stays as typed. No dependency.
// API: const ed = noteEditor(el, { onChange, ph }); ed.set(title, body); ed.title(); ed.body(); ed.focusTitle(); ed.checklist(); ed.caretInView()

const BLOCK = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|SECTION|ARTICLE|TABLE|TR)$/;

/* one raw line -> { k: kind, p: marker, t: text, m: label, i: indent level } (line 0 is the title: never a marker) */
function parse(raw, idx, st) {
  if (idx === 0) return { k: "t", p: "", t: raw, m: "", i: 0 };
  if (st.fence || /^\s{0,3}(```|~~~)/.test(raw)) { if (/^\s{0,3}(```|~~~)/.test(raw)) st.fence = !st.fence; return { k: "code", p: "", t: raw, m: "", i: 0 }; }
  let m;
  if ((m = /^(#{1,6}) /.exec(raw))) return { k: "h" + Math.min(3, m[1].length), p: m[0], t: raw.slice(m[0].length), m: "", i: 0 };
  const ind = s => Math.min(6, Math.floor(s.replace(/\t/g, "  ").length / 2));
  if ((m = /^(\s*)[-*+] \[([ xX])\] /.exec(raw))) return { k: m[2] === " " ? "todo" : "done", p: m[0], t: raw.slice(m[0].length), m: "", i: ind(m[1]) };
  if ((m = /^(\s*)[-*+] /.exec(raw))) return { k: "ul", p: m[0], t: raw.slice(m[0].length), m: "", i: ind(m[1]) };
  if ((m = /^(\s*)(\d{1,3})([.)]) /.exec(raw))) return { k: "ol", p: m[0], t: raw.slice(m[0].length), m: m[2] + m[3], i: ind(m[1]) };
  if ((m = /^> /.exec(raw))) return { k: "q", p: m[0], t: raw.slice(2), m: "", i: 0 };
  return { k: "p", p: "", t: raw, m: "", i: 0 };
}
const parseAll = raws => { const st = { fence: false }; return raws.map((r, i) => parse(r, i, st)); };

/* the text of an element with <br> and nested blocks as line breaks (a <br> that ends a block is not a new line) */
function lineText(el) {
  let s = "";
  const kids = [...el.childNodes];
  kids.forEach((n, j) => {
    if (n.nodeType === 3) s += n.data;
    else if (n.nodeType === 1) {
      if (n.tagName === "BR") { if (j < kids.length - 1) s += "\n"; }
      else if (BLOCK.test(n.tagName)) { if (s && !s.endsWith("\n")) s += "\n"; s += lineText(n); if (j < kids.length - 1) s += "\n"; }
      else s += lineText(n);
    }
  });
  return s;
}
/* any DOM (the editor after the browser edited it, or a cloned range) -> [{p, t}] lines */
function readLines(root) {
  const out = [];
  let run = null;
  const end = () => { if (run === null) return; run.split("\n").forEach(x => out.push({ p: "", t: x })); run = null; };
  const kids = [...root.childNodes];
  kids.forEach((n, j) => {
    if (n.nodeType === 1 && BLOCK.test(n.tagName)) {
      end();
      lineText(n).split("\n").forEach((x, i) => out.push({ p: i ? "" : (n.dataset && n.dataset.p) || "", t: x }));
    } else {
      const t = n.nodeType === 3 ? n.data : n.nodeType === 1 ? (n.tagName === "BR" ? (j < kids.length - 1 ? "\n" : "") : lineText(n)) : "";
      run = (run || "") + t;
    }
  });
  end();
  return out;
}
const canonical = d => d.nodeType === 1 && d.tagName === "DIV" && d.classList.contains("nl") &&
  [...d.childNodes].every(n => n.nodeType === 3 ? !n.data.includes("\n") : n.nodeType === 1 && n.tagName === "BR" && n === d.lastChild);

function noteEditor(ed, opt = {}) {
  const ph = opt.ph || "";
  let composing = false, down = false, hist = [], hi = -1, lastT = 0, lastStr = null;
  ed.classList.add("ne");
  ed.contentEditable = "plaintext-only";
  if (ed.contentEditable !== "plaintext-only") ed.contentEditable = "true";
  ed.spellcheck = true;
  ed.setAttribute("role", "textbox"); ed.setAttribute("aria-multiline", "true");

  // ---------- line model <-> DOM ----------
  function apply(d, P, i) {   // returns true when the line's text node was replaced (the caret there must be put back)
    if (d.dataset.k !== P.k) d.dataset.k = P.k;
    if ((d.dataset.p || "") !== P.p) d.dataset.p = P.p;
    if ((d.dataset.m || "") !== P.m) { if (P.m) d.dataset.m = P.m; else delete d.dataset.m; }
    const iv = String(P.i || 0); if (d.style.getPropertyValue("--i") !== iv) d.style.setProperty("--i", iv);
    d.classList.toggle("ph", i === 0 && !P.t);
    if (i === 0) { if (d.dataset.ph !== ph) d.dataset.ph = ph; } else if (d.dataset.ph) delete d.dataset.ph;
    if (d.textContent === P.t && (P.t || d.querySelector("br"))) return false;
    if (P.t) d.textContent = P.t; else d.innerHTML = "<br>";
    return true;
  }
  function lineEl(P, i) { const d = document.createElement("div"); d.className = "nl"; apply(d, P, i); return d; }
  function render(raws, sel) {
    const P = parseAll(raws.length ? raws : [""]);
    ed.replaceChildren(...P.map(lineEl));
    if (sel) setSel(sel);
  }
  function raws() {
    const kids = [...ed.childNodes];
    const lines = kids.length && kids.every(canonical) ? kids.map(d => ({ p: d.dataset.p || "", t: d.textContent })) : readLines(ed);
    return (lines.length ? lines : [{ p: "", t: "" }]).map((L, i) => i === 0 ? L.t : L.p + L.t);
  }
  const str = () => raws().join("\n");

  // ---------- caret as {li, off}: line index + offset in that line's shown text ----------
  function posOf(node, off) {
    if (node === ed) { const n = ed.children.length; return off >= n ? { li: Math.max(0, n - 1), off: n ? (ed.children[n - 1].textContent || "").length : 0 } : { li: off, off: 0 }; }
    const r = document.createRange(); r.setStart(ed, 0);
    try { r.setEnd(node, off); } catch (_) { return null; }
    const ls = readLines(r.cloneContents());
    return { li: Math.max(0, ls.length - 1), off: ls.length ? ls[ls.length - 1].t.length : 0 };
  }
  function getSel() {
    const s = getSelection(); if (!s || !s.rangeCount) return null;
    const r = s.getRangeAt(0);
    if (!ed.contains(r.startContainer) || !ed.contains(r.endContainer)) return null;
    const a = posOf(r.startContainer, r.startOffset); if (!a) return null;
    const b = r.collapsed ? a : posOf(r.endContainer, r.endOffset) || a;
    return { a, b };
  }
  function pointAt(p) {
    const d = ed.children[Math.min(p.li, ed.children.length - 1)]; if (!d) return [ed, 0];
    const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT); let left = Math.max(0, p.off);
    for (let t = w.nextNode(); t; t = w.nextNode()) { if (left <= t.data.length) return [t, left]; left -= t.data.length; }
    return d.firstChild && d.firstChild.nodeType === 3 ? [d.firstChild, d.firstChild.data.length] : [d, 0];
  }
  function setSel(sel) {
    const s = getSelection(); if (!s) return;
    const [an, ao] = pointAt(sel.a), [bn, bo] = pointAt(sel.b || sel.a);
    try { s.setBaseAndExtent(an, ao, bn, bo); } catch (_) { }
  }

  // ---------- after the browser typed: re-derive each line's kind (typing `- ` makes a bullet) ----------
  function sync() {
    if (composing) return;
    const kids = [...ed.childNodes], canon = kids.length && kids.every(canonical);
    const sel = document.activeElement === ed ? getSel() : null;
    const lines = canon ? kids.map(d => ({ p: d.dataset.p || "", t: d.textContent })) : readLines(ed);
    if (!lines.length) lines.push({ p: "", t: "" });
    const R = lines.map((L, i) => i === 0 ? L.t : L.p + L.t), P = parseAll(R);
    let moved = !canon || kids.length !== P.length;
    if (!moved) P.forEach((x, i) => { if (apply(kids[i], x, i) && sel && (i === sel.a.li || i === sel.b.li)) moved = true; });
    else ed.replaceChildren(...P.map(lineEl));
    if (sel && moved) {
      const fix = q => { const o = lines[q.li], n = P[q.li]; return { li: Math.min(q.li, P.length - 1), off: Math.max(0, Math.min(q.off - (n && o ? n.p.length - (q.li === 0 ? 0 : o.p.length) : 0), n ? n.t.length : 0)) }; };
      setSel({ a: fix(sel.a), b: fix(sel.b) });
    }
    commit(R.join("\n"), "type");
  }
  function commit(s, how) {
    if (s === lastStr) return;
    const now = Date.now(), sel = getSel();
    if (how === "type" && hist.length && now - lastT < 1200 && hist[hi].how === "type") hist[hi] = { s, sel, how };
    else { hist = hist.slice(0, hi + 1); hist.push({ s, sel, how }); if (hist.length > 200) hist.shift(); hi = hist.length - 1; }
    lastT = now; lastStr = s;
    if (opt.onChange) opt.onChange();
  }
  /* a structural edit done on the model: R = new raw lines, sel = caret after it */
  function edit(R, sel) { render(R, sel); lastStr = null; lastT = 0; commit(R.join("\n"), "op"); caretInView(); }
  function undo(d) {
    const j = hi + d; if (j < 0 || j >= hist.length) return;
    hi = j; const h = hist[j]; lastStr = h.s; lastT = 0;
    render(h.s.split("\n"), h.sel || null);
    if (opt.onChange) opt.onChange();
  }

  // ---------- Enter / Backspace at a line start / paste ----------
  function cont(P) {   // the marker a new line under P starts with
    const lead = (P.p.match(/^\s*/) || [""])[0];
    if (P.k === "todo" || P.k === "done") return P.p.replace(/\[[ xX]\]/, "[ ]");
    if (P.k === "ul") return P.p;
    if (P.k === "ol") { const m = /^(\s*)(\d+)([.)]) /.exec(P.p); return m ? `${lead}${+m[2] + 1}${m[3]} ` : ""; }
    if (P.k === "q") return P.p;
    return "";
  }
  function enter() {
    let sel = getSel(); if (!sel) return;
    if (sel.a.li !== sel.b.li || sel.a.off !== sel.b.off) { document.execCommand("delete"); sync(); sel = getSel(); if (!sel) return; }
    const R = raws(), P = parseAll(R), li = sel.a.li, L = P[li], off = Math.min(sel.a.off, L.t.length);
    if (li > 0 && L.p && !L.t && L.k !== "code" && !/^h/.test(L.k)) { R[li] = ""; return edit(R, { a: { li, off: 0 } }); }   // Enter on an empty item ends the list
    const left = L.t.slice(0, off), right = L.t.slice(off), c = li === 0 ? "" : cont(L);
    R[li] = (li === 0 ? "" : L.p) + left;
    R.splice(li + 1, 0, c + right);
    edit(R, { a: { li: li + 1, off: 0 } });
  }
  function backAtStart(sel) {
    const li = sel.a.li; if (li === 0) return false;
    const R = raws(), P = parseAll(R), L = P[li];
    if (L.p && L.k !== "code") { R[li] = L.t; edit(R, { a: { li, off: 0 } }); return true; }   // first the marker goes (the bullet / box), then the line joins the one above
    const prev = P[li - 1];
    R[li - 1] = R[li - 1] + L.t; R.splice(li, 1);
    edit(R, { a: { li: li - 1, off: prev.t.length } });
    return true;
  }
  function insertText(text) {
    let sel = getSel(); if (!sel) return;
    if (sel.a.li !== sel.b.li || sel.a.off !== sel.b.off) { document.execCommand("delete"); sync(); sel = getSel(); if (!sel) return; }
    const R = raws(), P = parseAll(R), li = sel.a.li, L = P[li], off = Math.min(sel.a.off, L.t.length);
    const pre = (li === 0 ? "" : L.p) + L.t.slice(0, off), post = L.t.slice(off), parts = String(text).replace(/\r\n?/g, "\n").split("\n");
    const out = parts.map((x, i) => (i === 0 ? pre : "") + x + (i === parts.length - 1 ? post : ""));
    if (li === 0 && out.length > 1) out[0] = out[0].replace(/^#+\s+/, "");
    R.splice(li, 1, ...out);
    const last = li + parts.length - 1, P2 = parseAll(R), endRaw = (parts.length === 1 ? pre : "") + parts[parts.length - 1];
    edit(R, { a: { li: last, off: Math.max(0, endRaw.length - P2[last].p.length) } });
  }
  function indent(d) {
    const sel = getSel(); if (!sel) return false;
    const R = raws(), P = parseAll(R); let did = false;
    for (let li = sel.a.li; li <= sel.b.li; li++) {
      const L = P[li]; if (!L || !/^(ul|ol|todo|done)$/.test(L.k)) continue;
      if (d > 0) { R[li] = "  " + R[li]; did = true; } else if (/^ {1,2}/.test(R[li])) { R[li] = R[li].replace(/^ {1,2}/, ""); did = true; }
    }
    if (did) edit(R, sel);
    return did;
  }
  /* the ☑ button: the caret's line becomes a checklist item (or stops being one) */
  function checklist() {
    const sel = getSel() || { a: { li: Math.max(0, ed.children.length - 1), off: 0 } }, R = raws(), P = parseAll(R);
    let li = sel.a.li, off = sel.a.off;
    if (li === 0) { R.splice(1, 0, "- [ ] "); return edit(R, { a: { li: 1, off: 0 } }); }
    const L = P[li], lead = (L.p.match(/^\s*/) || [""])[0];
    R[li] = (L.k === "todo" || L.k === "done") ? L.t : `${lead}- [ ] ${L.t}`;
    edit(R, { a: { li, off } });
    if (document.activeElement !== ed) try { ed.focus({ preventScroll: true }); setSel({ a: { li, off } }); } catch (_) { }
  }
  function toggleBox(d) {
    const li = [...ed.children].indexOf(d); if (li < 1) return;
    const R = raws(), P = parseAll(R), L = P[li]; if (L.k !== "todo" && L.k !== "done") return;
    R[li] = L.p.replace(/\[[ xX]\]/, L.k === "todo" ? "[x]" : "[ ]") + L.t;
    const keep = document.activeElement === ed ? getSel() : null;
    render(R, keep); lastStr = null; lastT = 0; commit(R.join("\n"), "op");
  }

  // ---------- keep the caret above the on-screen keyboard (iOS does not shrink the layout viewport) ----------
  function caretInView() {
    if (document.activeElement !== ed || down) return;   // not while the mouse is selecting: the text would run away under it
    const s = getSelection(); if (!s || !s.rangeCount) return;
    const r = s.getRangeAt(0).cloneRange(); r.collapse(false);
    let rc = r.getClientRects()[0];
    if (!rc || (!rc.height && !rc.top)) { const n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement; const d = n && n.closest(".nl"); if (d) rc = d.getBoundingClientRect(); }
    if (!rc) return;
    const vv = window.visualViewport, top = vv ? vv.offsetTop : 0, bottom = vv ? vv.offsetTop + vv.height : innerHeight;
    const pad = 28, tb = (opt.topInset && opt.topInset()) || 0, bb = (opt.botInset && opt.botInset()) || 0;
    let dy = 0;
    if (rc.bottom > bottom - bb - pad) dy = rc.bottom - (bottom - bb - pad);
    else if (rc.top < top + tb + 8) dy = rc.top - (top + tb + 8);
    if (!dy) return;
    let sc = ed.parentElement;
    while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    (sc && sc !== document.body ? sc : (document.scrollingElement || document.documentElement)).scrollBy(0, dy);
  }
  let civ = 0; const civSoon = () => { if (civ) return; civ = requestAnimationFrame(() => { civ = 0; caretInView(); }); };

  // ---------- events ----------
  ed.addEventListener("compositionstart", () => { composing = true; });
  ed.addEventListener("compositionend", () => { composing = false; setTimeout(sync, 0); });
  ed.addEventListener("beforeinput", e => {
    if (e.isComposing || composing) return;
    const t = e.inputType;
    if (t === "insertParagraph" || t === "insertLineBreak") { e.preventDefault(); enter(); return; }
    if (t === "historyUndo" || t === "historyRedo") { e.preventDefault(); undo(t === "historyUndo" ? -1 : 1); return; }
    if (/^format/.test(t)) { e.preventDefault(); return; }
    if (t === "deleteContentBackward") { const s = getSel(); if (s && s.a.li === s.b.li && s.a.off === s.b.off && s.a.off === 0 && backAtStart(s)) e.preventDefault(); return; }
    if (t === "insertFromDrop" || t === "insertFromPaste") {   /* not insertReplacementText: that is iOS autocorrect, the browser does it right */
      const txt = e.dataTransfer && e.dataTransfer.getData("text/plain"); if (txt == null) return;
      e.preventDefault(); insertText(txt);
    }
  });
  ed.addEventListener("input", e => { if (!e.isComposing) sync(); civSoon(); });
  ed.addEventListener("paste", e => { const t = e.clipboardData && e.clipboardData.getData("text/plain"); e.preventDefault(); if (t) insertText(t); });
  ed.addEventListener("keydown", e => {
    if (e.isComposing || e.keyCode === 229) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && e.key.toLowerCase() === "z") { e.preventDefault(); undo(e.shiftKey ? 1 : -1); return; }
    if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); undo(1); return; }
    if (mod && /^[biu]$/i.test(e.key)) { e.preventDefault(); return; }
    if (e.key === "Tab" && !mod && !e.altKey) { if (indent(e.shiftKey ? -1 : 1)) e.preventDefault(); }
  });
  /* the checklist circle: a tap / click in the line's marker area ticks it without moving the caret or opening the keyboard */
  const boxOf = (x, y) => { const el = document.elementFromPoint(x, y), d = el && el.closest && el.closest(".nl"); if (!d || !ed.contains(d) || !/^(todo|done)$/.test(d.dataset.k)) return null; const r = d.getBoundingClientRect(), pl = parseFloat(getComputedStyle(d).paddingLeft) || 0; return x - r.left < pl ? d : null; };
  let tBox = null;
  ed.addEventListener("mousedown", e => { down = e.button === 0; });
  addEventListener("mouseup", () => { if (down) { down = false; if (getSelection().isCollapsed) civSoon(); } }, true);
  addEventListener("blur", () => { down = false; });
  ed.addEventListener("mousedown", e => { if (boxOf(e.clientX, e.clientY)) e.preventDefault(); });
  ed.addEventListener("click", e => { const d = boxOf(e.clientX, e.clientY); if (d) { e.preventDefault(); toggleBox(d); } });
  ed.addEventListener("touchstart", e => { const t = e.touches[0]; tBox = t && e.touches.length === 1 ? { d: boxOf(t.clientX, t.clientY), x: t.clientX, y: t.clientY } : null; }, { passive: true });
  ed.addEventListener("touchend", e => {
    const t = e.changedTouches[0], b = tBox; tBox = null;
    if (!b || !b.d || !t || Math.abs(t.clientX - b.x) > 10 || Math.abs(t.clientY - b.y) > 10) return;
    e.preventDefault(); toggleBox(b.d);   // no click follows, so no focus / keyboard
  });
  document.addEventListener("selectionchange", () => { if (document.activeElement === ed) civSoon(); });
  if (window.visualViewport) visualViewport.addEventListener("resize", civSoon);

  return {
    el: ed,
    set(title, body) {
      const R = [String(title || "").replace(/\n/g, " ")].concat(body ? String(body).split("\n") : []);
      render(R, null); lastStr = R.join("\n"); hist = [{ s: lastStr, sel: null, how: "set" }]; hi = 0; lastT = 0;
    },
    title() { return raws()[0]; },
    body() { return raws().slice(1).join("\n"); },
    focusAt(sel) { try { ed.focus({ preventScroll: true }); } catch (_) { } setSel(sel); },
    focusTitle() { this.focusAt({ a: { li: 0, off: raws()[0].length } }); },
    /* the caret, if it is in the part you see (coming back to one far away would scroll the page to it) */
    caretSeen() {
      const s = getSel(); if (!s) return null;
      const d = ed.children[s.a.li], w = ed.parentElement.getBoundingClientRect(); if (!d) return null;
      const r = d.getBoundingClientRect(); return r.bottom > w.top && r.top < w.bottom ? s : null;
    },
    focusStart() { try { ed.focus({ preventScroll: true }); } catch (_) { } setSel({ a: { li: 0, off: 0 } }); },
    checklist, caretInView, sync,
  };
}

export { noteEditor, parseAll, readLines };
