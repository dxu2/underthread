/* t-md-comment: comments pinned to a passage of an .md attachment, inside the viewer (viewer.js mounts us on its .lb-docin box).
   Select text (or tap / hover a block and press its 💬) -> write a comment. The 笔记 page (views/pages/notes.js) mounts it on a note's 看 view too. The .md is never written: comments live server-side in
   md_comments/ (core/mdcomments.py), one store per file family (script-v4.2.md and script-v4.3.md share theirs).
   Anchoring is done here on the RENDERED text: whitespace is dropped (a selection across a table cell, a <br> or a bold run still
   matches), the quote is searched and, when it occurs more than once, the 40 characters before / after pick the right place. A quote
   that is no longer in the text goes to the 「原文已改」 list at the top.
   Wide box (>= 980 px, desktop): cards in a right-hand margin, level with their block (pushed down when they would overlap).
   Narrow box (phone, small window): cards under their block; a table row's cards in a row of their own right under it, as wide as what you
   see of the table (r-improve-1205 P1).
   The bar's 「第一条 · 0:15 那行」 ↑ ↓ go from open comment to open comment (r-improve-1205 P2); the bar stays at the top while there are any.
   Every re-render starts from the untouched md HTML (C.base), so marks never pile up; it is skipped while you are typing. */
