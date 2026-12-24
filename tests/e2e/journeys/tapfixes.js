/* t-improve-merge batch 1: taps that did nothing, went to the wrong place, or lost what you typed.
 *   node tests/e2e/drive.js run tests/e2e/journeys/tapfixes.js --out <dir> [--views desk,phone] [--engines chromium,webkit]
 * Checks: #page= routes while the board is open (and cold on the phone), an unknown page lands on 首页 with address and rail in step;
 *   phone 更多: a schedule row opens its card and back returns to 更多, also through a DM; a task in review has 驳回 / 验收; Esc while composing keeps the card and dialog open;
 *   the reject and end dialogs keep the text when the board can't be reached and 重试 works, without writing the reason twice; 全部已读 can be undone for 4.5 s,
 *   letters that arrive during the hold stay unread, and leaving the page still sends it. Own cards per run and view. */
const RUN = Date.now().toString(36);
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=notes&lang=zh",
  async run(c) {
    const p = c.p, phone = c.view === "phone", tag = `${c.engine[0]}${c.view[0]}-${RUN}`;
    const ui = () => p.evaluate(() => ({ page: App.UI.page, item: App.UI.item || null, tab: document.body.dataset.mtab || null, hash: location.hash }));
    const item = async id => (await c.state()).items.find(i => i.id === id);
    const press = async sel => { if (phone && c.engine === "webkit") await p.click(sel); else await c.tap(sel); };   /* a WebKit touch tap on a plain div fires no click */
    const seen = sel => p.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false;
      const h = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(r.height / 2, 200)); return !!h && (e === h || e.contains(h)); }, sel);
    await p.evaluate(() => { localStorage.setItem("rt.lang", JSON.stringify("zh")); });   /* the fixture board starts in English; the texts below are the Chinese ones */
    const errs = []; p.on("pageerror", e => errs.push(String(e.message || e)));
    const mk = (id, title, kind, stage) => c.su("upsert-item", "--id", id, "--title", title, "--who", "smith", "--owner", "smith", "--category", "side", "--kind", kind, "--stage", stage, "--draft", "Draft body.", "--label", "v1");
    const T = `tf-t-${tag}`, X = `tf-x-${tag}`, S = `tf-s-${tag}`;
    mk(T, "点按修复：待验收的任务", "task", "review"); mk(X, "点按修复：要结束的卡", "task", "doing"); mk(S, "点按修复：日程里的卡", "task", "doing");
    c.su("schedule", "add", "--title", `日程 ${tag}`, "--kind", "task", "--rule", "daily 23:59", "--text", "e2e", "--agent", "smith", "--item", S);
    await c.until(() => p.evaluate(ids => ids.every(id => App.items().some(i => i.id === id)), [T, X, S]), 12000);

    /* 1 · page links */
    let u = await ui();
    c.check("cold #page=notes opens 笔记", u.page === "notes" && (!phone || u.tab === "page"), u);
    if (phone) { await c.tap("#tabbar button[data-k=dms]"); await c.sleep(600); }
    await p.evaluate(() => { location.hash = "#page=settings&tab=system"; }); await c.sleep(900); u = await ui();
    c.check("#page=settings&tab=system while open goes there", u.page === "settings" && (!phone || u.tab === "page") && await p.evaluate(() => App.UI.setTab === "system"), u);
    await p.evaluate(() => App.route("#page=review")); await c.sleep(900); u = await ui();
    c.check("「N 张等你审」 link goes to 首页 from 设置", u.page === "review" && (!phone || u.tab === "page"), u);
    if (phone) { await c.tap("#tabbar button[data-k=dms]"); await c.sleep(600); await p.evaluate(() => App.route("#page=review")); await c.sleep(900); u = await ui();
      c.check("… and from 对话", u.page === "review" && u.tab === "page", u); }
    await p.evaluate(() => { location.hash = "#page=nosuchpage"; }); await c.sleep(900); u = await ui();
    c.check("unknown page: 首页, address in step", u.page === "review" && /page=review/.test(u.hash), u);
    await p.evaluate(() => { location.hash = "#page=nosuchpage"; }); await p.reload({ waitUntil: "load" });
    await p.waitForFunction(() => window.App && App.ST && App.ST.meta && !document.getElementById("ut-splash"), null, { timeout: 15000 }); await c.sleep(900); u = await ui();
    c.check("unknown page, cold: 首页, address and rail in step", u.page === "review" && /page=review/.test(u.hash) && (phone || await p.evaluate(() => !!document.querySelector('#nav .nav-i.on[data-go="review"]'))), u);

    /* 2 · 更多: a schedule row */
    if (phone) {
      await c.tap("#tabbar button[data-k=more]"); await c.sleep(700);
      const row = `#cal [data-item="${S}"]`;
      await c.until(() => p.evaluate(s => !!document.querySelector(s), row), 5000);
      await p.evaluate(s => { const e = document.querySelector(s); if (e && !e.getClientRects().length) document.querySelectorAll("#cal button").forEach(b => { if (/更早|展开|更多|还有|more/i.test(b.textContent)) b.click(); }); }, row); await c.sleep(300);
      await p.evaluate(s => document.querySelector(s).scrollIntoView({ block: "center" }), row);
      await press(row); await c.sleep(900);
      c.check("schedule row opens its card on screen", (await ui()).item === S && await seen("#drawer .dw-top"), await ui());
      await c.shot("more-row-card");
      /* fixture cards carry no DM link, so tap one placed in the card: the same click route as any [data-chat] there */
      { await p.evaluate(() => { const b = document.createElement("button"); b.dataset.chat = "smith"; document.querySelector("#drawer").append(b); b.click(); }); await c.sleep(900);
        c.check("DM from that card is on screen", (await ui()).tab === "chat" && await seen("#right"));
        await p.goBack(); await c.sleep(900);
        c.check("back from the DM shows the card again", (await ui()).item === S && await seen("#drawer .dw-top"), await ui()); }
      await c.tap("#drawer .dw-back[data-close]"); await c.sleep(900); u = await ui();
      c.check("back returns to 更多", !u.item && u.tab === "menu" && await seen("#left") && !(await p.evaluate(() => document.body.classList.contains("sheet"))), u);
    }

    /* 3 · a task in review */
    const open = async id => { await p.evaluate(id => App.route("#item=" + id), id); await c.until(async () => (await ui()).item === id && await seen("#drawer"), 6000); await c.sleep(900); };
    await open(T);
    const acts = await p.evaluate(() => [...document.querySelectorAll("#drawer .dw-acts [data-act]")].filter(b => b.getClientRects().length).map(b => b.dataset.act));
    c.check("task in review: 驳回 and 验收 in the dock", acts.includes("reject") && acts.includes("approve"), acts);
    await c.shot("task-dock");

    /* 4 · Esc while the IME is composing */
    await p.focus("#drawer .composer textarea");
    const imeEsc = () => p.evaluate(() => { const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, isComposing: true }); document.activeElement.dispatchEvent(e); });
    await imeEsc(); await c.sleep(500);
    c.check("Esc while composing keeps the card", (await ui()).item === T);
    if (c.engine === "chromium") {
      const cdp = await p.context().newCDPSession(p);
      await cdp.send("Input.imeSetComposition", { text: "ni", selectionStart: 2, selectionEnd: 2 });
      await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 229 });
      await c.sleep(500); c.check("real composition (CDP): card still open", (await ui()).item === T);
      await cdp.send("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 }); await cdp.detach();
    }
    await p.fill("#drawer .composer textarea", "");

    /* 5 · reject dialog: names, missing reason, no connection */
    /* fail POST /api/action in the page itself: Playwright's WebKit lets fetches slip past page.route. how = "net" (no connection) | "502" (a proxy's HTML page); only = that action kind */
    const breakNet = (how, only) => p.evaluate(([how, only]) => { const real = window.__fetch || (window.__fetch = window.fetch); window.fetch = !how ? real : (u, o) => (String(u).includes("/api/action") && (!only || JSON.parse(o.body).kind === only)
      ? how === "net" ? Promise.reject(new TypeError("Load failed")) : Promise.resolve(new Response("<h1>Bad gateway</h1>", { status: 502 })) : real(u, o)); }, [how || "", only || ""]);
    await breakNet("net");
    await c.tap('#drawer .dw-acts [data-act="reject"]'); await c.sleep(700);
    const dlg = () => p.evaluate(() => { const m = document.querySelector("#modal"), ok = m.querySelector("[data-ok]"), ta = m.querySelector("textarea"); return { open: !m.hidden, text: m.textContent, ok: ok && ok.textContent, off: ok && ok.disabled, val: ta && ta.value, toast: document.querySelector("#toast").hidden ? "" : document.querySelector("#toast").textContent }; });
    let d = await dlg();
    c.check("reject dialog names the card and who gets it back", d.open && /待验收的任务/.test(d.text) && /退回给/.test(d.text), d.text);
    c.check("no reason: the button says so and is off", d.off === true && /写一句原因/.test(d.ok), d.ok);
    await c.shot("reject-empty");
    await p.focus("#modal textarea"); await imeEsc(); await c.sleep(300); c.check("Esc while composing keeps the dialog", (await dlg()).open);
    await p.fill("#modal textarea", "标题太长，缩到一行"); d = await dlg(); c.check("a reason turns the button on", d.off === false && d.ok === "驳回", d.ok);
    await c.tap("#modal [data-ok]"); await c.until(async () => (await dlg()).ok === "重试", 5000); d = await dlg();
    c.check("no connection: dialog, text and 重试 stay, plain words", d.open && d.val === "标题太长，缩到一行" && d.ok === "重试" && /没连上看板/.test(d.toast), d);
    await c.shot("reject-offline");
    await breakNet(); await c.tap("#modal [data-ok]");
    c.check("重试 sends it once and closes", await c.until(async () => { const it = await item(T); return !(await dlg()).open && it.stage === "doing" && it.thread.filter(e => (e.text || "").includes("标题太长，缩到一行")).length === 1; }, 9000), (await item(T)).thread.slice(-2));

    /* 6 · end-card dialog: the reason lands, the close fails, a retry does not write it twice */
    await open(X);
    await breakNet("502", "done");
    const cl = await p.evaluate(() => { const b = [...document.querySelectorAll('#drawer [data-act="close"]')].find(b => b.getClientRects().length); if (b) b.scrollIntoView({ block: "center" }); return !!b; });
    if (!cl) { const m = await p.$("#drawer [data-more], #drawer .dw-more"); if (m) { await m.click(); await c.sleep(400); } }
    await p.evaluate(() => { const b = [...document.querySelectorAll('[data-act="close"]')].find(b => b.getClientRects().length) || document.querySelector('[data-act="close"]'); if (b) b.click(); }); await c.sleep(600);
    await p.fill("#modal textarea", "方向变了，先不做"); await c.tap("#modal [data-ok]"); await c.until(async () => (await dlg()).ok === "重试", 6000); d = await dlg();
    c.check("end dialog: a 502 page keeps it open with the reason", d.open && d.val === "方向变了，先不做" && /没连上看板/.test(d.toast), d);
    await breakNet(); await c.tap("#modal [data-ok]");
    c.check("retry ends the card, reason written once", await c.until(async () => { const it = await item(X); return it.stage === "done" && it.thread.filter(e => (e.text || "").includes("方向变了，先不做")).length === 1; }, 9000), (await item(X)).stage);
    await c.sleep(1200);
    await p.evaluate(() => { const o = document.querySelector("#fx-mc, .mc"); if (o && o.click) o.click(); }); await c.sleep(1500);

    /* 7 · Esc outside a composition still closes */
    if (!phone) { await open(T); await p.keyboard.press("Escape"); await c.sleep(600); c.check("plain Esc still closes the card", !(await ui()).item); }

    /* 8 · 全部已读 */
    const Y = `tf-m-${tag}`; mk(Y, "点按修复：信件", "task", "doing");
    for (let i = 0; i < 3; i++) c.su("reply", Y, "smith", `信 ${i} ${tag}`);
    const srv = async () => (await c.state()).mail.filter(m => m.item === Y), un = () => p.evaluate(id => App.ST.mail.filter(m => m.item === id && !m.read).length, Y);
    await c.until(async () => (await un()) >= 3, 12000); const n0 = await un(), m0 = await p.evaluate(() => App.mailUnread());
    await p.evaluate(() => App.route("#page=mail")); await c.sleep(1000);
    await c.tap("#pagebody [data-mailall]"); await c.sleep(500);
    c.check("全部已读: read here, undo pill on screen", (await un()) === 0 && (await p.evaluate(() => App.mailUnread())) === 0 && await seen("#rda-undo"), { left: await un() });
    await c.shot("readall-undo");
    c.check("… the server has not heard yet", (await srv()).every(m => !m.read));
    c.su("reply", Y, "smith", `到得晚的信 ${tag}`); await c.until(async () => (await un()) === 1, 3500);
    c.check("a letter arriving during the hold stays unread, the rest stay read after the poll", (await un()) === 1, await un());
    await c.tap("[data-rda-undo]"); await c.sleep(500);
    c.check("撤销: all unread again, number back", (await un()) === n0 + 1 && (await p.evaluate(() => App.mailUnread())) === m0 + 1, { un: await un(), n: await p.evaluate(() => App.mailUnread()), m0 });
    await c.sleep(5000); c.check("undone = nothing was sent", (await srv()).every(m => !m.read));
    await c.tap("#pagebody [data-mailall]"); await c.sleep(300); const lateFrom = Date.now();
    c.check("left alone: sent after the hold", await c.until(async () => (await srv()).every(m => m.read), 9000) && Date.now() - lateFrom > 3500, Date.now() - lateFrom);
    /* opened during the hold = read for good; undo gives back only the others */
    const Z = `tf-z-${tag}`; mk(Z, "点按修复：另一张", "task", "doing");
    c.su("reply", Z, "smith", `另一封 ${tag}`); c.su("reply", Y, "smith", `再一封 ${tag}`); await c.until(async () => (await un()) === 1 && p.evaluate(id => App.ST.mail.some(m => m.item === id && !m.read), Z), 8000);
    if (!phone) {   /* from the mailbox drop-down: the pill sits above it, and undo keeps it open */
      await p.evaluate(() => App.go("review")); await c.sleep(700); await c.tap('[data-h="mail"]'); await c.sleep(700);
      await c.tap("#mailbox [data-mailall]"); await c.sleep(500);
      c.check("mailbox drop-down: undo pill on top", await seen("#rda-undo")); await c.shot("readall-mailbox");
      await c.tap("[data-rda-undo]"); await c.sleep(500); c.check("… undo brings them back, drop-down still open", (await un()) === 1 && await seen("#mailbox"));
      await p.keyboard.press("Escape"); await c.sleep(400); await p.evaluate(() => App.go("mail")); await c.sleep(700);
    }
    await c.tap("#pagebody [data-mailall]"); await c.sleep(200); await p.evaluate(id => App.openItem(id), Z); await c.sleep(500); await p.evaluate(() => document.querySelector("[data-rda-undo]").click());
    c.check("opened during the hold: read for good, the others come back", await c.until(async () => { const m = (await c.state()).mail; return m.filter(x => x.item === Z).every(x => x.read) && m.some(x => x.item === Y && !x.read); }, 6000) && (await un()) === 1);
    await p.evaluate(() => App.closeItem()); await c.sleep(700);
    c.su("reply", Y, "smith", `离开前的信 ${tag}`); await c.until(async () => (await un()) === 2, 8000);
    await c.tap("#pagebody [data-mailall]"); await c.sleep(300); await p.reload({ waitUntil: "load" });
    c.check("leaving during the hold still sends it", await c.until(async () => (await srv()).every(m => m.read), 6000));
    const real = errs.filter(e => !/access control checks|Load failed|cancelled/i.test(e)); c.check("no page errors", !real.length, real);
  },
};
