/* r-improve-1203 P4: a poll carries the end of each card's thread, no older drafts and the text of the last 3 daily reports.
 *   node tests/e2e/drive.js run tests/e2e/journeys/slimpoll.js --out <dir> [--views desk,phone] [--engines chromium,webkit]
 * Checks: a long open card shows every message and both drafts once opened; messages that arrive while it is open are added in order, also more
 *   than one poll carries at once; whoever has scrolled up keeps their place; ⌘K finds an old message and lands on it; an old daily report
 *   opens; a page whose card copy cannot be fetched says so and keeps the newest messages. Own card per run and view. */
const RUN = Date.now().toString(36);
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=review&lang=zh",
  async run(c) {
    const p = c.p, tag = `${c.engine[0]}${c.view[0]}-${RUN}`, id = `sp-${tag}`, word = `zq${tag.replace(/-/g, "")}`;
    const errs = []; p.on("pageerror", e => errs.push(String(e.message || e)));
    c.su("upsert-item", "--id", id, "--title", `长卡 ${tag}`, "--who", "smith", "--owner", "smith", "--category", "side", "--kind", "plan", "--stage", "review", "--draft", "第一版草稿", "--label", "v1");
    c.su("reply", id, "smith", `最早的一句 ${word}`);
    c.su("upsert-item", "--id", id, "--who", "smith", "--stage", "review", "--draft", "第二版草稿", "--label", "v2");
    for (let i = 1; i <= 28; i++) c.su("reply", id, "smith", `消息 ${i} 号`);
    for (let d = 1; d <= 5; d++) c.su("report", "--text", `# 日报 2026-02-0${d}\n\n正文 ${tag} 第 ${d} 天`, "--date", `2026-02-0${d}`);
    const card = () => p.evaluate(i => { const x = App.ST.items.find(k => k.id === i); return x && { slim: x.slim || 0, n: (x.thread || []).length, total: x.thread_n, vers: (x.versions || []).length }; }, id);
    const said = () => p.evaluate(() => [...document.querySelectorAll("#drawer .cs [data-ti]")].map(e => (/消息 (\d+) 号/.exec(e.innerText) || [])[1]).filter(Boolean).map(Number));
    await c.until(() => p.evaluate(i => ((App.ST.items.find(k => k.id === i) || {}).thread_n || 0) >= 30, id), 15000);
    const c0 = await card(); c.check("the poll carries only the end of the thread", c0.slim === 1 && c0.n < 25 && c0.total >= 30, c0);

    /* 1 · open: everything is there */
    await p.evaluate(i => App.openItem(i), id);
    await c.until(async () => !(await card()).slim, 10000); await c.sleep(400);
    let s = await said(); const upto = n => Array.from({ length: n }, (_, i) => i + 1).join();
    c.check("opened: all 28 messages in order, the first one too", s.join() === upto(28) && await p.evaluate(w => document.querySelector("#drawer .cs").innerText.includes(w), word), s);
    c.check("both drafts are there", await p.evaluate(() => document.querySelectorAll("#drawer .cs-card.draftc").length) === 2);
    await c.shot("long-card-open");

    /* 2 · new messages while it is open; reading further up stays put */
    c.su("reply", id, "smith", "消息 29 号"); await c.until(async () => (await said()).length === 29, 10000);
    c.check("a new message is added", (await said()).join() === upto(29) && !(await card()).slim, await card());
    await p.evaluate(() => { const sc = document.querySelector("#drawer .dw-scroll"); sc.dispatchEvent(new WheelEvent("wheel")); sc.scrollTop = 300; }); await c.sleep(300);
    const at = () => p.evaluate(() => { const sc = document.querySelector("#drawer .dw-scroll"), e = [...sc.querySelectorAll("[data-ti]")].find(x => /消息 5 号/.test(x.innerText)); return Math.round(e.getBoundingClientRect().top); });
    const y0 = await at();
    c.su("reply", id, "smith", "消息 30 号"); await c.until(async () => (await said()).length === 30, 10000); await c.sleep(300);
    c.check("a reader further up keeps their place", Math.abs(await at() - y0) <= 2, [y0, await at()]);

    /* 3 · more new messages in one go than a poll carries */
    await p.context().setOffline(true); for (let i = 31; i <= 56; i++) c.su("reply", id, "smith", `消息 ${i} 号`); await p.context().setOffline(false);
    await c.until(async () => (await said()).length === 56, 45000);
    c.check("26 messages at once: none missing", (await said()).join() === upto(56), (await said()).length);
    await p.evaluate(() => App.closeItem ? App.closeItem() : document.querySelector("#drawer [data-close]").click()); await c.sleep(600);

    /* 4 · search finds an old message on a fresh page and lands on it */
    await p.evaluate(() => { location.hash = "#page=review"; }); await p.reload({ waitUntil: "load" });
    await p.waitForFunction(() => window.App && App.ST && App.ST.meta && !document.getElementById("ut-splash"), null, { timeout: 15000 });
    await p.evaluate(([i, w]) => { window.__sp = [i, w]; App.seekItem(i, { ti: 0, tid: "", q: w, nth: 0 }); }, [id, word]);   /* the id is filled in below; this only opens the card */
    await c.until(async () => !(await card()).slim, 10000);
    const tid = await p.evaluate(([i, w]) => App.ST.items.find(k => k.id === i).thread.find(e => e.text.includes(w)).id, [id, word]);
    await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.App && App.ST && App.ST.meta && !document.getElementById("ut-splash"), null, { timeout: 15000 });
    await p.evaluate(([i, w, t]) => App.seekItem(i, { ti: 0, tid: t, q: w, nth: 0 }), [id, word, tid]);
    await c.until(() => p.evaluate(w => { const m = document.querySelector("#drawer .seek-blk"); return !!m && m.innerText.includes(w); }, word), 8000);
    c.check("a search hit on an old message lands on it", await p.evaluate(w => { const m = document.querySelector("#drawer .seek-blk"); if (!m || !m.innerText.includes(w)) return false; const r = m.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }, word));
    await p.evaluate(() => document.querySelector("#drawer [data-close]").click()); await c.sleep(500);

    /* 5 · an old daily report */
    await p.evaluate(() => { location.hash = "#page=reports"; }); await c.sleep(900);
    const rid = await p.evaluate(() => App.ST.reports.filter(r => r.date === "2026-02-01").pop().id);
    c.check("its text is not in the poll", await p.evaluate(i => !/正文/.test(App.ST.reports.find(r => r.id === i).body), rid));
    await p.evaluate(i => document.querySelector(`[data-rep="${i}"]`).click(), rid);
    await c.until(() => p.evaluate(t => document.querySelector("#pagebody").innerText.includes(`正文 ${t} 第 1 天`), tag), 8000);
    c.check("opened, the old report shows its text", await p.evaluate(t => document.querySelector("#pagebody").innerText.includes(`正文 ${t} 第 1 天`), tag), await p.evaluate(() => [App.UI.page, App.UI.openRep, document.querySelector("#pagebody").innerText.slice(0, 300)]));

    /* 6 · the card's copy cannot be fetched */
    await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.App && App.ST && App.ST.meta && !document.getElementById("ut-splash"), null, { timeout: 15000 });
    await p.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => /\/api\/item/.test(String(u)) ? Promise.reject(new TypeError("offline")) : f(u, o); });
    await p.evaluate(i => App.openItem(i), id);
    await c.until(() => p.evaluate(() => !!document.querySelector("#drawer .sk-fail")), 8000);
    c.check("no copy: says so, newest message is there", (await said()).includes(56) && await p.evaluate(() => /更早的内容没加载出来|Earlier messages did not load/.test((document.querySelector("#drawer .sk-fail") || {}).innerText || "")), [await said(), await p.evaluate(() => [App.UI.item, (document.querySelector("#drawer .sk-fail") || {}).innerText])]);
    c.check("no page errors", !errs.length, errs);
  },
  cleanup() { },
};