(() => {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const en = () => !!(window.App && App.UI && App.UI.lang === "en");
  const L = (zh, e) => en() ? e : zh;
  const BLK = "p, li, tr, h1, h2, h3, h4, h5, h6, pre";
  const WIDE = 980, CTX = 40, POLL = 15000;
  const WS = /\s/;
  const strip = s => String(s || "").replace(/\s+/g, "");
  const short = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
  const VER = /[-_ .]v\d+(?:\.\d+)*[a-z]?$/i;
  const verOf = f => { const m = String(f || "").replace(/^.*\//, "").replace(/\.md$/i, "").match(VER); return m ? m[0].replace(/^[-_ .]/, "") : ""; };
  const touchQ = matchMedia("(hover: none) and (pointer: coarse)");

  let C = null;   // the mounted doc: { box, sc, path, base, data, sig, timer, ro, draft, reply, open, sel, F, segs, wide }

  function pathOf(url) {
    try {
      const p = decodeURIComponent(new URL(url, location.href).pathname).replace(/^\/+/, "");
      return /^(work|uploads|local\/notes)\//.test(p) && /\.md$/i.test(p) ? p : "";   // t-notes: the 笔记 page mounts us on a note (local/notes/<id>.md)
    } catch (_) { return ""; }
  }

  // ---------- mount / unmount (viewer.js) ----------
  function mount(box, it) {
    unmount();
    const path = pathOf(it && it.url); if (!path || !box) return;
    const sc = box.closest(".lb-doc") || box.parentElement;
    C = { box, sc, path, base: box.innerHTML, data: null, sig: null, timer: 0, ro: null, draft: null, reply: null, open: new Set(), sel: null, wide: null, jumps: [], nav: null };
    box.classList.add("mdc");
    box.addEventListener("click", onClick);
    box.addEventListener("mouseover", onOver);
    box.addEventListener("mouseleave", () => hideBB());
    box.addEventListener("keydown", onKey);
    if (window.ResizeObserver) {
      let q = 0;
      C.ro = new ResizeObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; if (!C || C.box !== box) return; const w = isWide(); if (w !== C.wide && !busy()) render(); else layout(); }); });
      C.ro.observe(sc);
    }
    render();   // the bar shows at once; comments follow
    load();
    C.timer = setInterval(() => { if (!document.hidden) load(); }, POLL);
  }
  function unmount() {
    if (!C) return;
    clearInterval(C.timer); if (C.ro) C.ro.disconnect();
    C.box.removeEventListener("click", onClick); C.box.removeEventListener("mouseover", onOver); C.box.removeEventListener("keydown", onKey);
    C = null;
  }
  const isWide = () => !!C && C.sc.clientWidth >= WIDE;
  const busy = () => !!C && [...C.box.querySelectorAll(".mdc-ui textarea")].some(t => t.value.trim() || document.activeElement === t);

  function load(force) {
    const c0 = C; if (!c0) return Promise.resolve();
    return fetch(`/api/md-comments?p=${encodeURIComponent(c0.path)}`, { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => {
      if (!j || C !== c0) return;
      const sig = JSON.stringify(j.comments || []);
      if (!force && sig === c0.sig) return;
      if (!force && busy()) return;   // try again on the next poll
      c0.data = j; c0.sig = sig; render();
    }).catch(() => { });
  }

  // ---------- the text index: rendered text without whitespace, mapped back to text nodes ----------
  function index() {
    const segs = [], parts = [];
    let n = 0;
    const w = document.createTreeWalker(C.box, NodeFilter.SHOW_TEXT, { acceptNode: t => t.parentElement && t.parentElement.closest(".mdc-ui") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const s = t.data, offs = [];
      let flat = "";
      for (let i = 0; i < s.length; i++) if (!WS.test(s[i])) { offs.push(i); flat += s[i]; }
      if (!offs.length) continue;
      segs.push({ n: t, s: n, offs }); parts.push(flat); n += offs.length;
    }
    C.segs = segs; C.F = parts.join("");
  }
  function segAt(k) {   // the segment holding flat index k (binary search)
    const S = C.segs; let lo = 0, hi = S.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (k < S[m].s) hi = m - 1; else if (k >= S[m].s + S[m].offs.length) lo = m + 1; else return S[m]; }
    return null;
  }
  function flatPos(node, off) {   // a DOM boundary point -> flat index
    const S = C.segs;
    if (node.nodeType === 3) for (const g of S) if (g.n === node) { let c = 0; while (c < g.offs.length && g.offs[c] < off) c++; return g.s + c; }
    const r = document.createRange();
    try { r.setStart(node, off); r.collapse(true); } catch (_) { return C.F.length; }
    for (const g of S) { try { if (g.n !== node && r.comparePoint(g.n, 0) >= 0) return g.s; } catch (_) { } }   // the first text at or after the point
    return C.F.length;
  }
  const blockOf = node => { const e = node && (node.nodeType === 3 ? node.parentElement : node); const b = e && e.closest(BLK); return b && C.box.contains(b) ? b : null; };

  function commonSuf(a, b) { let i = 0; while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++; return i; }
  function commonPre(a, b) { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; }
  function find(c) {
    const F = C.F, q = strip(c.quote);
    if (!q) return null;
    let best = -1, bs = -1;
    for (let k = F.indexOf(q); k >= 0; k = F.indexOf(q, k + 1)) {
      const s = commonSuf(F.slice(Math.max(0, k - CTX), k), c.prefix || "") + commonPre(F.slice(k + q.length, k + q.length + CTX), c.suffix || "");
      if (s > bs) { bs = s; best = k; }
    }
    if (best >= 0) return { k: best, len: q.length, loose: false };
    if (c.block && q.length > 24) {   // a whole-block comment whose block was edited at the end: its opening still places it
      const h = q.slice(0, 24), k = F.indexOf(h);
      if (k >= 0) return { k, len: h.length, loose: true };
    }
    return null;
  }

  // ---------- highlight: wrap the anchored ranges in <mark>, one pass per text node ----------
  function mark(spans) {   // spans: [{k, len, cid}]
    const per = new Map();
    for (const sp of spans) {
      for (let k = sp.k; k < sp.k + sp.len;) {
        const g = segAt(k); if (!g) break;
        const a = k - g.s, b = Math.min(g.offs.length, sp.k + sp.len - g.s);
        if (!per.has(g)) per.set(g, []);
        per.get(g).push({ a: g.offs[a], b: g.offs[b - 1] + 1, cid: sp.cid });
        k = g.s + b;
      }
    }
    for (const [g, iv] of per) {
      const cuts = [...new Set(iv.flatMap(x => [x.a, x.b]))].sort((x, y) => y - x);
      let node = g.n; const pieces = [];
      for (const p of cuts) { if (p <= 0 || p >= node.data.length) continue; const r = node.splitText(p); pieces.unshift({ n: r }); }
      pieces.unshift({ n: node });
      let pos = 0;
      for (const pc of pieces) {
        const a = pos, b = pos + pc.n.data.length; pos = b;
        const ids = iv.filter(x => x.a < b && x.b > a).map(x => x.cid);
        if (!ids.length) continue;
        const m = document.createElement("mark"); m.className = "mdc-hl"; m.dataset.cids = [...new Set(ids)].join(" ");
        pc.n.parentNode.insertBefore(m, pc.n); m.appendChild(pc.n);
      }
    }
  }

  // ---------- render ----------
  const who = w => w === "me" || !w ? { me: true } : (window.App && App.agent ? App.agent(w) : { id: w, name: w });
  const nameOf = w => { const a = who(w); return a.me ? L("我", "Me") : (window.App && App.aname ? App.aname(a) : a.name || w); };
  const avOf = w => { try { return window.App && App.av ? App.av(w === "me" || !w ? "me" : who(w), "mdc-av") : ""; } catch (_) { return ""; } };
  const ago = t => { try { return window.App && App.ago ? App.ago(t) : String(t || "").slice(5, 16).replace("T", " "); } catch (_) { return ""; } };
  const msg = m => `<div class="mdc-m"><div class="mdc-h">${avOf(m.who)}<b>${esc(nameOf(m.who))}</b><time title="${esc(m.t)}">${esc(ago(m.t))}</time></div><div class="mdc-t">${esc(m.text).replace(/\n/g, "<br>")}</div></div>`;
  const form = (send, ph) => `<div class="mdc-form"><textarea rows="2" placeholder="${esc(ph)}" aria-label="${esc(ph)}"></textarea><div class="mdc-fb"><span class="mdc-kh">${L("⌘↩ 发送", "⌘↩ to send")}</span><button type="button" data-mdc="cancel">${L("取消", "Cancel")}</button><button type="button" class="mdc-pri" data-mdc="${send}">${send === "send" ? L("评论", "Comment") : L("回复", "Reply")}</button></div></div>`;

  function card(c, a, opt) {
    const tags = [];
    if (c.file && c.file !== C.path) tags.push(`<span class="mdc-tag">${esc(L("写于 ", "on ") + (verOf(c.file) || c.file.replace(/^.*\//, "")))}</span>`);
    if (a && a.loose) tags.push(`<span class="mdc-tag">${L("段落有改动", "block edited")}</span>`);
    const n = 1 + (c.replies || []).length;
    if (c.resolved && !C.open.has(c.id))
      return `<div class="mdc-card mdc-ui is-res is-fold" data-cid="${esc(c.id)}"><button type="button" class="mdc-fold" data-mdc="unfold" aria-expanded="false"><span class="mdc-ok">✓</span>${L("已解决", "Resolved")} · ${esc(short(c.text, 18))}${n > 1 ? ` · ${n}${L(" 条", "")}` : ""}</button></div>`;
    const acts = c.resolved
      ? `<button type="button" data-mdc="reopen">${L("重新打开", "Reopen")}</button><button type="button" data-mdc="fold">${L("收起", "Collapse")}</button>`
      : `<button type="button" data-mdc="reply">${L("回复", "Reply")}</button><button type="button" data-mdc="resolve">${L("解决", "Resolve")}</button>`;
    return `<div class="mdc-card mdc-ui${c.resolved ? " is-res" : ""}${opt && opt.lost ? " is-lost" : ""}" data-cid="${esc(c.id)}">
      ${opt && opt.quote ? `<div class="mdc-q">「${esc(short(c.quote, 90))}」</div>` : ""}${tags.length ? `<div class="mdc-tags">${tags.join("")}</div>` : ""}
      ${[c, ...(c.replies || [])].map(msg).join("")}
      ${C.reply === c.id ? form("send-reply", L("回复…", "Reply…")) : `<div class="mdc-acts">${acts}</div>`}</div>`;
  }
  const draftCard = d => `<div class="mdc-card mdc-new mdc-ui"><div class="mdc-q">「${esc(short(d.quote, 90))}」</div>${form("send", L("写评论…", "Write a comment…"))}</div>`;

  /* what scrolls: the viewer's / the desk note's own box, or the page (a note on a phone) */
  function scroller() {
    for (let e = C.sc; e && e !== document.body; e = e.parentElement) if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1) return e;
    return C.sc;
  }
  /* cards come and go between the lines now, so a re-render (a reply arriving, a card folding) keeps the line you are reading where it is */
  const ownBlocks = () => [...C.box.querySelectorAll(BLK)].filter(b => !b.closest(".mdc-ui"));
  function holdPlace() {
    const S = scroller(), y = S.scrollTop, x = [...C.box.querySelectorAll("table")].map(t => t.scrollLeft);
    let i = -1, was = 0;
    if (y > 0) { const t0 = S.getBoundingClientRect().top + 60, B = ownBlocks(); i = B.findIndex(b => b.getBoundingClientRect().bottom > t0); if (i >= 0) was = B[i].getBoundingClientRect().top; }
    return () => {
      C.box.querySelectorAll("table").forEach((t, k) => { if (x[k]) t.scrollLeft = x[k]; });
      S.scrollTop = y;
      const b = i >= 0 && ownBlocks()[i], d = b ? b.getBoundingClientRect().top - was : 0;
      if (Math.abs(d) >= 1) S.scrollTop += d;
    };
  }

  function render() {
    if (!C) return;
    const { box } = C, back = holdPlace(), act = document.activeElement, actCid = act && act.closest && act.closest(".mdc-card") ? (act.closest(".mdc-card").dataset.cid || "new") : null;
    box.innerHTML = C.base;
    C.wide = isWide(); box.classList.toggle("mdc-wide", C.wide);
    index();
    const list = (C.data && C.data.comments) || [];
    const placed = [], lost = [];
    for (const c of list) { const a = find(c); if (a) placed.push({ c, a, b: blockOf(segAt(a.k).n) }); else lost.push(c); }
    if (C.draft) { const a = find(C.draft); C.draft.at = a ? { a, b: blockOf(segAt(a.k).n) } : null; }
    mark(placed.filter(p => !p.c.resolved).map(p => ({ k: p.a.k, len: p.a.len, cid: p.c.id })));
    // groups by block, in document order (a block that is gone falls back to the top-level element)
    const groups = new Map();
    const host = b => b || box.firstElementChild;
    for (const p of placed.sort((x, y) => x.a.k - y.a.k)) { const b = host(p.b); if (!groups.has(b)) groups.set(b, []); groups.get(b).push(card(p.c, p.a, { quote: !p.c.block || (!C.wide && b.tagName === "TR") })); }
    if (C.draft && C.draft.at) { const b = host(C.draft.at.b); if (!groups.has(b)) groups.set(b, []); groups.get(b).push(draftCard(C.draft)); }
    // document order: a draft on a block with no comments yet was added to the Map last, and the rail stacked it under every
    // existing card ("the second round's composer lands after the first round's last comment", t-notes)
    const ordered = [...groups].sort(([a], [b]) => a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    C.jumps = placed.filter(p => !p.c.resolved).map(p => ({ id: p.c.id, at: whereOf(p) }));   // in document order (sorted above)
    // top bar + 「原文已改」
    const open = list.filter(c => !c.resolved).length, res = list.length - open, hint = !list.length || !C.jumps.length || !touchQ.matches;
    const bar = document.createElement("div"); bar.className = "mdc-bar mdc-ui" + (C.jumps.length ? " has-nav" : "") + (list.length ? "" : " is-empty");
    const resT = res ? L(`已解决 ${res}`, `${res} resolved`) : "", how = `<span class="mdc-hint">${touchQ.matches ? L("选中文字，或点一下段落再点 💬", "Select text, or tap a paragraph then 💬") : L("选中文字，或点段落右侧的 💬", "Select text, or use the 💬 beside a paragraph")}</span>`;
    if (!list.length) bar.innerHTML = `<span class="mdc-hint">${touchQ.matches ? L("💬 选中文字，或点段落再点 💬，就能评论", "💬 Select text, or tap a paragraph, to comment") : L("💬 选中文字，或点段落右侧的 💬，就能评论", "💬 Select text, or use the 💬 beside a paragraph, to comment")}</span>`;   // r-improve-1210 P4: one quiet line
    else bar.innerHTML = `<span class="mdc-sum">💬 ${L(`${open} 条评论`, `${open} open`)}${resT && `<span class="mdc-res"> · ${resT}</span>`}</span>` + (C.jumps.length ? navHTML() : "") + (hint ? how : "");
    const top = [bar];
    if (!hint) { const h = document.createElement("div"); h.className = "mdc-how mdc-ui"; h.innerHTML = (resT && `${resT} · `) + how; top.push(h); }   // a phone: on its own line, it scrolls away while the bar stays
    if (lost.length) {
      const l = document.createElement("div"); l.className = "mdc-lost mdc-ui";
      l.innerHTML = `<div class="mdc-lh">${L(`原文已改 · ${lost.length} 条找不到原句`, `Text changed · ${lost.length} comment${lost.length > 1 ? "s" : ""} lost their passage`)}</div>${lost.map(c => card(c, null, { quote: true, lost: true })).join("")}`; top.push(l);
    }
    box.prepend(...top);
    if (C.wide) {
      const rail = document.createElement("div"); rail.className = "mdc-rail mdc-ui";
      for (const [b, cards] of ordered) { const g = document.createElement("div"); g.className = "mdc-grp"; g.innerHTML = cards.join(""); g._b = b; rail.appendChild(g); }
      box.appendChild(rail);
    } else {
      const hosts = new Map();
      for (const [b, cards] of ordered) {
        const h = b.closest("tr") || b;
        let u = hosts.get(h);
        if (!u) {
          u = document.createElement("div"); u.className = "mdc-under mdc-ui"; hosts.set(h, u);
          if (h.tagName === "TR") {   // our own row: .mdc-ui keeps it out of the text index, so no anchor moves
            const row = document.createElement("tr"), td = row.insertCell(); row.className = "mdc-row mdc-ui"; td.colSpan = Math.max(1, h.cells.length);
            td.appendChild(u); h.after(row);
          } else if (h.tagName === "LI") { const sub = h.querySelector(":scope > ul, :scope > ol"); if (sub) h.insertBefore(u, sub); else h.appendChild(u); }
          else h.after(u);
        }
        u.insertAdjacentHTML("beforeend", cards.join(""));
      }
    }
    const bb = document.createElement("button"); bb.type = "button"; bb.className = "mdc-bb mdc-ui"; bb.hidden = true; bb.dataset.mdc = "block";
    bb.setAttribute("aria-label", L("评论这一段", "Comment on this block")); bb.textContent = "💬";
    const fab = document.createElement("button"); fab.type = "button"; fab.className = "mdc-fab mdc-ui"; fab.hidden = true; fab.dataset.mdc = "sel";
    fab.textContent = L("💬 评论", "💬 Comment");
    fab.addEventListener("mousedown", e => e.preventDefault());   // keep the selection
    box.append(bb, fab);
    index();   // marks split text nodes: map the selection side to the nodes now in the page (same flat text)
    holdNav();
    layout();
    back();
    // focus back where you were typing (a draft or reply form survives a re-render)
    const ta = C.draft ? box.querySelector(".mdc-new textarea") : C.reply ? box.querySelector(`.mdc-card[data-cid="${CSS.escape(C.reply)}"] textarea`) : null;
    if (ta && (actCid || C.focusNext)) { C.focusNext = false; try { ta.focus({ preventScroll: true }); } catch (_) { } ta.closest(".mdc-card").scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  }

  // ---------- r-improve-1205 P2: from comment to comment. It only scrolls: nothing is marked, sent or stored. ----------
  /* where a comment is, in a few words: the first cell of its table row (0:15), else the start of its quote */
  function whereOf(p) {
    const tr = p.b && p.b.closest("tr"), one = tr && tr.cells[0] ? tr.cells[0].textContent.trim() : "";
    return one ? L(`${short(one, 10)} 那行`, `row ${short(one, 12)}`) : `「${short(p.c.quote, en() ? 14 : 8)}」`;
  }
  /* C.nav = { id, i }: the comment you are at and its place in the list; when it gets resolved, i is the one that took its place */
  function navAt() {
    const J = C.jumps, n = C.nav, k = n ? J.findIndex(j => j.id === n.id) : -1;
    return { k, main: k >= 0 ? k : n ? Math.min(n.i, J.length - 1) : 0, prev: k >= 0 ? k - 1 : n ? Math.min(n.i, J.length) - 1 : -1, next: k >= 0 ? k + 1 : n ? n.i : 0 };
  }
  const stepText = k => `${k + 1} / ${C.jumps.length} · ${esc(C.jumps[k].at)}`, firstText = () => `↓ ${L("第一条", "First")} · ${esc(C.jumps[0].at)}`;
  function navHTML() {
    const J = C.jumps, a = navAt(), at = esc(J[a.main].at);
    const txt = a.k >= 0 ? stepText(a.k) : J.length === 1 ? `↓ ${L("去看", "Go to")} · ${at}` : a.main === 0 ? firstText() : `↓ ${L(`第 ${a.main + 1} 条`, `No. ${a.main + 1}`)} · ${at}`;
    const arrow = (k, to, ch, zh, e) => `<button type="button" class="mdc-ar" data-nomo data-mdc="${k}" aria-disabled="${to < 0 || to >= J.length}" aria-label="${L(zh, e)}" title="${L(zh, e)}">${ch}</button>`;
    return `<span class="mdc-nav"><button type="button" class="mdc-jump" data-nomo data-mdc="jump">${txt}</button>${J.length > 1 ? arrow("prev", a.prev, "↑", "上一条评论", "Previous comment") + arrow("next", a.next, "↓", "下一条评论", "Next comment") : ""}</span>`;
  }
  function syncNav() {   // in place, so the button under your finger (and the focus) stays the same one
    const nav = C.box.querySelector(":scope > .mdc-bar .mdc-nav"); if (!nav || !C.jumps.length) return;
    const t = document.createElement("div"); t.innerHTML = navHTML();
    const a = [...nav.children], b = [...t.firstElementChild.children];
    a.forEach((x, i) => { if (x.innerHTML !== b[i].innerHTML) x.innerHTML = b[i].innerHTML; if (b[i].hasAttribute("aria-disabled")) x.setAttribute("aria-disabled", b[i].getAttribute("aria-disabled")); });
  }
  /* The label is as wide as its longest text, so ↑ ↓ stay under a still mouse while it changes. They used to slide: past half a button (14px)
     the next click missed, and the mouse "entered" the bar, which put out the passage just lit. It can still shrink in a narrow bar. */
  function holdNav() {
    const b = C.box.querySelector(":scope > .mdc-bar .mdc-jump"); if (!b || C.jumps.length < 2) return;
    const t = b.cloneNode(false); t.style.cssText = "position:absolute;visibility:hidden;width:max-content;height:auto"; t.removeAttribute("data-mdc");
    t.innerHTML = [firstText(), ...C.jumps.map((_, k) => stepText(k))].map(x => `<span style="display:block">${x}</span>`).join("");
    b.after(t); const w = t.offsetWidth; t.remove(); if (w) b.style.width = w + 1 + "px";
  }
  function navTo(id) { const i = C.jumps.findIndex(j => j.id === id); if (i >= 0) { C.nav = { id, i }; syncNav(); } }   // you tapped a mark or a card: go on from there
  let flT = 0;
  function go(i) {
    const j = C.jumps[i]; if (!j) return;
    navTo(j.id);
    const mine = m => m.dataset.cids.split(" ").includes(j.id), m = [...C.box.querySelectorAll(".mdc-hl")].find(mine); if (!m) return;
    const cd = C.box.querySelector(`.mdc-card[data-cid="${CSS.escape(j.id)}"]`), row = m.closest("tr"), tb = m.closest("table");
    if (tb && tb.scrollWidth > tb.clientWidth + 1) {   // a wide table: bring the passage in from the side first
      const a = tb.getBoundingClientRect(), b = m.getBoundingClientRect();
      if (b.left < a.left + 8 || b.right > a.right - 8) tb.scrollLeft += b.left - a.left - Math.max(16, (a.width - b.width) / 2);
    }
    const S = scroller(), sr = S.getBoundingClientRect(), bar = C.box.querySelector(":scope > .mdc-bar"), tab = document.getElementById("tabbar"), tr = tab && !C.sc.closest("#lb") ? tab.getBoundingClientRect() : null;
    const up = sr.top + (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight + 18, down = Math.min(sr.bottom, innerHeight, tr && tr.height ? tr.top : 1e9) - 16;
    const mt = m.getBoundingClientRect().top, rt = row ? row.getBoundingClientRect().top : mt, from = mt - rt < (down - up) / 2 ? rt : mt;   // the whole row, unless it is taller than half the view
    let dy = from - up;
    if (cd) { const c = cd.getBoundingClientRect(); if (c.bottom - dy > down) dy = Math.min(c.bottom - down, c.top - up); }   // and its card, from its top when it is taller than the view
    const rm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    S.scrollTo({ top: S.scrollTop + dy, behavior: rm ? "auto" : "smooth" });
    hot([j.id]);
    clearTimeout(flT); C.box.querySelectorAll(".mdc-fl").forEach(x => x.classList.remove("mdc-fl")); void C.box.offsetWidth;
    [cd, ...[...C.box.querySelectorAll(".mdc-hl")].filter(mine)].forEach(x => x && x.classList.add("mdc-fl"));
    flT = setTimeout(() => document.querySelectorAll(".mdc-fl").forEach(x => x.classList.remove("mdc-fl")), 1700);
  }

  // narrow: the cards in a table are as wide as the part of the table you see (they stay put when it scrolls sideways)
  function rowWidths() {
    const us = [...C.box.querySelectorAll(".mdc-row .mdc-under")], w = us.map(u => (u.closest(".tbl") || u.closest("table")).clientWidth);
    us.forEach((u, i) => { u.style.width = w[i] + "px"; });
  }
  // margin cards level with their block; pushed down when they would overlap the one above
  function layout() {
    if (!C) return;
    if (!C.wide) { rowWidths(); return; }
    const rail = C.box.querySelector(":scope > .mdc-rail"); if (!rail) return;
    const br = C.box.getBoundingClientRect(), gs = [...rail.children], GAP = 10, z = br.width / C.box.offsetWidth || 1;   // z: the viewer is still growing into place when this first runs (the cards sat up to 40px too high)
    const want = gs.map((g, i) => g._b && g._b.isConnected ? (g._b.getBoundingClientRect().top - br.top) / z : null), h = gs.map(g => g.offsetHeight), y = [];
    let y0 = 0;
    gs.forEach((g, i) => { y[i] = Math.max(want[i] == null ? y0 : want[i], y0); y0 = y[i] + h[i] + GAP; });
    // the group you are typing in (a new comment or a reply) sits level with its passage; the cards above it move up to make room
    const act = gs.findIndex(g => g.querySelector(".mdc-new, .mdc-form"));
    if (act >= 0 && want[act] != null && y[act] > want[act]) {
      y[act] = want[act];
      for (let i = act - 1; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] - h[i] - GAP);
      y0 = 0;
      gs.forEach((g, i) => { y[i] = Math.max(y[i], y0); y0 = y[i] + h[i] + GAP; });   // never above the top or overlapping (the top wins when room runs out)
    }
    gs.forEach((g, i) => { g.style.top = y[i] + "px"; });
    C.box.style.minHeight = y0 > 0 ? y0 + 40 + "px" : "";
  }

  // ---------- selection -> 💬 评论 ----------
  /* the selected words without the comment cards that sit between the lines */
  function ownText(r, text) {
    const f = r.cloneContents(); if (!f.querySelector(".mdc-ui")) return text;
    f.querySelectorAll(".mdc-ui").forEach(x => x.remove());
    f.querySelectorAll("td, th, br, " + BLK).forEach(x => x.after(" "));
    return f.textContent.replace(/\s+/g, " ");
  }
  let selT = 0, hideT = 0;
  document.addEventListener("selectionchange", () => {
    if (!C) return;
    clearTimeout(selT); selT = setTimeout(onSel, 140);
  });
  function onSel() {
    if (!C || !C.box.isConnected) return;
    const fab = C.box.querySelector(":scope > .mdc-fab"); if (!fab) return;
    const s = getSelection();
    const r = s && s.rangeCount ? s.getRangeAt(0) : null;
    const inside = r && !r.collapsed && C.box.contains(r.commonAncestorContainer) && !(r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement).closest(".mdc-ui");
    const text = inside ? s.toString() : "";
    if (!inside || !strip(text)) { clearTimeout(hideT); hideT = setTimeout(() => { if (C && fab.isConnected) fab.hidden = true; }, 400); return; }
    clearTimeout(hideT);
    const k = flatPos(r.startContainer, r.startOffset), e = flatPos(r.endContainer, r.endOffset);
    if (e <= k) return;
    const quote = ownText(r, text).trim().slice(0, 600);
    C.sel = { quote, prefix: C.F.slice(Math.max(0, k - CTX), k), suffix: C.F.slice(e, e + CTX), block: false };
    const rects = r.getClientRects(), last = rects[rects.length - 1] || r.getBoundingClientRect(), br = C.box.getBoundingClientRect();
    fab.hidden = false;
    const x = Math.min(Math.max(8, last.right - br.left - fab.offsetWidth / 2), C.box.clientWidth - fab.offsetWidth - 8);
    fab.style.left = x + "px"; fab.style.top = (last.bottom - br.top + (touchQ.matches ? 14 : 6)) + "px";   // under the selection (iOS puts its own menu above)
  }

  // ---------- block 💬 (hover on desktop, tap on a phone) ----------
  let bbFor = null;
  function showBB(b) {
    const bb = C && C.box.querySelector(":scope > .mdc-bb"); if (!bb || !b) return;
    bbFor = b; bb.hidden = false;
    const br = C.box.getBoundingClientRect(), r = b.getBoundingClientRect();
    const textRight = C.wide ? (C.box.querySelector(":scope > .mdc-rail") || C.box).getBoundingClientRect().left - br.left - 4 : C.box.clientWidth - 30;
    bb.style.left = Math.min(textRight - 26, C.box.clientWidth - 30) + "px";
    bb.style.top = (r.top - br.top + Math.min(r.height / 2, 14) - 13) + "px";
  }
  function hideBB() { const bb = C && C.box.querySelector(":scope > .mdc-bb"); if (bb && !touchQ.matches) bb.hidden = true; }
  function onOver(e) {
    if (!C || touchQ.matches) return;
    const t = e.target;
    if (t.closest(".mdc-bb")) return;
    const card = t.closest(".mdc-card[data-cid]"), hl = t.closest(".mdc-hl");
    hot(card ? [card.dataset.cid] : hl ? hl.dataset.cids.split(" ") : []);
    if (t.closest(".mdc-ui")) return;
    const b = blockOf(t); if (b) showBB(b); else hideBB();
  }
  function hot(ids) {
    C.box.querySelectorAll(".mdc-on").forEach(x => x.classList.remove("mdc-on"));
    for (const id of ids) {
      C.box.querySelectorAll(`.mdc-card[data-cid="${CSS.escape(id)}"]`).forEach(x => x.classList.add("mdc-on"));
      C.box.querySelectorAll(".mdc-hl").forEach(m => { if (m.dataset.cids.split(" ").includes(id)) m.classList.add("mdc-on"); });
    }
  }
  function blockText(b) {   // a list item's own text (not its nested list)
    const c = b.cloneNode(true); c.querySelectorAll("ul, ol, .mdc-ui").forEach(x => x.remove());
    return c.textContent.replace(/\s+/g, " ").trim();
  }
  function draftFromBlock(b) {
    const t = blockText(b); if (!strip(t)) return;
    const q = t.slice(0, 160), w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    let first = null; for (let n = w.nextNode(); n; n = w.nextNode()) if (strip(n.data) && !n.parentElement.closest(".mdc-ui")) { first = n; break; }
    const k = first ? flatPos(first, 0) : 0, e = k + strip(q).length;
    startDraft({ quote: q, prefix: C.F.slice(Math.max(0, k - CTX), k), suffix: C.F.slice(e, e + CTX), block: true });
  }
  function startDraft(d) { C.draft = d; C.reply = null; C.focusNext = true; render(); try { getSelection().removeAllRanges(); } catch (_) { } }

  // ---------- clicks ----------
  function onClick(e) {
    if (!C) return;
    const btn = e.target.closest("[data-mdc]");
    if (!btn) {
      const hl = e.target.closest(".mdc-hl");
      if (hl) { const id = hl.dataset.cids.split(" ")[0]; navTo(id); const cd = C.box.querySelector(`.mdc-card[data-cid="${CSS.escape(id)}"]`); hot(hl.dataset.cids.split(" ")); if (cd) cd.scrollIntoView({ block: "nearest", behavior: "smooth" }); return; }
      const cd = e.target.closest(".mdc-card[data-cid]"); if (cd) { hot([cd.dataset.cid]); navTo(cd.dataset.cid); return; }
      if (touchQ.matches && !e.target.closest("a, .mdc-ui") && getSelection().isCollapsed) { const b = blockOf(e.target); if (b) showBB(b); }
      return;
    }
    e.preventDefault(); e.stopPropagation();
    const k = btn.dataset.mdc, cd = btn.closest(".mdc-card"), cid = cd && cd.dataset.cid;
    if (k === "jump" || k === "prev" || k === "next") { if (btn.getAttribute("aria-disabled") !== "true") { const a = navAt(); go(k === "jump" ? a.main : a[k]); } return; }
    if (k === "sel") { if (C.sel) startDraft(C.sel); btn.hidden = true; return; }
    if (k === "block") { if (bbFor && bbFor.isConnected) draftFromBlock(bbFor); return; }
    if (k === "cancel") { if (cd && cd.classList.contains("mdc-new")) C.draft = null; else C.reply = null; render(); return; }
    if (k === "unfold") { C.open.add(cid); render(); return; }
    if (k === "fold") { C.open.delete(cid); render(); return; }
    if (k === "reply") { C.reply = cid; C.draft = null; C.focusNext = true; render(); return; }
    if (k === "resolve" || k === "reopen") { if (k === "reopen") C.open.add(cid); else C.open.delete(cid); return post({ op: k, cid }, btn); }
    if (k === "send" || k === "send-reply") {
      const ta = cd.querySelector("textarea"), text = ta.value.trim();
      if (!text) { ta.focus(); return; }
      if (k === "send") return post({ op: "add", text, quote: C.draft.quote, prefix: C.draft.prefix, suffix: C.draft.suffix, block: !!C.draft.block }, btn, () => { C.draft = null; });
      return post({ op: "reply", cid, text }, btn, () => { C.reply = null; });
    }
  }
  function onKey(e) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && e.target.matches(".mdc-ui textarea")) {
      e.preventDefault(); const b = e.target.closest(".mdc-card").querySelector(".mdc-pri"); if (b) b.click();
    }
  }
  function post(body, btn, ok) {
    const c0 = C; btn.disabled = true;
    const send = window.App && App.api ? App.api("md_comment", Object.assign({ path: c0.path }, body))
      : fetch("/api/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ kind: "md_comment", path: c0.path }, body)) }).then(r => r.json());
    return Promise.resolve(send).then(() => {
      if (C !== c0) return;
      if (ok) ok();
      if (body.op === "add" || body.op === "reply") toastOK(body.op);
      return load(true);
    }).catch(() => { if (btn.isConnected) btn.disabled = false; });
  }
  function toastOK(op) {
    if (!(window.App && App.toast)) return;
    const m = C.path.match(/^work\/([^/]+)\//);
    App.toast(m ? L(`已${op === "add" ? "评论" : "回复"}，已转到卡片 ${m[1]}`, `${op === "add" ? "Comment" : "Reply"} sent to card ${m[1]}`) : L("已发给管家", "Sent to the steward"));
  }
  /* viewer.js: Esc inside a comment box closes that box, not the viewer */
  function cancel(el) {
    if (!C || !el || !C.box.contains(el)) return false;
    const cd = el.closest(".mdc-card"); if (!cd) return false;
    if (cd.classList.contains("mdc-new")) C.draft = null; else C.reply = null;
    render(); try { C.sc.focus({ preventScroll: true }); } catch (_) { }
    return true;
  }

  window.MDC = { mount, unmount, cancel, _find: c => C && (index(), find(c)), _state: () => C };
})();
