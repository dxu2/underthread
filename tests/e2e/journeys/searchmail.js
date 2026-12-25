/* t-improve-merge batch 4: search and the mailbox.
 *  - several words: each of them has to be there, any order, in cards / drafts / card talk / chats; one word finds what it always did (r-improve-1216 P1)
 *  - pinyin that is still being typed has spaces of its own: the search waits for the characters
 *  - phone: the cards come first, 4 and 「全部 N 张」; 单子 everywhere; a chat hit names the person once (r-improve-1215 P1, 1220 P4)
 *  - phone: 取消 leaves the search (r-improve-1207 P4); 最近 without standing cards (r-improve-1214 P4)
 *  - one delivery is one mailbox row (r-improve-1127 P3); summaries without the 「用户 10:15：」 note (r-improve-1127 P4)
 *  - phone mailbox: the 处理中 tag is short (r-improve-1211 P3); 「紧急活动」 with no letters names the urgent cards that are open (r-improve-1217 P5)
 *   node tests/e2e/drive.js run tests/e2e/journeys/searchmail.js --out <dir> [--views desk,phone] [--engines chromium,webkit]
 * Own cards per run and view; closed at the end. */
const RUN = Date.now().toString(36), mine = [];
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=review",
  async run(c) {
    const p = c.p, phone = c.view === "phone", K = `zz${c.engine[0]}${c.view[0]}${RUN}`, ID = k => `sm-${k}-${K}`;
    const mk = (k, title, sum, ...x) => { mine.push(ID(k)); c.su("upsert-item", "--id", ID(k), "--title", title, "--summary", sum, "--owner", "writer", ...x); };
    const far = "这一段只是把两个词隔开。".repeat(60);
    for (let i = 0; i < 6; i++) mk("c" + i, `阳台花架 ${i} ${K}`, i < 2 ? "量好尺寸，再买木板。" : "先画草图。", "--who", "writer", "--category", "side", "--stage", "doing");
    c.su("upsert-item", "--id", ID("c3"), "--who", "writer", "--draft", `# 花架\n\n${K} 的第一段。\n\n${far}\n\n木板选松木，${K} 用螺丝固定。`);
    c.su("reply", ID("c4"), "writer", `木板已经量好，${K} 明天开始装。`);
    c.su("dm", "writer", `${K}：木板到货了，要不要先刷一遍清漆？`);
    mk("std", `每周浇水 ${K}`, "常驻的一张。", "--who", "writer", "--category", "ongoing", "--stage", "doing");
    await p.evaluate(() => { App.UI.lang = "zh"; App.refreshPage(); });
    c.check("cards reached the page", await c.until(() => p.evaluate(i => App.items().some(x => x.id === i) && App.chatList("writer").some(m => m.text.includes("清漆")), ID("std")), 12000));

    /* ---- the search itself ---- */
    const find = q => p.evaluate(q => { const R = Pal.find(q); return { items: R.items.map(i => i.id), drafts: R.drafts.map(h => h.d.it.id), talk: R.talk.map(h => h.d.it.id), convs: R.convs.filter(x => x.hit).length, n: R.n }; }, q);
    const k = K.toLowerCase(), two = await find(`木板 ${k}`), rev = await find(`${k}  木板`);
    c.check("two words find the cards", JSON.stringify(two.items.slice().sort()) === JSON.stringify([ID("c0"), ID("c1")].sort()), two.items);
    c.check("two words find a draft, a line of card talk and a chat", two.drafts.join() === ID("c3") && two.talk.join() === ID("c4") && two.convs === 1, two);
    c.check("the order of the words and extra spaces do not matter", JSON.stringify(rev.items) === JSON.stringify(two.items) && rev.n.drafts === two.n.drafts && rev.n.talk === two.n.talk && rev.n.convs === two.n.convs, rev.n);
    c.check("counts are the lists", two.n.items === two.items.length && two.n.drafts === two.drafts.length && two.n.talk === two.talk.length && two.n.convs === two.convs, two.n);
    c.check("a word that is nowhere: nothing", await p.evaluate(q => { const n = Pal.find(q).n; return !n.items && !n.drafts && !n.talk && !n.convs; }, `${k} qqqxxqq`));
    const one = await p.evaluate(q => { const R = Pal.find(q, { items: 500 }), has = i => [i.title, i.summary, i.id, (i.tags || []).join(" "), App.aname(App.agent(i.owner))].join(" ").toLowerCase().includes(q);
      return [R.items.filter(i => !i.archived).map(i => i.id).sort().join(), App.items().filter(has).map(i => i.id).sort().join(), Pal.hlAll("花架 & 花架", "花架"), Pal.hlAll("abcd", "abc bcd"), Pal.hlAll("a<b", "")]; }, "花架");
    c.check("one word: the same cards as a plain match", one[0] === one[1] && one[0].length > 0);
    c.check("marks: every word, overlaps are one mark, text stays escaped", one[2] === "<mark>花架</mark> &amp; <mark>花架</mark>" && one[3] === "<mark>abcd</mark>" && one[4] === "a&lt;b", one.slice(2));
    const rec = await p.evaluate(() => [Pal.find("").items.some(i => App.standing(i)), Pal.find("").items.length, Pal.find("", { itemsOnly: 1, recent: 500 }).items.some(i => App.standing(i))]);
    c.check("最近: no standing card; the # picker still lists them", !rec[0] && rec[1] > 0 && rec[2], rec);
    c.check("typing finds the standing card", (await find(`浇水 ${k}`)).items.join() === ID("std"));

    /* ---- on the screen ---- */
    const inp = phone ? "#msearch input" : "#pal input", res = phone ? "#msearch .ms-res" : "#pal .pl-res";
    const open = async () => { if (phone) { await p.evaluate(() => App.openSearch()); } else await p.keyboard.press("Meta+k"); await p.locator(inp).waitFor({ state: "visible" }); await c.sleep(300); };
    const type = async q => { await p.fill(inp, q); await c.sleep(450); };
    const heads = () => p.evaluate(s => [...document.querySelectorAll(s)].map(e => e.firstChild.textContent.trim()), phone ? "#msearch .ms-h" : "#pal .pl-h");
    if (phone) await c.tap("#tabbar button[data-k=home]");
    const from = await p.evaluate(() => [App.UI.page, document.body.dataset.mtab]);
    await open();
    c.check("最近 on the screen has no standing card", await p.evaluate(([s, i]) => { const e = document.querySelector(s); return e.textContent.includes("最近") && !e.textContent.includes(i); }, [res, `每周浇水 ${K}`]));
    await type(`木板 ${K}`); await c.shot("two-words");
    const marks = await p.evaluate(s => [...new Set([...document.querySelectorAll(s + " mark")].map(e => e.textContent.toLowerCase()))].sort(), res);
    c.check("both words are marked", marks.length === 2 && marks.includes("木板") && marks.includes(k), marks);
    if (phone) {
      c.check("the field says what it searches", await p.getAttribute(inp, "placeholder") === "搜索单子、草稿和对话");
      await type(K); let h = await heads();
      c.check("cards first, called 单子", h[0] === "单子" && !h.includes("条目"), h);
      const row = () => p.evaluate(() => { const b = document.querySelector("#msearch [data-sall]"); return { n: document.querySelectorAll("#msearch [data-sitem]").length, more: b && b.textContent }; });
      let r = await row(); c.check("4 cards and 「全部 7 张」", r.n === 4 && /^全部 7 张/.test(r.more || ""), r); await c.shot("cards-first");
      await p.tap("#msearch [data-sall]"); await c.sleep(200); r = await row();
      c.check("the rest opens in place, as many as it said", r.n === 7 && !r.more && (await heads()).length === h.length, r);
      await type(`${K} 花架`); r = await row(); c.check("a new query starts with 4 again", r.n === 4 && /6 张/.test(r.more || ""), r);
      const sub = await p.evaluate(q => { const m = [...document.querySelectorAll("#msearch [data-shit]")].find(e => e.textContent.includes(q)); return m && m.querySelector(".ms-m > span").textContent; }, "清漆");
      await type(`清漆 ${K}`); const s2 = await p.evaluate(() => { const m = [...document.querySelectorAll("#msearch [data-shit]")].pop(); return [m.querySelector(".ms-m > span").textContent, App.aname(App.agent("writer"))]; });
      c.check("a chat hit names the person once", s2[0].split(s2[1]).length === 2, [sub, s2]);
    }
    /* pinyin in progress: synthetic events, the same ones both engines send */
    await type(`${K}`);
    const ime = await p.evaluate(async ([sel, res, K]) => {
      const i = document.querySelector(sel), box = document.querySelector(res), wait = ms => new Promise(r => setTimeout(r, ms)), a = box.textContent;
      const ev = (v, data) => { i.value = v; i.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true, inputType: "insertCompositionText", data })); };
      i.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
      ev(`${K} mu ban`, "mu ban"); await wait(400); const b = box.textContent === a, el = document.querySelector(sel) === i;
      ev(`${K} 木板`, "木板"); i.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "木板" })); await wait(450);
      return { still: b, same: el && document.querySelector(sel) === i, val: i.value, hit: box.textContent.includes("阳台花架 0"), other: box.textContent.includes("阳台花架 5") };
    }, [inp, res, K]);
    c.check("half-typed pinyin does not change the results; the characters do", ime.still && ime.same && ime.hit && !ime.other && ime.val === `${K} 木板`, ime);
    await type(`${K} qqqxxqq`); c.check("nothing found: the empty state", await p.evaluate(s => !!document.querySelector(s + " .empty, " + s + " .pl-none"), res)); await c.shot("nothing");
    /* a two-word draft hit opens the card at the sentence */
    await type(`木板 ${K}`);
    await p.evaluate(([s, ph]) => { const L = [...document.querySelectorAll(s + (ph ? " [data-shit]" : " [data-pl]"))].filter(e => /草稿 v/.test(e.textContent)); L[0].click(); }, [res, phone]);
    const hit = await c.until(() => p.evaluate(() => { const m = document.querySelector("#drawer mark.seek-hit"); if (!m) return null; const r = m.getBoundingClientRect(); return [m.textContent, r.top > 0 && r.bottom < innerHeight]; }), 6000);
    c.check("a draft hit opens the card at the first word", hit && hit[0] === "木板" && hit[1], hit);
    await p.evaluate(() => App.closeItem()); await c.sleep(600);
    if (phone) {
      await open(); await type(K); await p.tap("#msearch .ms-cancel"); await c.sleep(400);
      const st = () => p.evaluate(() => ({ on: document.body.classList.contains("msearch"), vis: !document.getElementById("msearch").hidden, foc: document.activeElement === document.querySelector("#msearch input"), at: [App.UI.page, document.body.dataset.mtab], v: document.querySelector("#msearch input").value }));
      const s = await st(); c.check("取消: search closed, keyboard down, back on the page before", !s.on && !s.vis && !s.foc && s.v === "" && JSON.stringify(s.at) === JSON.stringify(from), { s, from });
      await open(); c.check("the next search starts empty, on 最近", (await heads()).includes("最近") && !await p.evaluate(() => document.querySelector("#msearch .ms-in").classList.contains("has-q")));
      const g = await p.evaluate(() => { const b = document.querySelector("#msearch .ms-cancel").getBoundingClientRect(), f = document.querySelector("#msearch .ms-in").getBoundingClientRect(); return { h: b.height, gap: b.left - f.right, right: innerWidth - b.right, fw: f.width, over: document.documentElement.scrollWidth - innerWidth }; });
      c.check("取消 fits beside the field", g.h >= 40 && g.gap >= 0 && g.right >= 0 && g.fw > 240 && g.over <= 0, g); await p.tap("#msearch .ms-cancel"); await c.sleep(300);
    }

    /* a 4th notice while the oldest of three is still sliding away used to loop for ever and freeze the tab (desktop notices) */
    if (!phone) {
      const n = await Promise.race([p.evaluate(() => { const mk = t => WebToast.show({ cls: "reply", agent: "writer", text: t, it: null, chat: "writer" }), B = () => document.getElementById("wtoasts");
        ["1", "2", "3"].forEach(mk); B().lastElementChild.querySelector(".wt-x").click(); mk("4"); return B().children.length; }), c.sleep(6000).then(() => "frozen")]);
      if (!c.check("a 4th notice while one slides away does not freeze the page", n === 3, n) && n === "frozen") throw new Error("page frozen");
      await p.evaluate(() => document.querySelectorAll("#wtoasts .wt-x").forEach(x => x.click())); await c.sleep(600);
    }

    /* ---- mailbox ---- */
    mk("dlv", `窗帘样品 ${K}`, "三块布样。", "--who", "manager", "--category", "side", "--stage", "todo");
    c.su("reply", ID("dlv"), "writer", `三块布样都拍好了 ${K}`); c.su("upsert-item", "--id", ID("dlv"), "--who", "manager", "--stage", "review", "--kind", "deliverable");
    c.su("reply", ID("dlv"), "scout", `另一位的回复 ${K}`);
    await c.until(() => p.evaluate(q => App.mailAll().filter(m => m.item === q).length === 3, ID("dlv")), 9000);
    const unread0 = await p.evaluate(() => App.mailUnread());
    if (!phone) {
      const rows = s => p.evaluate(([s, id]) => [...document.querySelectorAll(s + " .mb-i")].filter(e => { const m = App.mailAll().find(x => x.id === e.dataset.mail); return m && m.item === id; }).map(e => ({ who: e.querySelector(".mb-m b").textContent, t: e.querySelector(".mb-m").textContent, x: e.querySelector(".mb-x").textContent, n: (e.dataset.mailids || e.dataset.mail).split(",").length })), [s, ID("dlv")]);
      const w = await p.evaluate(() => ["writer", "scout"].map(a => App.aname(App.agent(a))));
      await p.locator('#top [data-h="mail"]').click(); await c.sleep(600); let r = await rows("#mailbox");
      const ok = r => r.length === 2 && r[0].who === w[1] && r[0].n === 1 && r[1].who === w[0] && r[1].n === 2 && /待审核/.test(r[1].t) && /2 条/.test(r[1].t) && r[1].x.includes("布样都拍好了");
      c.check("one delivery = one row by the one who wrote; another teammate's reply stays its own", ok(r), r); await c.shot("delivery");
      await p.evaluate(() => { document.getElementById("mailscrim").click(); location.hash = "#page=mail"; }); await c.sleep(900); r = await rows("#pagebody");
      c.check("the 信箱 page has the same rows", ok(r), r);
      c.check("grouping does not touch the unread number", await p.evaluate(() => App.mailUnread()) === unread0);
    } else {
      c.su("set-agent", "director", "--status", "working", "--item", ID("dlv"), "--activity", "看布样");
      await c.tap("#tabbar button[data-k=activity]");
      const tag = () => p.evaluate(id => { const e = [...document.querySelectorAll("#pagebody .act-row")].find(e => { const m = App.mailAll().find(x => x.id === e.dataset.mail); return m && m.item === id; }), t = e && e.querySelector(".wk-tag"); if (!t) return null;
        return { t: t.querySelector(".wk-tx").textContent.trim(), title: t.title, w: t.offsetWidth, pv: e.querySelector(".act-pv").offsetWidth, av: t.querySelectorAll(".av").length }; }, ID("dlv"));
      const g = await c.until(tag, 9000), nm = await p.evaluate(() => App.aname(App.agent("director")));
      c.check("处理中 without name and minutes; the preview has the room", g && g.t === "处理中" && g.title.includes(nm) && g.av >= 1 && g.pv > 170 && g.w < 90, g); await c.shot("working");
      c.su("set-agent", "director", "--status", "idle");
    }

    /* 「紧急活动」 */
    const urg = async () => { if (phone) await c.tap("#tabbar button[data-k=activity]"); else await p.evaluate(() => { location.hash = "#page=mail"; }); await c.sleep(500); await p.locator('#pagebody [data-mailf="urgent"]').first().click(); await c.sleep(500);
      return p.evaluate(() => { const b = document.querySelector("#pagebody .mb-ug"); return { letters: document.querySelectorAll("#pagebody .act-row, #pagebody .mb-i").length, tx: b && b.innerText.replace(/\s+/g, " "), ids: b ? [...b.querySelectorAll("[data-item]")].map(e => e.dataset.item) : [], open: App.items().filter(i => i.category === "urgent" && i.stage !== "done").length, plain: (document.querySelector("#pagebody .ue-t") || {}).textContent }; }); };
    const u0 = await urg();
    if (u0.letters) c.note("this copy has letters of urgent cards: the empty state is not checked");
    else {
      if (!u0.open) c.check("no urgent card open: the plain empty state", !u0.tx && !!u0.plain, u0);
      mk("ug", `水管漏水 ${K}`, "先关总阀。", "--who", "manager", "--category", "urgent", "--stage", "todo"); await c.until(() => p.evaluate(i => App.items().some(x => x.id === i), ID("ug")), 9000);
      const u = await urg();
      c.check("names the open urgent cards and how many", u.tx && u.tx.includes("没有紧急活动的新消息") && u.tx.includes(`还有 ${u.open} 张紧急卡没办完`) && u.ids.includes(ID("ug")) && u.ids.length === Math.min(5, u.open), u); await c.shot("urgent-empty");
      if (!phone) { await p.locator('#top [data-h="mail"]').click(); await c.sleep(500); await c.shot("urgent-dropdown"); await p.locator(`#mailbox [data-item="${ID("ug")}"]`).click(); }
      else await p.tap(`#pagebody [data-item="${ID("ug")}"]`);
      await c.sleep(900); c.check("a tap opens that card (and closes the drop-down)", await p.evaluate(i => App.UI.item === i && !document.querySelector("#mailbox.open"), ID("ug"))); await p.evaluate(() => App.closeItem()); await c.sleep(500);
      await p.locator('#pagebody [data-mailf="unread"]').first().click(); await c.sleep(300); c.check("other filters keep their own state", !await p.evaluate(() => document.querySelector("#pagebody .mb-ug")));
      await p.locator('#pagebody [data-mailf="urgent"]').first().click(); await c.sleep(300);
      await p.evaluate(() => { App.UI.lang = "en"; App.refreshPage(); }); await c.sleep(300);
      const e = await p.evaluate(() => document.querySelector("#pagebody .mb-ug").innerText.replace(/\s+/g, " ")); c.check("English", /No new urgent letters/.test(e) && /But \d+ urgent cards? (is|are) still open/.test(e) && !/[一-鿿]张|没办完/.test(e), e); await c.shot("urgent-en");
      c.su("upsert-item", "--id", ID("ug"), "--who", "manager", "--stage", "done");
    }
    await p.evaluate(() => { App.UI.mailFilter = "all"; App.UI.lang = "zh"; App.refreshPage(); });

    /* ---- summaries ---- */
    const S = await p.evaluate(() => [["用户 10:15：改颜色", "改颜色"], ["用户 5-01 10:15 私信：改颜色", "改颜色"], ["用户 9:05 DM：改颜色", "改颜色"], ["用户 5-02（评论）：3 处", "3 处"], ["用户 11:15 当面定的：改颜色", "改颜色"], ["用户 10:00–10:10：改颜色", "改颜色"], ["用户：「改颜色」", "「改颜色」"],
      ["用户 10:20 在卡上说要改", 0], ["用户研究：访谈提纲", 0], ["用户 5-03 10:20 说改颜色", 0], ["用户 10:05: 3 处", 0], ["用户 10:15：", 0]].map(([a, b]) => [a, App.sumPv(a), App.sumPv(a) === (b || a)]).filter(x => !x[2]));
    c.check("summaries lose the note in every form, and nothing else", !S.length, S);
    mk("sum", `书架隔板 ${K}`, "用户 10:15：隔板换成浅色。", "--who", "writer", "--category", "side", "--stage", "review", "--kind", "deliverable");
    if (phone) await c.tap("#tabbar button[data-k=quests]"); else await p.evaluate(() => { location.hash = "#page=side"; });
    const card = await c.until(() => p.evaluate(i => { const e = [...document.querySelectorAll(`#pagebody [data-item="${i}"]`)].find(x => x.textContent.includes("隔板换成浅色")); return e && e.innerText; }, ID("sum")), 9000);
    c.check("on the list card too", card && !card.includes("10:15"), card);
    await p.evaluate(() => { App.UI.lang = "en"; App.refreshPage(); }); await open(); await type(K); const he = await heads();
    c.check("English search", phone ? he[0] === "Items" && await p.textContent("#msearch .ms-cancel") === "Cancel" && /^All \d+/.test(await p.textContent("#msearch [data-sall]")) : he.includes("Items"), he); await c.shot("english");
  },
  async cleanup({ su }) { while (mine.length) { const id = mine.pop(); try { su("upsert-item", "--id", id, "--who", "writer", "--stage", "done"); } catch (e) { } } },
};
