/* t-improve-merge batch 8: comments on a script, and the 笔记 page.
 *  - narrow: the comments on a table row sit in a row of their own right under it, as wide as what you see (r-improve-1205 P1)
 *  - 「N 条评论 · ↓ 第一条 · 0:24 那行 · ↑ ↓」 goes from open comment to open comment, the bar stays; it marks and sends nothing (r-improve-1205 P2)
 *  - a file without comments: one quiet line (r-improve-1210 P4)
 *  - 笔记, desk: a note is on show at once, at its title, no caret; a tapped one takes the caret after its title (r-improve-1205 P4, 1206 P2)
 *  - search rows show the matching line, the words marked, how many (r-improve-1210 P1); the comment view has the editor's • (r-improve-1208 P5)
 *  - desk: the text fades at the edges it scrolls under, in the detail and in a note; jumps stop below the fade (r-improve-1209 P2)
 *  - opening, searching, scrolling, commenting mode and leaving write nothing: every file in local/notes and md_comments keeps its bytes and mtime
 *  - what you type survives a poll, an input method, a slow server, and ＋ pressed while another note loads
 *   node tests/e2e/drive.js run tests/e2e/journeys/notesmd.js --out <dir> [--views desk,phone] [--engines chromium,webkit]
 * Own card, files and notes per run and view, removed again at the end. */
