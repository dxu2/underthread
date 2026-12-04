/* t-notes: the 笔记 page. desk: rail row 笔记; phone: 更多 → 笔记. Both: ＋ opens a new page straight into the one-surface editor
 * (noteedit.js): the first typed line is the title (large, bold), `## `, `- `, `- [ ] ` and `1. ` become a heading / bullets /
 * checklist circles / numbers with the marker hidden, Enter continues a list. Typing saves on its own (「已保存」, the file
 * local/notes/<id>.md is exactly `# title`, a blank line, the typed lines); tapping a circle ticks it on disk; the ☑ button turns a line
 * into a to-do and back; a reload gives back exactly the same text. The search box filters on title and body. ⋯ → 评论 shows the
 * note rendered with the md-comment layer (a selected passage takes a comment, stored for local/notes/<id>.md, inbox md_comment);
 * 完成 returns to editing. ⋯ → 删除 asks first and moves the file to local/notes/.trash/. Phone: a note opens over the list, ‹ goes back.
 *   node tests/e2e/drive.js run tests/e2e/journeys/notes.js --out <dir> --engines chromium,webkit
 */
const fs = require("fs"), path = require("path");
module.exports = {
  views: ["desk", "phone"],
  hash: () => "",
  async run(c) {
    const p = c.p, errs = [], tag = Date.now().toString(36) + c.engine.slice(0, 2) + c.view.slice(0, 2);
    p.on("pageerror", e => errs.push(String(e).split("\n")[0]));
    const ND = path.join(c.SCRATCH, "local", "notes");
    const title = `e2e 笔记 ${tag}`, passage = `关键是先睡够 ${tag}`;
    const body = `第一行随手记。\n\n## 小标题\n\n${passage}，再说别的。\n\n- 买菜\n- **少盐**\n- [ ] 洗车 ${tag}\n- [ ] 换灯泡`;
    /* what a person types for it: Enter after a list item already starts the next one, Enter on an empty item ends the list */
    const keys = ["第一行随手记。", "Enter", "Enter", "## 小标题", "Enter", "Enter", `${passage}，再说别的。`, "Enter", "Enter", "- 买菜", "Enter", "**少盐**", "Enter", "Enter", `- [ ] 洗车 ${tag}`, "Enter", "换灯泡"];
    const shown = () => p.evaluate(() => [...document.querySelectorAll(".nt-edit .nl")].map((d, i) => ({ k: d.dataset.k, raw: (i ? d.dataset.p || "" : "") + d.textContent, t: d.textContent })));
    await p.evaluate(() => localStorage.setItem("rt.lang", '"zh"'));
    await p.goto(c.BASE + "/", { waitUntil: "load" });
    await p.waitForFunction(() => window.App && App.ST && App.ST.meta && !document.getElementById("ut-splash"), null, { timeout: 20000 });
    await c.sleep(700);
    const toPage = async () => {
      if (c.view === "desk") await c.tap('#nav [data-go="notes"]');
      else { await c.tap("#tabbar button[data-k=more]"); await c.sleep(500); await c.tap('#left [data-go="notes"]'); }
      return !!(await c.until(() => p.evaluate(() => !!document.querySelector("#pagebody > .nt-pg") && App.UI.page === "notes"), 6000));
    };
    c.check("the 笔记 row opens the notes page", await toPage());
    if (c.view === "phone") c.check("phone: the 更多 title row names the page", await p.evaluate(() => { const h = document.querySelector("#pagebody > .m-subh h2"); return !!h && h.textContent.trim() === "笔记"; }));

    // new note, type, autosave
    await c.tap(".nt-lbar .nt-new");
    c.check("＋ opens an empty page ready to type (one surface, caret in it, 标题 placeholder)", await c.until(() => p.evaluate(() => { const pg = document.querySelector(".nt-pg"), ed = pg.querySelector(".nt-edit"), ls = ed.querySelectorAll(".nl"); return pg.classList.contains("has-cur") && pg.dataset.mode === "edit" && document.activeElement === ed && ls.length === 1 && ls[0].classList.contains("ph") && !pg.querySelector(".nt-seg, .nt-title, textarea.nt-body"); }), 3000));
    if (c.view === "phone") c.check("phone: the note opens over the list (list hidden, ‹ shown, 更多 row hidden)", await p.evaluate(() => { const pg = document.querySelector(".nt-pg"), v = e => !!e && getComputedStyle(e).display !== "none"; return pg.classList.contains("open") && !v(pg.querySelector(".nt-lc")) && v(pg.querySelector(".nt-back")) && !v(document.querySelector("#pagebody > .m-subh")); }));
    await p.keyboard.type(title);
    c.check("the first line is the title: large and bold, no placeholder", await p.evaluate(t => { const l = document.querySelectorAll(".nt-edit .nl"), cs = getComputedStyle(l[0]); return l[0].dataset.k === "t" && l[0].textContent === t && !l[0].classList.contains("ph") && parseFloat(cs.fontSize) >= 20 && +cs.fontWeight >= 600; }, title));
    await p.keyboard.press("Enter");
    for (const k of keys) { if (k === "Enter") await p.keyboard.press("Enter"); else await p.keyboard.type(k); }
    const L1 = await shown();
    c.check("markers are styled, not shown: heading, bullets, checklist circles", L1.length === 11 && L1[3].k === "h2" && L1[3].t === "小标题" && L1[7].k === "ul" && L1[7].t === "买菜" && L1[8].t === "**少盐**" && L1[9].k === "todo" && L1[10].k === "todo" && L1[10].t === "换灯泡" && !L1.slice(1).some(x => /^(#|- |\[ \])/.test(x.t)), L1.map(x => x.k + ":" + x.t).join(" | "));
    const saved = await c.until(() => p.evaluate(() => document.querySelector(".nt-st").textContent.trim() === "已保存"), 6000, 200);
    c.check("typing saves by itself and shows 「已保存」", !!saved);
    const file = () => { try { return fs.readdirSync(ND).filter(f => f.endsWith(".md")).map(f => ({ f, s: fs.readFileSync(path.join(ND, f), "utf8") })).find(x => x.s.includes(tag)); } catch (_) { return null; } };
    const f1 = file();
    c.check("the note is one file local/notes/<id>.md: exactly # title, a blank line, the typed lines", !!f1 && f1.s === `# ${title}\n\n${body}`, f1 && JSON.stringify(f1.s.slice(0, 120)));
    const id = f1 ? f1.f.replace(/\.md$/, "") : "";
    const disk = () => { try { return fs.readFileSync(path.join(ND, id + ".md"), "utf8"); } catch (_) { return ""; } };

    // checklist: tap the circle (ticks on disk, the caret stays), the ☑ button turns the caret's line into a to-do and back
    const circle = await p.evaluate(() => { const d = document.querySelector('.nt-edit .nl[data-k="todo"]'), r = d.getBoundingClientRect(); return { x: r.left + 11, y: r.top + r.height / 2 }; });
    if (c.view === "phone") await p.touchscreen.tap(circle.x, circle.y); else await p.mouse.click(circle.x, circle.y);
    c.check("tapping a checklist circle ticks it, on disk too", !!(await c.until(() => disk().includes(`- [x] 洗车 ${tag}\n- [ ] 换灯泡`), 5000)) && await p.evaluate(() => document.querySelector(".nt-edit .nl[data-k=done]").textContent.startsWith("洗车")), disk().slice(-40));
    await c.tap("[data-nt-ck]");
    const off = await c.until(() => disk().endsWith(`洗车 ${tag}\n换灯泡`), 5000);
    await c.tap("[data-nt-ck]");
    const on = await c.until(() => disk().endsWith(`洗车 ${tag}\n- [ ] 换灯泡`), 5000);
    c.check("☑ turns the caret's line into a to-do and back", !!off && !!on, disk().slice(-30));
    const expect = `# ${title}\n\n${body.replace("- [ ] 洗车", "- [x] 洗车")}`;
    if (c.view === "phone") {   // the on-screen keyboard: a short visual viewport; the caret (last line) must scroll into the part left above it
      await p.setViewportSize({ width: 390, height: 420 });
      await p.evaluate(() => { const ed = document.querySelector(".nt-edit"), l = ed.lastElementChild; ed.focus(); const t = l.firstChild; getSelection().collapse(t, t.data.length); });
      const kb = await c.until(() => p.evaluate(() => { const r = getSelection().getRangeAt(0).getClientRects()[0] || document.querySelector(".nt-edit").lastElementChild.getBoundingClientRect(), top = document.querySelector(".nt-top").getBoundingClientRect().bottom;
        return r.bottom <= innerHeight - 8 && r.top >= top - 2 && { bottom: Math.round(r.bottom), vh: innerHeight, bar: Math.round(top) }; }), 3000);
      c.check("phone: with the keyboard up (viewport 420 tall) the caret's line scrolls above it, under the sticky bar", !!kb, kb);
      c.check("phone: the tab bar steps aside while typing", await p.evaluate(() => document.body.classList.contains("kb")));
      await c.shot("keyboard");
      await p.setViewportSize({ width: 390, height: 844 });
    }
    c.check("not in state.json", !(await c.state()).items.some(i => JSON.stringify(i).includes(tag)) && !fs.readFileSync(path.join(c.SCRATCH, "state.json"), "utf8").includes(tag));
    c.check("the list shows it first: title, first line, relative time", await c.until(() => p.evaluate(t => { const r = document.querySelector(".nt-rows .nt-r"); return !!r && r.querySelector("b").textContent === t && r.querySelector(".nt-rf").textContent === "第一行随手记。" && !!r.querySelector("time").textContent.trim(); }, title), 4000) || c.view === "phone");
    await c.shot("write");

    // reload keeps the text
    await p.reload({ waitUntil: "load" });
    await p.waitForFunction(() => window.App && App.ST && App.ST.meta && !document.getElementById("ut-splash"), null, { timeout: 20000 });
    await c.sleep(700);
    if (!(await p.evaluate(() => !!document.querySelector("#pagebody > .nt-pg")))) await toPage();
    if (c.view === "phone") { await c.until(() => p.evaluate(i => !!document.querySelector(`.nt-r[data-nt="${i}"]`), id), 5000); await c.tap(`.nt-r[data-nt="${id}"]`); }
    const back = await c.until(() => p.evaluate(() => { const pg = document.querySelector(".nt-pg"); if (!pg || !pg.classList.contains("has-cur")) return null; const ls = [...pg.querySelectorAll(".nt-edit .nl")]; return ls.length > 1 ? ls.map((d, i) => (i ? d.dataset.p || "" : "") + d.textContent) : null; }), 6000);
    const again = back && `# ${back[0]}\n\n${back.slice(1).join("\n")}`;
    c.check("after a reload the note comes back exactly (editor text = file = what was typed)", again === expect && disk() === expect, back && JSON.stringify(again).slice(0, 120));
    if (c.view === "phone") { await c.tap(".nt-back"); await c.sleep(400); c.check("phone: ‹ goes back to the list", await p.evaluate(() => getComputedStyle(document.querySelector(".nt-lc")).display !== "none" && !document.querySelector(".nt-pg").classList.contains("open"))); }

    // search
    const q = p.locator(".nt-q");
    await q.fill(passage.split(" ")[1]);   // a body-only word (the tag is in the title too, so search the passage word)
    c.check("search finds it by body text", await c.until(() => p.evaluate(i => { const r = document.querySelectorAll(".nt-rows .nt-r"); return r.length >= 1 && [...r].some(x => x.dataset.nt === i); }, id), 4000));
    await q.fill("先睡够 " + tag);
    c.check("search with two words keeps only notes that have both", await c.until(() => p.evaluate(i => { const r = document.querySelectorAll(".nt-rows .nt-r"); return r.length === 1 && r[0].dataset.nt === i; }, id), 4000));
    await q.fill("zzz-nothing-" + tag);
    c.check("search with no match says so", await c.until(() => p.evaluate(() => !document.querySelector(".nt-rows .nt-r") && /没有找到/.test(document.querySelector(".nt-rows").textContent)), 4000));
    await q.fill("");
    await c.until(() => p.evaluate(() => !!document.querySelector(".nt-rows .nt-r")), 4000);
    if (c.view === "desk") await c.shot("list");
    if (c.view === "phone") { await c.shot("list"); await c.tap(`.nt-r[data-nt="${id}"]`); await c.sleep(400); }

    // ⋯ → 评论: markdown + md comment
    c.check("comments are out of the way while editing", await p.evaluate(() => { const v = e => !!e && getComputedStyle(e).display !== "none"; return !v(document.querySelector(".nt-doc")) && !document.querySelector(".nt-docin .mdc-bar") && document.querySelector(".nt-menu").hidden; }));
    await c.tap("[data-nt-more]");
    await c.until(() => p.evaluate(() => !document.querySelector(".nt-menu").hidden), 2000);
    await c.tap("[data-nt-cmt]");
    const v = await c.until(() => p.evaluate(() => { const d = document.querySelector(".nt-docin"); const vis = getComputedStyle(document.querySelector(".nt-doc")).display !== "none" && getComputedStyle(document.querySelector(".nt-w")).display === "none";
      return vis && d.querySelector("h1") && d.querySelector(".mdc-bar") && { h1: d.querySelector("h1").textContent, h2: (d.querySelector("h2") || {}).textContent, li: d.querySelectorAll("li").length, strong: (d.querySelector("strong") || {}).textContent }; }), 5000);
    c.check("⋯ → 评论 renders the note (title as h1, h2, list, bold) with the comment bar", !!v && v.h1 === title && v.h2 === "小标题" && v.li === 4 && v.strong === "少盐", v);
    await c.until(() => p.evaluate(() => { const s = window.MDC && MDC._state(); return !!(s && s.data); }), 5000);   // comments loaded: their re-render would drop a selection made earlier
    const sel = await p.evaluate(ps => {
      const d = document.querySelector(".nt-docin"), w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const k = n.data.indexOf(ps); if (k >= 0) { const r = document.createRange(); r.setStart(n, k); r.setEnd(n, k + ps.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event("selectionchange")); return true; } }
      return false;
    }, passage);
    const fab = sel && await c.until(() => p.evaluate(() => { const f = document.querySelector(".nt-docin .mdc-fab"); return !!f && !f.hidden; }), 3000);
    c.check("selecting a passage shows 💬 评论", !!fab);
    await p.evaluate(() => { const f = document.querySelector(".nt-docin .mdc-fab"); f.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await c.until(() => p.evaluate(() => !!document.querySelector(".nt-docin .mdc-new textarea")), 3000);
    await p.locator(".nt-docin .mdc-new textarea").fill(`这句改成早点睡 ${tag}`);
    await p.evaluate(() => document.querySelector(".nt-docin .mdc-new .mdc-pri").click());
    const cm = await c.until(() => p.evaluate(t => { const card = [...document.querySelectorAll(".nt-docin .mdc-card[data-cid]")].find(x => x.textContent.includes(t)); const hl = document.querySelector(".nt-docin mark.mdc-hl"); return !!card && !!hl && { hl: hl.textContent, sum: document.querySelector(".nt-docin .mdc-sum").textContent }; }, `这句改成早点睡 ${tag}`), 8000);
    c.check("the comment shows on the note, its passage highlighted", !!cm && cm.hl.length > 0 && /1 条评论/.test(cm.sum), cm);
    const api = await (await fetch(`${c.BASE}/api/md-comments?p=${encodeURIComponent(`local/notes/${id}.md`)}`)).json();
    c.check("it is stored for local/notes/<id>.md", (api.comments || []).some(x => x.text.includes(tag) && x.quote.includes(passage)), (api.comments || []).length);
    const inbox = fs.readFileSync(path.join(c.SCRATCH, "inbox.jsonl"), "utf8").trim().split("\n").map(l => { try { return JSON.parse(l); } catch (_) { return {}; } }).reverse().find(x => (x.text || "").includes(tag));
    c.check("the user's comment reaches the steward as inbox md_comment, named by the note title", !!inbox && inbox.kind === "md_comment" && inbox.md && inbox.md.path === `local/notes/${id}.md` && /笔记「e2e 笔记/.test(inbox.text), inbox && { kind: inbox.kind, text: (inbox.text || "").slice(0, 60) });
    await c.shot("view-comment");

    // agents read it (stateutil, read only)
    const ls = c.su("notes", "--search", tag), one = c.su("note", id);
    c.check("stateutil notes / note read it", ls.includes(id) && ls.includes(title) && one.startsWith(`# ${title}`));

    // 完成 -> editing again; ⋯ → 删除 -> .trash
    await c.tap("[data-nt-done]");
    c.check("完成 returns to editing (comments hidden again)", !!(await c.until(() => p.evaluate(() => { const pg = document.querySelector(".nt-pg"), v = e => !!e && getComputedStyle(e).display !== "none"; return pg.dataset.mode === "edit" && v(pg.querySelector(".nt-edit")) && !v(pg.querySelector(".nt-doc")); }), 3000)));
    c.check("comment mode never wrote into the note", disk() === expect);
    await c.tap("[data-nt-more]");
    await c.until(() => p.evaluate(() => !document.querySelector(".nt-menu").hidden), 2000);
    await c.tap("[data-nt-del]");
    const dlg = await c.until(() => p.evaluate(() => { const d = document.querySelector(".ncf"); return d && d.querySelector("h2").textContent; }), 3000);
    c.check("删除 asks first", dlg === "删除这一页？", dlg);
    await c.tap('.ncf [data-ncf="1"]');
    const gone = await c.until(() => !fs.existsSync(path.join(ND, id + ".md")) && fs.readdirSync(path.join(ND, ".trash")).find(f => f.startsWith(id + "-")), 5000);
    c.check("deleted = moved to local/notes/.trash/ (never a hard delete)", !!gone && fs.readFileSync(path.join(ND, ".trash", gone), "utf8").includes(passage), gone);
    c.check("the page drops it from the list", await c.until(() => p.evaluate(i => !document.querySelector(`.nt-r[data-nt="${i}"]`) && !document.querySelector(".nt-pg").classList.contains("has-cur"), id), 4000));
    c.check("no page errors", !errs.length, errs);
  },
};
