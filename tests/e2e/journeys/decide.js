/* t-improve-merge batch 2: 等你拍板 on the phone and the desk.
 *  - one word per card (问题 / 方案 / 待验收), and the phone home's counts are those words and add up (r-improve-1130 P1, 1218 P1)
 *  - a card in progress that holds a question has 「等了 N 天」 from the day it was asked (r-improve-1211 P1)
 *  - urgent cards that wait on the user: own section on top of 委托, first on home, gone when the card changes category; never in a group (r-improve-1217 P1)
 *  - phone home: at most 6 entries (urgent cards and same-question groups always in), 「还有 N 张」 with the right N opens the full list; approve moves the next up, undo puts it back (r-improve-1216 P4)
 *  - phone list card: 「还有 N 题」 in the chip row; a pick does not change the card's height (r-improve-1213 P3, 1220 P5)
 *  - 「去信箱」 under 新回复 opens 未读, the other ways in 全部; no dot at the end of a 新回复 row (r-improve-1208 P4, 1212 P4)
 *   node tests/e2e/drive.js run tests/e2e/journeys/decide.js --out <dir> [--views desk,phone] [--engines chromium,webkit]
 * Own cards per run and view; closed at the end. */
const RUN = Date.now().toString(36), mine = [];
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=review",
  async run(c) {
    const p = c.p, phone = c.view === "phone", tag = `${c.engine[0]}${c.view[0]}-${RUN}`, ID = k => `dc-${k}-${tag}`;
    const mk = (k, kind, stage, cat, ...x) => { mine.push(ID(k)); c.su("upsert-item", "--id", ID(k), "--title", `拍板测试 ${k} ${tag}`, "--summary", "decide 用的卡。", "--who", "writer", "--owner", "writer", "--category", cat, "--kind", kind, "--stage", stage, ...x); };
    const ask = (k, q, ...o) => c.su("ask", ID(k), "writer", q, "--options", o.join("|"));
    for (let i = 0; i < 7; i++) mk("n" + i, "deliverable", "review", "main");
    mk("plan", "plan", "review", "main"); mk("pask", "plan", "review", "main"); ask("pask", `计划里的问题 ${tag}`, "甲", "乙");
    mk("doing", "task", "doing", "main"); ask("doing", `第一题 ${tag}`, "按「慢速」*", "另一个更长一点的选项放在这里"); ask("doing", `第二题 ${tag}`, "甲", "乙");
    mk("wait", "plan", "waiting", "side");
    for (const k of ["s1", "s2", "s3"]) { mk(k, "task", "doing", "side"); ask(k, `同一个问题 ${tag}`, "留", "关"); }
    mk("ug", "task", "todo", "urgent"); ask("ug", `同一个问题 ${tag}`, "留", "关");
    /* newer activity than the urgent card: without the section it would sit further down */
    mk("last", "deliverable", "review", "side");
    await p.evaluate(() => { App.UI.lang = "zh"; App.refreshPage(); });   /* the fixture board starts in English */
    const has = await c.until(() => p.evaluate(i => App.items().some(x => x.id === i), ID("last")), 12000);
    c.check("cards reached the page", has);

    const kinds = await p.evaluate(ids => Object.fromEntries(ids.map(([k, i]) => { const it = App.items().find(x => x.id === i); return [k, [App.onYouKind(it), App.t(App.onYouKind(it) || "")]]; })), ["n0", "plan", "pask", "doing", "wait", "ug"].map(k => [k, ID(k)]));
    c.check("one word per card: a question outranks the kind", kinds.n0[1] === "待验收" && kinds.plan[1] === "方案" && kinds.pask[1] === "问题" && kinds.doing[1] === "问题" && kinds.wait[1] === "方案" && kinds.ug[1] === "问题", kinds);
    const w = await p.evaluate(i => { const it = JSON.parse(JSON.stringify(App.items().find(x => x.id === i))); const w0 = App.waitTag(it); it.asks.forEach(a => { a.t = new Date(Date.now() - 3.2 * 864e5).toISOString(); }); return [w0, App.waitTag(it)]; }, ID("doing"));
    c.check("a card in progress waits from its question", !w[0] && /等了 3 天/.test(w[1]), w);
    const grp = await p.evaluate(ids => App.askGroups(App.items().filter(App.onYouCard)).filter(e => e.g && e.g.items.some(i => ids.includes(i.id))).map(e => e.g.items.map(i => i.id)), ["s1", "ug"].map(ID));
    c.check("the urgent card never joins a same-question group", grp.length === 1 && grp[0].length === 3 && !grp[0].includes(ID("ug")), grp);

    if (phone) {
      const home = () => p.evaluate(() => { const L = document.querySelector("#pagebody .rv-list"), kids = [...L.children].filter(x => x.matches(".rv-card, .ri13-grp")), more = document.querySelector("#pagebody .hm-more"), hd = document.querySelector("#pagebody .dc-h");
        const word = e => { const k = [...e.querySelectorAll(".rv-kind")].find(x => x.getClientRects().length); return k ? k.textContent : ""; };
        const all = App.items().filter(App.onYou), shown = kids.reduce((n, e) => n + (e.matches(".ri13-grp") ? +e.querySelector(".ri13-n").textContent : 1), 0) + document.querySelectorAll("#pagebody .rv-list ~ .dc-row [data-rv-open]").length;
        return { ids: kids.map(e => e.dataset.item || "group"), entries: kids.length, words: kids.filter(e => e.dataset.item).map(e => [App.t(App.onYouKind(App.items().find(i => i.id === e.dataset.item))), word(e)]), n: all.length, shown,
          more: more && more.innerText.replace(/\s+/g, " "), left: more && +(more.innerText.match(/\d+/) || [])[0], head: +hd.querySelector("small").textContent, parts: (hd.querySelector(".r").textContent.match(/\d+/g) || []).map(Number), r: hd.querySelector(".r").textContent, bar: document.querySelector(".ph-bar").innerText, dots: document.querySelectorAll(".nr .nr-r > .nr-dot").length }; });
      let h = await home();
      const ugN = await p.evaluate(() => App.items().filter(i => App.onYou(i) && i.category === "urgent").length);
      c.check("home counts: the parts add up to the total", h.head === h.n && h.parts.reduce((a, b) => a + b, 0) === h.n, [h.head, h.n, h.r]);
      c.check("the tag on each card is that same word", h.words.length && h.words.every(x => x[0] === x[1]), h.words);
      const grN = h.ids.filter(x => x === "group").length;
      c.check("home lists 6 entries (more only when urgent cards and groups alone are more)", h.entries === Math.max(6, ugN + grN), [h.entries, ugN, grN]);
      c.check("a same-question group is always in (委托 has no 「全部 X」 row)", await p.evaluate(q => [...document.querySelectorAll("#pagebody .rv-list .ri13-grp")].some(g => g.textContent.includes(q)), `同一个问题 ${tag}`));
      c.check("urgent cards are the first", h.ids.slice(0, ugN).includes(ID("ug")), h.ids);
      c.check("「还有 N 张」 = every card not shown", h.left === h.n - h.shown && h.left > 0, [h.more, h.n, h.shown]);
      c.check("the sort row says what it does", /按分类 · 最新动态/.test(h.bar), h.bar);
      await c.shot("home");
      const okId = await p.evaluate(() => { const b = document.querySelector("#pagebody .rv-list .rv-ok:not(.has-ask)"); return b && b.dataset.rvOk; });
      if (okId && okId.startsWith("dc-")) {
        await p.locator(`#pagebody [data-rv-ok="${okId}"]`).scrollIntoViewIfNeeded(); await p.tap(`#pagebody [data-rv-ok="${okId}"]`);
        await c.until(async () => !(await home()).ids.includes(okId), 4000);
        const a = await home();
        c.check("approve: the next card moves up, one fewer behind the line", a.entries === h.entries && !a.ids.includes(okId) && a.n - 1 - a.shown === a.left, { a: a.ids, left: a.left, was: h.left });
        await p.tap("[data-rv-undo]"); await c.sleep(700); const u = await home();
        c.check("undo puts it back", JSON.stringify(u.ids) === JSON.stringify(h.ids) && u.left === h.left, u.ids);
      } else c.note(`no own card with 验收 in the first six (${okId})`);
      await p.locator("#pagebody .hm-more").scrollIntoViewIfNeeded(); await p.tap("#pagebody .hm-more"); await c.sleep(1000);
      c.check("one tap opens the full list on 委托", await p.evaluate(() => App.UI.page === "quests" && document.querySelector("#tabbar button.on").dataset.k === "quests"));
    } else { await p.evaluate(() => { location.hash = "#page=quests"; }); await c.sleep(1200); }

    const sec = () => p.evaluate(() => { const H = [...document.querySelectorAll("#pagebody .ug-h")].map(e => e.innerText.replace(/\s+/g, " ")), g = document.querySelector("#pagebody .ug-h.urg + .qc-grid");
      return { H, ids: g ? [...g.querySelectorAll(".card")].map(e => e.dataset.item) : [], n: +(document.querySelector("#pagebody .grp-h").innerText.match(/\d+/) || [0])[0], all: App.items().filter(App.onYou).length }; });
    let s = await sec();
    c.check("委托: urgent section first, then the rest, numbers add up", s.H.length === 2 && /紧急活动/.test(s.H[0]) && s.ids.includes(ID("ug")) && s.n === s.all && s.H.reduce((t, x) => t + +x.match(/\d+/)[0], 0) === s.n, s);
    c.check("only cards that wait on the user in it", await p.evaluate(ids => ids.every(i => App.onYou(App.items().find(x => x.id === i))), s.ids), s.ids);
    await p.evaluate(() => { document.getElementById("page").scrollTop = 0; }); await c.shot("quests");

    if (phone) {
      const q = `#pagebody .card[data-item="${ID("doing")}"]`;
      const chip = await p.evaluate(q => { const x = document.querySelector(q); x.scrollIntoView({ block: "center" }); const m = x.querySelector(".ri14-more"), o = x.querySelector("[data-ask-other]"); return m && m.closest(".ask-opts") && o ? [m.offsetTop - o.offsetTop, m.offsetLeft - o.offsetLeft, m.textContent] : null; }, q);
      c.check("「还有 1 题」 sits right after 「其他…」", chip && /1/.test(chip[2]) && (chip[0] === 0 ? chip[1] > 0 : chip[0] > 0), chip);
      await c.sleep(300);
      const geo = () => p.evaluate(q => { const x = document.querySelector(q), all = [...document.querySelectorAll("#pagebody .card")], n = all[all.indexOf(x) + 1]; return [x.offsetHeight, n ? n.offsetTop - x.offsetTop : 0]; }, q);
      const g0 = await geo(); await p.tap(`${q} [data-ask-opt]`); await c.sleep(350);
      const g1 = await geo(), row = await p.evaluate(() => { const r = document.getElementById("ar-in"); return r && { t: r.querySelector("b").textContent, w: r.offsetWidth, cls: r.className }; });
      c.check("a pick: undo row shown, the card and the next one stay put", row && /swap/.test(row.cls) && g0[0] === g1[0] && g0[1] === g1[1], { g0, g1, row });
      c.check("no quotes inside quotes", row && row.t === "已选：按「慢速」", row);
      await c.shot("picked");
      await p.tap("#ar-in [data-ar-undo]"); await c.sleep(300); const g2 = await geo();
      c.check("undo: options and both chips are back", g2[0] === g0[0] && await p.evaluate(q => { const x = document.querySelector(q); return !document.getElementById("ar-in") && !x.querySelector(".ask-o.on") && getComputedStyle(x.querySelector(".ri14-more")).visibility === "visible"; }, q));
      c.check("nothing was sent", (await c.state()).items.find(i => i.id === ID("doing")).asks.every(a => !a.answer));
    }

    /* the section goes when the last urgent card that waits leaves */
    const others = s.ids.filter(i => i !== ID("ug"));
    if (!others.length) { c.su("upsert-item", "--id", ID("ug"), "--who", "writer", "--category", "side"); await c.until(async () => !(await sec()).H.length, 9000); s = await sec(); c.check("no urgent card waiting: no section", !s.H.length && s.n === s.all, s); }
    else c.note("other urgent cards on this copy, the section stays: " + others);

    /* 新回复 -> 去信箱 */
    for (let i = 0; i < 6; i++) { mk("r" + i, "task", "doing", "side"); c.su("reply", ID("r" + i), "writer", `回复 ${i} ${tag}`); }
    await p.evaluate(() => { location.hash = "#page=review"; }); if (phone) await c.tap("#tabbar button[data-k=home]");
    await c.until(() => p.evaluate(n => App.newReplies().length >= n, 6), 9000); await c.sleep(600);
    const link = phone ? "#pagebody .nr-more" : '#wg [data-go="mail"]', filt = () => p.evaluate(() => { const b = [...document.querySelectorAll("#mailbox .seg-i.on, #pagebody [data-seg=mail] .seg-i.on")].find(x => x.getClientRects().length); return b && b.dataset.mailf; });
    if (await p.locator(link).count()) {
      if (phone) c.check("no dot at the end of a 新回复 row", await p.evaluate(() => document.querySelectorAll(".nr-r").length > 0 && !document.querySelector(".nr-r > .nr-dot")));
      await p.locator(link).first().scrollIntoViewIfNeeded(); await (phone ? p.tap(link) : p.locator(link).first().click()); await c.sleep(700);
      c.check("去信箱 lands on 未读", await filt() === "unread", await filt()); await c.shot("mail");
      if (phone) { await p.evaluate(() => document.getElementById("mailscrim").click()); await c.sleep(400); await c.tap("#tabbar button[data-k=activity]"); }
      else { await p.evaluate(() => { location.hash = "#page=review"; }); await c.sleep(500); await p.locator('#top [data-h="mail"]').click(); }
      await c.sleep(700); c.check("any other way in is 全部", await filt() === "all", await filt());
    } else c.check("link under 新回复 is there", false, link);

    await p.evaluate(() => { if (document.querySelector("#mailbox.open")) document.getElementById("mailscrim").click(); App.UI.lang = "en"; App.refreshPage(); });
    const en = await p.evaluate(() => ["question", "plan", "deliverable"].map(k => App.t(k)).join("/")); c.check("English words", en === "Question/Plan/Review", en);
    if (phone) { await p.evaluate(() => { location.hash = "#page=review"; }); await c.tap("#tabbar button[data-k=home]"); await c.sleep(800); const x = await p.evaluate(() => [document.querySelector(".dc-h .r").textContent, document.querySelector(".hm-more").innerText.replace(/\s+/g, " ")]);
      c.check("English home: counts and the line", /question/.test(x[0]) && /to review/.test(x[0]) && /more · see all in Quests/.test(x[1]), x); await c.shot("home-en"); }
  },
  async cleanup({ su }) { while (mine.length) { const id = mine.pop(); try { su("upsert-item", "--id", id, "--who", "writer", "--stage", "done"); } catch (e) { } } },
};