const fs = require("fs"), path = require("path"), RUN = Date.now().toString(36); let mine = [];
const tree = d => { const o = {}; (function w(x) { let l = []; try { l = fs.readdirSync(x, { withFileTypes: true }); } catch (_) { } for (const e of l) { const f = path.join(x, e.name); if (e.isDirectory()) w(f); else if (e.name !== ".lock" && !e.name.endsWith(".tmp")) o[path.relative(d, f)] = fs.statSync(f, { bigint: true }).mtimeNs + "|" + fs.readFileSync(f).toString("base64"); } })(d); return o; };
const diff = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]);
module.exports = {
  views: ["desk", "phone"],
  hash: () => "",
  cleanup({ SCRATCH }) { for (const f of mine) try { fs.rmSync(path.join(SCRATCH, f), { recursive: true }); } catch (_) { } mine = []; },
  async run(c) {
    const p = c.p, phone = c.view === "phone", K = c.engine[0] + c.view[0] + RUN, id = "fx-md-" + K, dir = `work/${id}`, errs = []; p.on("pageerror", e => errs.push(String(e).split("\n")[0]));
    const ev = (f, a) => p.evaluate(f, a), ND = path.join(c.SCRATCH, "local", "notes"), store = () => ({ ...tree(ND), ...tree(path.join(c.SCRATCH, "md_comments")) });
    const act = b => fetch(c.BASE + "/api/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then(r => r.json());
    const boot = async lang => { await ev(l => localStorage.setItem("rt.lang", JSON.stringify(l)), lang); await p.goto(c.BASE + "/", { waitUntil: "load" });
      await p.waitForFunction(() => window.App && App.ST && App.ST.meta && !document.getElementById("ut-splash"), null, { timeout: 20000 });
      /* every POST the page makes is counted, and can be made slow or fail */
      await ev(() => { const f = window.fetch; window.__posts = []; window.__slow = {}; window.fetch = async (u, o) => { u = String(u); const post = o && o.method === "POST"; if (post && /notes|md_comment/.test(u + (o.body || ""))) __posts.push(u + " " + o.body);
        const s = post ? __slow.post : /\/api\/note\?/.test(u) ? __slow.get : 0; if (s) await new Promise(r => setTimeout(r, s)); if (post && __slow.fail && /\/api\/notes/.test(u)) throw new TypeError("offline"); return f(u, o); }; });
      await c.sleep(700); };

    // ---------- a script with a long table; two comments on one row, one further down, one on a list line, one resolved ----------
    fs.mkdirSync(path.join(c.SCRATCH, dir), { recursive: true }); mine.push(dir);
    const rows = Array.from({ length: 30 }, (_, i) => `| 0:${String((i + 1) * 2).padStart(2, "0")} | 镜头 ${i + 1}：木箱和小铲子，手把土拨平 | 第 ${i + 1} 句：先浇水，再盖一层干草。 | 自然光 |`).join("\n");
    const paras = Array.from({ length: 8 }, (_, i) => `第 ${i + 1} 段：土要松，盆底要有洞，水不要一次浇太多。`).join("\n\n");
    fs.writeFileSync(path.join(c.SCRATCH, dir, "long-v1.md"), `# 阳台种菜\n\n${paras}\n\n| 时间 | 画面 | 台词 | 备注 |\n|---|---|---|---|\n${rows}\n\n- 收尾一：下周再拍\n- 收尾二：换个盆\n\n最后一段：慢慢来。\n`);
    fs.writeFileSync(path.join(c.SCRATCH, dir, "short-v1.md"), "# 采购\n\n- 花盆\n- 营养土\n\n先去看看。\n");
    c.su("upsert-item", "--id", id, "--title", "阳台种菜 " + K, "--who", "writer", "--owner", "writer", "--category", "side", "--kind", "deliverable", "--stage", "review", "--draft", `# 说明\n\n${paras}\n\n## 第一部分\n\n${paras}\n\n## 第二部分\n\n${paras}\n\n## 第三部分\n\n${paras}`, "--label", "v1");
    c.su("reply", id, "writer", "两份文件", "--attach", `${dir}/long-v1.md`, "--attach", `${dir}/short-v1.md`);
    const say = async (quote, text) => (await act({ kind: "md_comment", op: "add", path: `${dir}/long-v1.md`, quote, prefix: "", suffix: "", text }));
    await say("镜头 6：木箱和小铲子", "拍近一点。"); await say("第 6 句：先浇水，再盖一层干草。", "这句改短。"); await say("第 14 句：先浇水", "换一个说法。"); await say("收尾一", "具体哪天？"); await say("最后一段", "这条解决了。");
    const list = async () => (await (await fetch(`${c.BASE}/api/md-comments?p=${encodeURIComponent(dir + "/long-v1.md")}`)).json()).comments;
    let cs = await list(); const by = t => cs.find(x => x.text === t).id, IDS = ["拍近一点。", "这句改短。", "换一个说法。", "具体哪天？"].map(by);
    await act({ kind: "md_comment", op: "resolve", path: `${dir}/long-v1.md`, cid: by("这条解决了。") }); cs = await list();
    c.check("sample: four open comments and one resolved", cs.length === 5 && cs.filter(x => x.resolved).length === 1, cs.map(x => !!x.resolved));
    const openDoc = async name => { await ev(i => App.openItem(i), id); await c.until(() => ev(n => !!document.querySelector(`#drawer .atts a[href$="/${n}"]`), name), 8000); await c.sleep(500);
      await ev(n => [...document.querySelectorAll(`#drawer .atts a[href$="/${n}"]`)].pop().click(), name); return c.until(() => ev(() => !!(window.MDC && MDC._state() && MDC._state().data && document.querySelector("#lb .mdc-bar"))), 8000); };
    const shut = async () => { await p.keyboard.press("Escape"); await c.until(() => ev(() => !document.querySelector("#lb.on")), 4000); await c.sleep(300); };
    const at = () => ev(() => { const S = document.querySelector("#lb .lb-doc"), b = document.querySelector("#lb .mdc-bar"), sr = S.getBoundingClientRect(), br = b.getBoundingClientRect(), on = [...document.querySelectorAll("#lb .mdc-hl.mdc-on")], card = document.querySelector("#lb .mdc-card.mdc-on");
      const vis = e => { const r = e.getBoundingClientRect(); return r.top >= br.bottom - 1 && r.bottom <= sr.bottom + 1; }; return { txt: (document.querySelector(".mdc-jump") || {}).textContent, stuck: Math.abs(br.top - sr.top) < 12, y: Math.round(S.scrollTop), ax: [...document.querySelectorAll("#lb .mdc-ar")].map(x => +x.getBoundingClientRect().x.toFixed(1)).join(), ids: on.map(m => m.dataset.cids), mark: !!on[0] && vis(on[0]), card: !!card && vis(card), box: card && [card.getBoundingClientRect().top - br.bottom, sr.bottom - card.getBoundingClientRect().bottom].map(Math.round), cid: card && card.dataset.cid, prev: (document.querySelector('.mdc-ar[data-mdc="prev"]') || { getAttribute() { } }).getAttribute("aria-disabled"), next: (document.querySelector('.mdc-ar[data-mdc="next"]') || { getAttribute() { } }).getAttribute("aria-disabled") }; });
    const still = async () => { let y = -1; await c.until(async () => { const n = await ev(() => document.querySelector("#lb .lb-doc").scrollTop); const ok = n === y; y = n; return ok; }, 5000, 180); };

    for (const lang of ["zh", "en"]) {
      const zh = lang === "zh"; await boot(lang);
      c.check(`${lang}: the short file opens`, await openDoc("short-v1.md"));
      const e = await ev(() => { const b = document.querySelector("#lb .mdc-bar"), h = b.querySelector(".mdc-hint"), r = h.getBoundingClientRect(), cs = getComputedStyle(b); return { t: b.textContent, border: cs.borderBottomWidth, lines: Math.round(r.height / parseFloat(getComputedStyle(h).lineHeight)), nav: !!b.querySelector(".mdc-nav"), wide: b.scrollWidth <= b.clientWidth + 1 }; });
      c.check(`${lang}: no comments yet = one line without a rule`, (zh ? /就能评论/ : /to comment/).test(e.t) && !/还没有|No comments/.test(e.t) && e.border === "0px" && e.lines === 1 && !e.nav && e.wide, e);
      if (zh) await c.shot("no-comments"); await shut();

      let s2 = null; const s0 = store(); await openDoc("long-v1.md"); await c.sleep(500);
      if (phone) {
        const g = await ev(ids => { const row = [...document.querySelectorAll("#lb tr")].find(r => /镜头 6：/.test(r.textContent)), n = row.nextElementSibling, t = row.closest("table"), tr = t.getBoundingClientRect(), k = [...n.querySelectorAll(".mdc-card")].map(x => x.dataset.cid), w = [...n.querySelectorAll(".mdc-card")].map(x => { const r = x.getBoundingClientRect(); return r.left >= tr.left - 1 && r.right <= tr.right + 1 && r.width > tr.width - 8; });
          return { own: n.classList.contains("mdc-row"), k, order: k.join() === ids.slice(0, 2).join(), fit: w.every(Boolean), gap: Math.round(n.getBoundingClientRect().top - row.getBoundingClientRect().bottom), next: /镜头 7：/.test(n.nextElementSibling.textContent), after: !document.querySelector("#lb table + .mdc-under, #lb .tbl + .mdc-under"), side: document.querySelector("#lb .lb-doc").scrollWidth <= document.querySelector("#lb .lb-doc").clientWidth + 1 }; }, IDS);
        c.check(`${lang}: both comments on the 0:12 row sit right under it, the next row follows`, g.own && g.order && g.fit && g.gap <= 1 && g.next && g.after && g.side, g);
      } else c.check(`${lang}: desk keeps the cards in the margin`, await ev(() => document.querySelectorAll("#lb .mdc-rail .mdc-card").length >= 4 && !document.querySelector("#lb .mdc-row")));
      let a = await at(); c.check(`${lang}: the bar counts the open ones and names the first`, a.txt === (zh ? "↓ 第一条 · 0:12 那行" : "↓ First · row 0:12") && a.prev === "true" && a.next === "false", a);
      const seen = [];
      for (let i = 0; i < 4; i++) { await c.tap(i ? '#lb .mdc-ar[data-mdc="next"]' : "#lb .mdc-jump"); await c.sleep(250); await still(); a = await at(); seen.push(a);
        c.check(`${lang}: comment ${i + 1} of 4: the passage lit and in view, its card too, the bar at the top`, a.ids.length === 1 && a.ids[0] === IDS[i] && a.mark && a.card && a.cid === IDS[i] && a.stuck && a.txt.startsWith(`${i + 1} / 4 · `), a); if (zh && i === 0) await c.shot("row-comments"); }
      c.check(`${lang}: at the last one ↓ rests and stays put`, a.next === "true" && await (async () => { await ev(() => document.querySelector('#lb .mdc-ar[data-mdc="next"]').click()); await c.sleep(300); return (await at()).y === a.y; })());
      await c.tap('#lb .mdc-ar[data-mdc="prev"]'); await c.sleep(250); await still(); a = await at(); c.check(`${lang}: ↑ goes back one`, a.ids[0] === IDS[2] && a.txt.startsWith("3 / 4"), a);
      /* the label's width depends on the fonts: on Linux the arrows slid from under the mouse, on a Mac by a few px less than it takes to notice */
      seen.push(a); c.check(`${lang}: ↑ ↓ stay where they are while the label changes`, new Set(seen.map(x => x.ax)).size === 1, seen.map(x => [x.txt, x.ax]));
      if (zh) await c.shot("jump");
      if (zh) c.check("before the reply below: nothing written by the jumps", !diff(s0, store()).length, diff(s0, store()));
      /* a reply arriving from elsewhere while you read: the line you look at keeps its place */
      if (zh) {
        const y0 = await ev(() => { const S = document.querySelector("#lb .lb-doc"); S.scrollTop += 120; const r = [...document.querySelectorAll("#lb tr")].find(x => /镜头 18：/.test(x.textContent)); return r.getBoundingClientRect().top; });
        c.su("md-comment-reply", `${dir}/long-v1.md`, IDS[1], "writer", "好的，" + "改短一点。".repeat(20)); await c.until(() => ev(() => /好的，改短/.test(document.querySelector("#lb .lb-doc").textContent)), 20000); await c.sleep(300);
        const y1 = await ev(() => [...document.querySelectorAll("#lb tr")].find(x => /镜头 18：/.test(x.textContent)).getBoundingClientRect().top);
        c.check("a reply that arrives above while you read moves nothing", Math.abs(y1 - y0) <= 2 && await ev(() => /好的，改短/.test(document.querySelector("#lb .lb-doc").textContent)), [y0, y1]); s2 = store();
      }
      const posts = await ev(() => __posts), d = s2 ? diff(s2, store()) : diff(s0, store());
      c.check(`${lang}: going from comment to comment sends and changes nothing`, !d.length && !posts.length, { posts, files: d });
      await shut();
    }

    // ---------- 笔记 ----------
    fs.mkdirSync(ND, { recursive: true });
    const now = Date.now(), put = (n, text, ago) => { const f = `${n}-${K.toLowerCase()}`; fs.writeFileSync(path.join(ND, f + ".md"), text); const t = (now - ago * 60000) / 1000; fs.utimesSync(path.join(ND, f + ".md"), t, t); mine.push(`local/notes/${f}.md`); return f; };
    /* text a careless round trip would change: trailing spaces, empty lines at the end, tabs, odd markers, a table, no title line */
    const long = put("fxl", `# 阳台计划 ${K}\n\n先列要买的。  \n\n## 器材\n\n- 花盆\n\t- 小的\n* 星号开头\n- [ ] 铲子\n- [x] 手套\n1) 第一\n\n| 甲 | 乙 |\n|---|---|\n| 1 | 2 |\n\n${Array.from({ length: 70 }, (_, i) => `第 ${i + 1} 行：隔天看一眼叶子。`).join("\n")}\n\n底下那袋营养土留给番茄，别用完。\n最后一行\n\n\n`, 1);
    const short = put("fxs", `# 小记 ${K}\n\n一句话。\n`, 5), bare = put("fxb", `没有标题行 ${K}\n第二行 \n`, 9), none = put("fxn", "# \n\n无题的内容\n", 12);
    const tap = async i => { await ev(x => document.querySelector(`.nt-r[data-nt="${x}"]`).scrollIntoView({ block: "center" }), i); return c.tap(`.nt-r[data-nt="${i}"]`); };
    const T = () => ev(() => { const pg = document.querySelector(".nt-pg"), ed = pg.querySelector(".nt-edit"), s = getSelection(), foc = document.activeElement === ed, w = pg.querySelector(".nt-w"), l = [...ed.querySelectorAll(".nl")]; let off = null, li = null;
      if (foc && s.rangeCount) { const r = s.getRangeAt(0); li = l.findIndex(x => x.contains(r.startContainer)); off = r.startContainer.nodeType === 3 ? r.startOffset : 0; }
      return { cur: pg.classList.contains("has-cur"), t: l[0] ? l[0].textContent : null, n: l.length, foc, li, off, y: w.scrollTop + (innerWidth < 761 ? document.querySelector("#page").scrollTop : 0), st: pg.querySelector(".nt-st").textContent, hint: getComputedStyle(pg.querySelector(".nt-none")).visibility, list: getComputedStyle(pg.querySelector(".nt-lc")).display !== "none" }; });
    const toNotes = async () => { if (!phone) await c.tap('#nav [data-go="notes"]'); else { await c.tap("#tabbar button[data-k=more]"); await c.sleep(500); await c.tap('#left [data-go="notes"]'); } await c.until(() => ev(() => !!document.querySelector(".nt-rows .nt-r")), 8000); await c.sleep(600); };
    const notesOnly = o => Object.fromEntries(Object.entries(o).filter(([k]) => k.includes(K.toLowerCase()) || k.includes(".trash")));
    for (const lang of ["zh", "en"]) {
      const zh = lang === "zh"; await boot(lang); await ev(() => localStorage.removeItem("rt.note")); const s0 = store();
      await toNotes(); let t = await T();
      if (phone) c.check(`${lang}: the phone starts at the list`, !t.cur && t.list, t);
      else c.check(`${lang}: the newest note is on show at its title, without a caret`, t.cur && t.t === `阳台计划 ${K}` && !t.foc && t.y === 0, t);
      if (zh && !phone) await c.shot("notes-open");
      await tap(short); await c.until(async () => (await T()).t === `小记 ${K}`, 5000); await tapBack();
      await tap(long); await c.until(async () => (await T()).t === `阳台计划 ${K}`, 5000); await c.sleep(300); t = await T();
      c.check(`${lang}: a tapped note opens at the top; desk: caret after the title, phone: no keyboard`, t.y === 0 && (phone ? !t.foc : t.foc && t.li === 0 && t.off === `阳台计划 ${K}`.length), t);
      if (!phone) {
        const fd = () => ev(() => { const w = document.querySelector(".nt-w"), cs = getComputedStyle(w); return [cs.getPropertyValue("--ft"), cs.getPropertyValue("--fb"), (cs.maskImage || cs.webkitMaskImage || "none") !== "none"].join(); });
        const f0 = await fd(); await ev(() => { document.querySelector(".nt-w").scrollTop = 400; }); await c.sleep(200); const f1 = await fd(); if (zh) await c.shot("notes-fade"); await ev(() => { const w = document.querySelector(".nt-w"); w.scrollTop = w.scrollHeight; }); await c.sleep(200); const f2 = await fd();
        c.check(`${lang}: the text fades only at an edge that hides some`, f0 === "0px,24px,true" && f1 === "24px,24px,true" && f2 === "24px,0px,true", [f0, f1, f2]); await ev(() => { document.querySelector(".nt-w").scrollTop = 300; });
      } else { await ev(() => { document.querySelector("#page").scrollTop = 500; }); await c.sleep(200); c.check(`${lang}: no fade on the phone`, await ev(() => { const cs = getComputedStyle(document.querySelector(".nt-w")); return (cs.maskImage || cs.webkitMaskImage || "none") === "none"; })); }
      const y0 = (await T()).y; await c.tap("[data-nt-more]"); await c.sleep(200); await c.tap("[data-nt-cmt]"); await c.until(() => ev(() => !!document.querySelector(".nt-docin .mdc-bar")), 6000); await c.sleep(500);
      const m = await ev(() => { const li = document.querySelector(".nt-docin ul > li"); return { dot: getComputedStyle(li, "::marker").content, bar: document.querySelector(".nt-docin .mdc-bar").textContent }; });
      c.check(`${lang}: the comment view: one quiet line${c.engine === "webkit" ? "" : " and the editor's dot"}`, (c.engine === "webkit" || /•/.test(m.dot)) && (zh ? /就能评论/ : /to comment/).test(m.bar), m); if (zh) await c.shot("notes-comments");
      await c.tap("[data-nt-done]"); await c.sleep(400); t = await T(); c.check(`${lang}: 完成 comes back to the place you left`, Math.abs(t.y - y0) <= 2, [y0, t.y]);
      await tapBack();

      const q = p.locator(".nt-q"); await q.fill("营养土 番茄"); await c.until(() => ev(() => !!document.querySelector(".nt-hit")), 5000);
      const h = await ev(i => { const r = document.querySelector(`.nt-r[data-nt="${i}"]`), f = r.querySelector(".nt-rf"), n = r.querySelector(".nt-n").getBoundingClientRect(), b = r.getBoundingClientRect(), k = r.querySelector(".nt-rf .nt-hit").getBoundingClientRect(), fr = f.getBoundingClientRect(); return { f: f.textContent, hits: [...r.querySelectorAll(".nt-hit")].map(x => x.textContent), n: r.querySelector(".nt-n").textContent, in: k.right <= fr.right + 1, right: b.right - n.right < 20 }; }, long);
      c.check(`${lang}: a search row shows the matching line, the words marked, how many at the right`, /底下那袋营养土留给番茄/.test(h.f) && h.hits.join() === "营养土,番茄" && h.n === (zh ? "2 处" : "2 matches") && h.in && h.right, h); if (zh) await c.shot("notes-search");
      await q.fill("<b>&amp;"); await c.sleep(700); await q.fill(K); await c.until(() => ev(() => document.querySelectorAll(".nt-rt .nt-hit").length >= 1), 5000);
      c.check(`${lang}: a word only in the title is marked there, the first line stays`, await ev(i => { const r = document.querySelector(`.nt-r[data-nt="${i}"]`); return !!r.querySelector("b .nt-hit") && r.querySelector(".nt-rf").textContent === "一句话。"; }, short));
      for (const n of [bare, none, short, long]) { await q.fill(""); await c.until(() => ev(x => !!document.querySelector(`.nt-r[data-nt="${x}"]`), n), 5000); await tap(n); await c.sleep(500); await ev(() => { document.querySelector(".nt-w").scrollTop = 9999; document.activeElement.blur(); }); await tapBack(); }
      await c.sleep(1000); if (phone) await c.tap("#tabbar button[data-k=home]"); else await c.tap('#nav [data-go="review"]'); await c.sleep(900);
      const posts = await ev(() => __posts), d = diff(s0, store()); c.check(`${lang}: opened, searched, scrolled, commented view, left: every note and comment has the same bytes and time, nothing was sent`, !d.length && !posts.length, { d, posts });
    }

    // ---------- typing while things happen ----------
    await toNotes(); const disk = n => fs.readFileSync(path.join(ND, n + ".md"), "utf8"), body0 = disk(short); const other = notesOnly(store()); delete other[short + ".md"];
    await tap(short); await c.until(async () => (await T()).t === `小记 ${K}`, 5000);
    const end = () => ev(() => { const ed = document.querySelector(".nt-edit"), l = ed.children[1]; ed.focus(); getSelection().collapse(l.firstChild, l.textContent.length); }); await end();
    /* a poll with a new list in the middle of a word, and another device writing another note */
    await p.keyboard.type("上"); fs.utimesSync(path.join(ND, none + ".md"), now / 1000 + 5, now / 1000 + 5); delete other[none + ".md"];
    await ev(() => { const d = Date.now; Date.now = () => d() + 40000; }); c.su("log", id, "writer", "记一笔"); await c.sleep(1500); await p.keyboard.type("午浇水"); await c.sleep(300);
    c.check("a poll while you type moves neither the caret nor the text", await ev(() => { const l = document.querySelector(".nt-edit").children[1], s = getSelection(); return l.textContent === "一句话。上午浇水" && s.anchorNode === l.firstChild && s.anchorOffset === l.textContent.length; }));
    /* an input method: letters under composition are not saved as text and not disturbed by a poll */
    const comp = async (steps, fin) => {
      if (c.engine === "chromium") { const s = await p.context().newCDPSession(p); for (const x of steps) { await s.send("Input.imeSetComposition", { text: x, selectionStart: x.length, selectionEnd: x.length }); await c.sleep(120); } return () => s.send("Input.insertText", { text: fin }); }
      await ev(x => { const ed = document.querySelector(".nt-edit"), n = getSelection().anchorNode, k = getSelection().anchorOffset; window.__c = { n, k, len: 0 }; ed.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
        for (const s of x) { n.replaceData(k, __c.len, s); __c.len = s.length; getSelection().collapse(n, k + s.length); ed.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertCompositionText", isComposing: true })); } }, steps);
      return () => ev(f => { const ed = document.querySelector(".nt-edit"); __c.n.replaceData(__c.k, __c.len, f); getSelection().collapse(__c.n, __c.k + f.length); ed.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: f })); ed.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromComposition" })); }, fin);
    };
    const done = await comp(["x", "xia", "xia wu"], "，下午晒"); await ev(() => { const d = Date.now; Date.now = () => d() + 40000; }); c.su("log", id, "writer", "再记一笔"); await c.sleep(1600);
    c.check("composing: the poll leaves the half-typed pinyin alone, and it is not on the disk", await ev(() => document.querySelector(".nt-edit").children[1].textContent === "一句话。上午浇水xia wu") && !/xia/.test(disk(short)), disk(short).slice(-30));
    await done(); await c.until(() => disk(short).includes("，下午晒"), 5000); await c.sleep(300);
    c.check("then the words land once; the rest of the note is the same, byte for byte", disk(short) === body0.replace("一句话。", "一句话。上午浇水，下午晒"), disk(short));

    /* a slow server: ＋ right after typing, and text typed into the new page while the first save is still on its way */
    await ev(() => { __slow.post = 1500; }); await end(); await p.keyboard.type("。甲"); await ev(() => { const b = document.querySelector(".nt-back"); if (innerWidth < 761) b.click(); document.querySelector(".nt-lbar .nt-new").click(); });
    await p.keyboard.type(`新页 ${K}`); const file = async txt => c.until(() => { const f = fs.readdirSync(ND).find(n => n.endsWith(".md") && fs.readFileSync(path.join(ND, n), "utf8").startsWith("# " + txt)); return f; }, 9000);
    const nf = await file(`新页 ${K}`); if (nf) mine.push("local/notes/" + nf); c.check("two notes saved at once on a slow server: both reach the disk", !!nf && /。甲/.test(disk(short)), [nf, disk(short).slice(-14)]);
    await ev(() => { __slow.post = 0; __slow.get = 1500; }); await c.sleep(1600);
    /* ＋ pressed while another note is still loading: the new page stays */
    if (phone) await c.tap(".nt-back"); await c.sleep(300); await tap(long); await c.sleep(200); await ev(() => document.querySelector(".nt-lbar .nt-new").click()); await p.keyboard.type(`晚到 ${K}`); await c.sleep(2200);
    c.check("a note that arrives late is not put over the page you are writing", (await T()).t === `晚到 ${K}`, await T()); const nf2 = await file(`晚到 ${K}`); if (nf2) mine.push("local/notes/" + nf2);
    /* the server is away for a moment and you go on to another note: the text is kept and sent when it is back */
    await ev(() => { __slow.get = 0; __slow.fail = true; }); await p.keyboard.type("再加一句"); await c.sleep(1100); if (phone) await c.tap(".nt-back"); await c.sleep(200); await tap(long); await c.until(async () => (await T()).t === `阳台计划 ${K}`, 5000);
    const lost = nf2 && !/再加一句/.test(fs.readFileSync(path.join(ND, nf2), "utf8")); await ev(() => { __slow.fail = false; const d = Date.now; Date.now = () => d() + 40000; }); c.su("log", id, "writer", "回来了");
    c.check("text the server could not take is sent once it is back, though you have left the note", lost && !!(await c.until(() => /再加一句/.test(fs.readFileSync(path.join(ND, nf2), "utf8")), 12000)));
    const d = diff(other, Object.fromEntries(Object.entries(notesOnly(store())).filter(([k]) => k in other))); c.check("no other note was touched, no conflict copies", !d.length && !Object.keys(store()).some(k => k.includes(".trash") && k.includes(K.toLowerCase())), d);

    // ---------- desk: the detail's fade, and a jump from the contents list ----------
    if (!phone) {
      await ev(i => App.openItem(i), id); await c.until(() => ev(() => document.querySelectorAll("#drawer [data-toc]").length >= 4), 8000); await c.sleep(900);
      await ev(() => { document.querySelector("#drawer .dw-scroll").scrollTop = 0; }); await c.sleep(200);
      const f = () => ev(() => { const s = document.querySelector("#drawer .dw-scroll"), cs = getComputedStyle(s); return cs.getPropertyValue("--ft") + "," + ((cs.maskImage || cs.webkitMaskImage || "none") !== "none"); }); const a = await f();
      await ev(() => document.querySelector('#drawer [data-toc="2"]').click()); await c.sleep(400); const b = await f(), g = await ev(() => { const h = [...document.querySelectorAll("#drawer .dw-scroll .md h2")].find(x => /第二部分/.test(x.textContent)), s = document.querySelector("#drawer .dw-scroll"); return Math.round(h.getBoundingClientRect().top - s.getBoundingClientRect().top); });
      c.check("detail: no fade at the top, 28px once scrolled; a contents jump stops below it", /^(0px)?,false$/.test(a) && b === "28px,true" && g >= 28 && g < 60, [a, b, g]); await c.shot("detail-fade");
    }
    c.check("no page errors", !errs.filter(e => !/access control checks|offline/.test(e)).length, errs);
    async function tapBack() { if (phone) { await c.tap(".nt-back"); await c.sleep(300); } }
  },
};
