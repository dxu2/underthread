/* t-improve-merge batch 3 (2026-12-23): the card detail.
 *  - a long card draws its newest 40 entries plus the current draft; 「更早的 / 中间还有 N 条」 adds more and keeps your place; a search hit and a new
 *    reply outside the drawn part are found; another teammate's status does not redraw the card, one working on it does
 *  - phone: tables with 3+ columns become one block per row, 2-column ones stay tables; pictures in two columns; a two-line title;
 *    复制 on the label's line at the right; the 稍后 menu opens without a ring, the first key brings it back
 *   node tests/e2e/drive.js run tests/e2e/journeys/detail3.js --out <dir> [--views desk,phone] [--engines chromium,webkit] */
const fs = require("fs"), path = require("path"), RUN = Date.now().toString(36);
const PNG = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAHklEQVR42mP4z8DwnwJMHYDSDKMGjBowasCoAZQCAOCFP8Fq2ZMCAAAAAElFTkSuQmCC";
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=review&lang=zh",
  async run(c) {
    const p = c.p, phone = c.view === "phone", tag = `${c.engine[0]}${c.view[0]}-${RUN}`, id = `d3-${tag}`, id2 = `d3b-${tag}`, word = `zq${tag.replace(/-/g, "")}`;
    const errs = []; p.on("pageerror", e => errs.push(String(e.message || e)));
    const tap = async sel => { const l = p.locator(sel).first(); phone ? await l.tap() : await l.click(); };
    const n = q => p.evaluate(s => document.querySelectorAll(s).length, q), ents = () => n("#drawer .cs > [data-ti], #drawer .cs > [data-vkey]");
    const open = async i => { await p.evaluate(k => { if (App.UI.item) App.closeItem(); App.openItem(k); }, i); await c.until(() => p.evaluate(k => { const x = App.ST.items.find(q => q.id === k); return !!x && !x.slim && !!document.querySelector("#drawer .cs-card.draftc") && !document.querySelector("#drawer [data-sk]"); }, i), 12000); await c.sleep(900); };
    const btn = () => p.evaluate(() => [...document.querySelectorAll("#drawer .dw-older")].map(b => [b.dataset.dwOlder, +(b.textContent.match(/\d+/) || [0])[0]]));

    /* two cards: a long thread after an early draft, and one with tables, pictures and a long title */
    c.su("upsert-item", "--id", id, "--title", `长卡 ${tag}`, "--who", "smith", "--owner", "smith", "--category", "side", "--kind", "plan", "--stage", "todo", "--summary", "s");
    for (let i = 1; i <= 15; i++) c.su("reply", id, "smith", i === 2 ? `最早 ${word}` : `前 ${i} 号`);
    c.su("upsert-item", "--id", id, "--who", "smith", "--stage", "review", "--draft", "唯一的草稿", "--label", "v1");
    for (let i = 1; i <= 75; i++) c.su("reply", id, "smith", `后 ${i} 号`);
    const dir = path.join(c.SCRATCH, "work", "e2e-d3"); fs.mkdirSync(dir, { recursive: true });
    const pics = [1, 2, 3].map(i => { const f = `work/e2e-d3/${tag}-${i}.png`; fs.writeFileSync(path.join(c.SCRATCH, f), Buffer.from(PNG, "base64")); return f; });
    const draft = ["| 线材 | 颜色和用量说明 | 针法和密度说明 | 提醒 |", "|---|---|---|---|", "| 粗棉线 | 米白做底、深红勾边，一个杯垫大约用掉二十克，多备一小团更稳 | 底部用短针绕圈往外加，边缘换成长针，密度松一点会更平整 | 收尾的线头藏进背面，水洗以前先用温水泡一会儿再轻轻压干 |", "", "| 项 | 数 |", "|---|---|", "| 杯垫 | 366 |"].join("\n");
    c.su("upsert-item", "--id", id2, "--title", "一个相当长的标题：手机上原来只露出前面八个字，现在两行能看全", "--who", "smith", "--owner", "smith", "--category", "side", "--kind", "plan", "--stage", "review", "--draft", draft, "--label", "v1: 加了一张四列的表和三张图还有别的");
    c.su("reply", id2, "smith", "三张图", ...pics.flatMap(f => ["--attach", f]));
    await c.until(() => p.evaluate(([a, b]) => ((App.ST.items.find(k => k.id === a) || {}).thread_n || 0) >= 90 && ((App.ST.items.find(k => k.id === b) || {}).thread || []).some(e => (e.attachments || []).length === 3), [id, id2]), 20000);

    /* 1 · the long card */
    await open(id); c.check("90 unread replies: opens at the first unread one, drawn", await p.evaluate(() => /前 1 号/.test(document.querySelector("#drawer .cs").innerText)));
    await c.sleep(2500); await open(id); const e0 = await ents(), b0 = await btn();
    c.check("long card: newest 40 and the draft are drawn, two buttons say what is left", e0 <= 60 && await n("#drawer .cs-card.draftc") === 1 && b0.length >= 1 && b0.some(b => b[0] === "gap" && b[1] > 20), [e0, b0]);
    c.check("the newest entry is there", await p.evaluate(() => document.querySelector("#drawer .cs").innerText.includes("后 75 号")));
    const nx = await p.evaluate(() => { const b = document.querySelector('#drawer [data-dw-older="gap"]'), sc = document.querySelector("#drawer .dw-scroll"); sc.dispatchEvent(new WheelEvent("wheel")); sc.scrollTop += b.getBoundingClientRect().top - 300; let x = b.nextElementSibling; while (!x.dataset.ti) x = x.nextElementSibling; return x.dataset.ti; });
    await c.sleep(300); const top = () => p.evaluate(t => Math.round(document.querySelector(`#drawer .cs > [data-ti="${t}"]`).getBoundingClientRect().top), nx), y0 = await top();
    await c.shot("long-gap"); await tap('#drawer [data-dw-older="gap"]'); await c.sleep(500);
    c.check("a tap draws more and keeps the entry under the button in place", await ents() > e0 + 20 && Math.abs(await top() - y0) <= 2, [await ents(), y0, await top()]);
    const mark = () => p.evaluate(() => { document.querySelector("#drawer .cs").__d3 = 1; }), kept = () => p.evaluate(() => !!document.querySelector("#drawer .cs").__d3);
    await mark(); c.su("set-agent", "artist", "--status", "working", "--activity", `别的事 ${tag}`); await c.until(() => p.evaluate(t => (App.ST.agents.artist.activity || "").includes(t), tag), 9000); await c.sleep(600);
    c.check("another teammate's status leaves the card alone", await kept());
    c.su("set-agent", "artist", "--status", "working", "--item", id, "--activity", "在这张卡上"); await c.until(async () => !(await kept()), 9000);
    c.check("a teammate working on this card does redraw it", !(await kept())); c.su("set-agent", "artist", "--status", "idle");
    const tid = await p.evaluate(([i, w]) => App.ST.items.find(k => k.id === i).thread.find(e => (e.text || "").includes(w)).id, [id, word]);
    await p.evaluate(() => App.closeItem()); await c.sleep(500); await p.evaluate(([i, w, t]) => App.seekItem(i, { ti: 1, tid: t, q: w, nth: 0 }), [id, word, tid]);
    c.check("a search hit outside the drawn part is drawn and on screen", await c.until(() => p.evaluate(w => { const m = document.querySelector("#drawer .seek-blk"); if (!m || !m.innerText.includes(w)) return false; const r = m.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }, word), 9000));
    await open(id); for (let i = 0; i < 6 && (await btn()).length; i++) { await p.evaluate(() => document.querySelector("#drawer .dw-older").scrollIntoView({ block: "center" })); await tap("#drawer .dw-older"); await c.sleep(300); }
    const order = await p.evaluate(() => [...document.querySelectorAll("#drawer .cs [data-ti]")].map(e => (/后 (\d+) 号/.exec(e.innerText) || [])[1]).filter(Boolean).join());
    c.check("tapping on, every entry is there in order", !(await btn()).length && order === Array.from({ length: 75 }, (_, i) => i + 1).join(), await btn());

    /* times are whole seconds; a fast machine writes many replies in the draft's own second, and they stood above the draft (CI, 12-24) */
    const tie = await p.evaluate(i => { const it = App.ST.items.find(k => k.id === i), th = it.thread, keep = [th.map(e => e.t), it.draft_at], s = th.findIndex(e => /submitted for review/.test(e.text));
      th.forEach(e => { e.t = th[s].t; }); it.draft_at = th[s].t; App.closeItem(); App.openItem(i);
      const num = k => +(document.querySelector(`#drawer [data-dw-older="${k}"]`)?.textContent.match(/\d+/) || [0])[0], r = { slim: !!it.slim, above: num("a"), sub: s, gap: num("gap") }; th.forEach((e, k) => { e.t = keep[0][k]; }); it.draft_at = keep[1]; return r; }, id);
    c.check("replies of the same second as the draft stay under it", !tie.slim && tie.above === tie.sub && tie.gap === 35, tie);

    /* 2-5, 7, 8 */
    await open(id2); await c.sleep(2500); await open(id2); await mark();   /* read once, so that no unread marks change under it */
    c.su("set-agent", "artist", "--status", "idle", "--activity", `又一件 ${tag}`); await c.until(() => p.evaluate(t => (App.ST.agents.artist.activity || "").includes("又一件 " + t), tag), 9000); await c.sleep(600);
    c.check("the first refresh after opening does not redraw it either", await kept());
    const g = await p.evaluate(() => { const T = [...document.querySelectorAll("#drawer .tbl")], a = document.querySelector("#drawer .atts:has(.lb-th ~ .lb-th)"), R = [...a.querySelectorAll(".lb-th")].map(x => x.getBoundingClientRect()), h = document.querySelector("#drawer .draftc > .cs-h"), l = h.querySelector(".dlabel").getBoundingClientRect(), k = h.querySelector("[data-copy-v]").getBoundingClientRect();
      return { t: T.map(w => [w.classList.contains("tbl-rows"), w.scrollWidth - w.clientWidth, (w.querySelector("td[data-l]") || { dataset: {} }).dataset.l || ""]), im: R.map(r => [Math.round(r.x), Math.round(r.y), Math.round(r.width)]), copy: [Math.round(h.getBoundingClientRect().right - k.right), Math.abs(l.y + l.height / 2 - k.y - k.height / 2) < 6], hang: document.querySelector("#drawer .dw-scroll").scrollWidth - document.querySelector("#drawer .dw-scroll").clientWidth }; });
    c.check(phone ? "4 columns: one block per row; 2 columns: still a table" : "desk: both stay tables", g.t[0][0] === phone && !g.t[1][0] && g.t[1][1] <= 1 && (!phone || (g.t[0][1] <= 1 && g.t[0][2] === "线材")), g.t);
    c.check("复制 is on the label's line, at the right", g.copy[0] <= 1 && g.copy[1], g.copy); c.check("no sideways scroll", g.hang <= 0, g.hang);
    if (phone) c.check("three pictures: two columns", g.im[0][1] === g.im[1][1] && g.im[1][0] > g.im[0][0] && g.im[2][1] > g.im[0][1] && g.im[2][0] === g.im[0][0], g.im);
    await p.evaluate(() => { const s = document.querySelector("#drawer .dw-scroll"); s.dispatchEvent(new WheelEvent("wheel")); s.scrollTop = 260; }); await c.sleep(600); await c.shot("detail");
    if (phone) { const h = await p.evaluate(() => { const e = document.querySelector("#drawer .dw-ht"), s = document.querySelector("#drawer select[data-f=category]").getBoundingClientRect(), r = e.getBoundingClientRect(); return [Math.round(r.height / parseFloat(getComputedStyle(e).lineHeight)), e.scrollHeight - e.clientHeight, Math.round(r.right - s.left), Math.round(s.width)]; }); c.check("header: the title has two lines, beside a small category", h[0] === 2 && h[2] <= 0 && h[3] < 80, h); }
    await tap("#drawer [data-snz-btn]"); await c.until(() => p.evaluate(() => !!document.querySelector(".snz-pop")), 4000); await c.sleep(300);
    const z = () => p.evaluate(() => { const a = document.activeElement, r = document.querySelector("[data-snz-p=reply]"), [b, s] = r ? r.children : []; return { on: a.dataset.snzP || "", ring: getComputedStyle(a).outlineStyle, left: r ? Math.round(s.getBoundingClientRect().left - b.getBoundingClientRect().left) : 0 }; });
    const z1 = await z(); c.check("稍后: focus on the first line, no ring; the explanation starts under the name", z1.on && z1.ring === "none" && z1.left === 0, z1); await c.shot("later");
    await p.keyboard.press("ArrowDown"); await c.sleep(500); const z2 = await z(); c.check("a key brings the ring back", z2.on && z2.on !== z1.on && z2.ring !== "none", z2);
    await p.keyboard.press("Escape"); await c.sleep(400);
    c.check("no page errors", !errs.length, errs);
    for (const i of [id, id2]) c.su("upsert-item", "--id", i, "--stage", "done");
  },
  cleanup() { },
};
