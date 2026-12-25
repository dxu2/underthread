/* t-improve-merge batch 10: the desk's team list, board, production line and a card's contents list.
 *  - 「排队 N」 leaves out parked ideas and lists them apart; in the desk rail it is a small numbered button on the avatar (r-improve-1206 P3, 1211 P2)
 *  - 待办 counts work, not standing cards; those fold into one row that opens, opens its cards, remembers, and never hides one that waits on you (1214 P2)
 *  - empty board columns are narrow and still take a dropped card; 完成 says 近 7 天 (1214 P5); platforms with no card draw no box (1214 P3)
 *  - Team: the manager is 「在线 · 上一件」, not busy with an old job (1218 P3); 制作线: one line instead of a 「推断」 on every card (1209 P3), no 「已排 0 天」 (1212 P5)
 *  - desk card: the contents list is a pill in the top bar that covers no text; Esc, a scroll, a pick and a click elsewhere close it (1203 P2)
 *   node tests/e2e/drive.js run tests/e2e/journeys/deskboard.js --out <dir> [--views desk,phone] [--engines chromium,webkit]
 * Own cards per run and view. */
const cp = require("child_process"), RUN = Date.now().toString(36);
const SEED = `
import json,sys,datetime as dt
import stateutil as S
a=json.load(sys.stdin); n=dt.datetime.now().astimezone(); T=lambda h:(n-dt.timedelta(hours=h)).isoformat(timespec="seconds")
with S.mutate() as st:
    m=st["agents"]["manager"]; m["last_seen"]=T(0); m["activity_at"]=T(5)
    for i in st["items"]:
        if i["id"]==a["plat"]: i["platforms"]=["xhs"]
`;
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=review&lang=zh",
  async run(c) {
    const p = c.p, phone = c.view === "phone", K = `${c.engine[0]}${c.view[0]}${RUN}`, ev = (f, a) => p.evaluate(f, a), id = x => `db-${K}-${x}`;
    const up = (x, title, owner, cat, kind, stage, ...more) => c.su("upsert-item", "--id", id(x), "--title", title, "--who", owner, "--owner", owner, "--category", cat, "--kind", kind, "--stage", stage, ...more);
    const boot = async (lang, page = "review") => { await p.goto(`${c.BASE}/#page=${page}&lang=${lang}`); await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => !document.getElementById("ut-splash") && window.App && App.ST && App.ST.meta, null, { timeout: 15000 }); await c.sleep(700); };
    const go = async pg => { await ev(x => App.go(x), pg); await c.sleep(800); };
    const counts = () => ev(() => ({ ideas: App.ST.items.filter(i => i.owner === "artist" && !i.archived && i.stage === "todo" && i.kind === "plan").length, q: App.queueOf("artist").map(i => i.id), todo: App.ST.items.filter(i => !i.archived && App.laneOf(i) === "todo").length, st: App.ST.items.filter(i => !i.archived && App.laneOf(i) === "standing").length }));
    await boot("zh"); const b0 = await counts();

    up("work", "阳台番茄搭架子", "artist", "side", "task", "todo"); up("plat", "番茄打顶小视频", "writer", "side", "deliverable", "todo");
    up("idea", "点子：窗台香草角", "artist", "side", "plan", "todo");
    up("s1", "常驻 · 每周浇水提醒", "artist", "ongoing", "task", "doing"); up("s2", "常驻 · 绿植施肥记录", "ops", "ongoing", "task", "doing");
    up("s3", "常驻 · 每周采购", "ops", "ongoing", "question", "review", "--draft", "这周要不要买土？");
    const HS = ["结论", "架子怎么搭", "什么时候打顶", "常见问题", "下周要做的"], P = "这一段写得长一点，用来看草稿的正文右边有没有被目录盖住，每一行都要能读到头。".repeat(7);
    up("doc", "阳台番茄从育苗到收获的种植说明，标题也写得长一点看看顶栏放不放得下", "writer", "side", "deliverable", "review", "--draft", HS.map(h => `## ${h}\n\n${P}`).join("\n\n"), "--label", "v1");
    c.su("set-agent", "manager", "--status", "working", "--activity", "整理了周末的采购单");
    cp.execFileSync("python3", ["-c", SEED], { cwd: c.SCRATCH, input: JSON.stringify({ plat: id("plat") }) });

    for (const lang of ["zh", "en"]) {
      const zh = lang === "zh", L = s => `${lang}: ${s}`; await boot(lang); await c.until(() => ev(i => App.ST.items.some(x => x.id === i), id("doc")), 9000);

      /* the queue: work yes, ideas and standing cards no */
      const n = await counts(), q = b0.q.length + 1;
      c.check(L("the queue counts work, not the parked idea or the standing card"), n.q.length === q && n.q.includes(id("work")) && !n.q.includes(id("idea")) && !n.q.includes(id("s1")), n.q);
      c.check(L("待办 grew by the work only, 常驻 by the two resting ones"), n.todo === b0.todo + 3 && n.st === b0.st + 2, [b0, n]);
      if (!phone) {
        const d = await ev(() => { const b = document.querySelector('#team .tq-n[data-aq="artist"]'), r = b.closest(".team-i"); r.scrollIntoView({ block: "center" }); const R = e => e.getBoundingClientRect(), hit = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1, q = R(b), av = R(r.querySelector(".av"));
          return { t: b.textContent, l: b.getAttribute("aria-label"), tag: b.tagName, clash: [...r.querySelectorAll(".nmt,.st,.tn,.du,.av > i,.av .wk,.av .tool")].filter(e => e.offsetWidth && hit(q, R(e))).map(e => e.className), on: hit(q, av), corner: q.left > av.left + av.width / 2 && q.top < av.top + av.height / 2, chip: !!r.querySelector(".aq") }; });
        c.check(L("rail: a small number on the avatar's top right, with a spoken name, over nothing else"), d.t === String(q) && d.l === (zh ? `排队 ${q}` : `${q} queued`) && d.tag === "BUTTON" && d.on && d.corner && !d.clash.length && !d.chip, d);
        await c.sleep(700);   /* the rail's own scroll has to end: a scroll closes the list */
        await ev(() => document.querySelector('#team .tq-n[data-aq="artist"]').focus({ preventScroll: true })); await p.keyboard.press("Enter"); await c.sleep(400);
        const pop = await ev(() => { const x = document.querySelector(".aq-pop"); return x && { h: x.querySelector(".aq-pk").textContent, t: x.innerText, f: x.contains(document.activeElement) }; });
        c.check(L("Enter opens the list; ideas are under their own heading"), !!pop && pop.h === (zh ? "搁置的点子 " : "Parked ideas ") + (b0.ideas + 1) && pop.t.includes("窗台香草角") && pop.f, pop); await c.shot(`queue-${lang}`);
        await p.keyboard.press("Escape"); await c.sleep(300); c.check(L("Esc closes it, focus is back on the number"), await ev(() => !document.querySelector(".aq-pop") && document.activeElement.matches('.tq-n[data-aq="artist"]')));
      } else {
        const h = await ev(() => { const x = document.querySelector("#officebox .hv-st"), t = x && x.parentElement, r = t && t.getBoundingClientRect(), g = document.createRange(); if (!x) return null; g.selectNodeContents(t); const q = g.getBoundingClientRect(), b = t.closest("button, [data-hf], a") || t.parentElement, k = b.getBoundingClientRect(); return { t: t.textContent, in: q.left >= k.left && q.right <= k.right, rows: Math.round(q.height) }; });
        c.check(L("home tile: the standing ones are named apart and fit"), !!h && h.t.includes(zh ? `另 ${n.st} 常驻` : `${n.st} ongoing`) && h.in, h); await c.shot(`home-${lang}`);
      }

      /* the board */
      await ev(() => localStorage.removeItem("rt.standOpen.board")); await go("board");
      const col = () => ev(() => { const C = s => { const e = document.querySelector(`[data-drop="${s}"]`); return { n: +e.querySelector(".col-h").lastElementChild.textContent, h: e.querySelector(".col-h").innerText, ids: [...e.querySelectorAll("[data-item]")].map(x => x.dataset.item), w: Math.round(e.getBoundingClientRect().width), none: e.classList.contains("bd-none"), e: (e.querySelector(".bd-e") || {}).textContent }; }, f = document.querySelector('[data-standfold="board"]'); return { cols: Object.fromEntries([...document.querySelectorAll("[data-drop]")].map(e => [e.dataset.drop, C(e.dataset.drop)])), fold: f && [f.innerText.trim(), f.getAttribute("aria-expanded"), document.activeElement === f], ov: document.documentElement.scrollWidth - innerWidth }; });
      let b = await col();
      c.check(L("待办 and its number leave the standing cards out; one row holds them"), b.cols.todo.n === n.todo && b.cols.todo.ids.includes(id("work")) && !b.cols.todo.ids.includes(id("s1")) && !!b.fold && b.fold[0].includes(String(n.st)) && b.fold[1] === "false", [b.fold, b.cols.todo.n, n]);
      c.check(L("a standing card that waits on you is in 等你拍板, not in the fold"), Object.entries(b.cols).some(([k, x]) => k !== "todo" && x.ids.includes(id("s3"))), b.cols);
      await ev(() => document.querySelector('[data-standfold="board"]').focus()); await p.keyboard.press("Enter"); await c.sleep(400); b = await col();
      c.check(L("one press opens it, focus stays, the number does not move"), b.fold[1] === "true" && b.fold[2] && b.cols.todo.ids.includes(id("s1")) && b.cols.todo.ids.includes(id("s2")) && b.cols.todo.n === n.todo, [b.fold, b.cols.todo]); await c.shot(`board-open-${lang}`);
      await ev(i => document.querySelector(`[data-drop="todo"] [data-item="${i}"]`).click(), id("s1")); c.check(L("a card in it opens"), await c.until(() => ev(i => App.UI.item === i, id("s1")), 4000)); await ev(() => App.closeItem()); await c.sleep(500);
      await boot(lang, "board"); b = await col(); c.check(L("it is still open after a reload"), !!b.fold && b.fold[1] === "true", b.fold);
      await ev(() => document.querySelector('[data-standfold="board"]').click()); await c.sleep(300);
      c.check(L("完成 says which days"), b.cols.done.h.includes(zh ? "近 7 天" : "7 days"), b.cols.done.h);
      const empty = Object.entries(b.cols).filter(([, x]) => x.none);
      if (!phone) for (const w of [1440, 1100]) {
        await p.setViewportSize({ width: w, height: 900 }); await c.sleep(400); b = await col(); const E = Object.values(b.cols).filter(x => x.none), F = Object.values(b.cols).filter(x => !x.none);
        c.check(L(`${w}: empty columns are the narrow ones, nothing passes the edge`), E.length > 0 && E.every(x => x.w <= 112 && x.e && F.every(y => y.w > x.w)) && b.ov <= 0, [E, F.map(x => x.w), b.ov]);
      }
      if (!phone) {   /* drop on an empty column: the page's own handlers, with a real DataTransfer */
        await p.setViewportSize({ width: 1440, height: 900 }); await c.sleep(300); const to = empty.map(x => x[0]).find(x => x !== "done");
        c.check(L("there is an empty column to drop on"), !!to, empty.map(x => x[0]));
        if (to) {
          const ok = await ev(([i, to]) => { const s = document.querySelector(`[data-drop="todo"] [data-item="${i}"]`), d = document.querySelector(`[data-drop="${to}"]`), dt = new DataTransfer(), r = d.getBoundingClientRect(), y = Math.min(innerHeight - 20, r.bottom - 10), at = document.elementFromPoint(r.left + r.width / 2, y);
            const f = (e, t) => e.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })); f(s, "dragstart"); const over = !f(at, "dragover"), lit = d.classList.contains("over"); f(at, "drop"); return { over, lit, in: d.contains(at) }; }, [id("work"), to]);
          const st = await c.until(async () => { const x = (await c.state()).items.find(i => i.id === id("work")); return x.stage === to && x.stage; }, 5000);
          c.check(L("a card dropped low in an empty column lands there"), ok.over && ok.lit && ok.in && st === to, [ok, st, to]);
          c.su("upsert-item", "--id", id("work"), "--who", "artist", "--stage", "todo"); await c.until(() => ev(i => App.ST.items.find(x => x.id === i).stage === "todo", id("work")), 6000);
        }
      }
      await ev(() => { const f = document.querySelector('[data-standfold="board"][aria-expanded="true"]'); if (f) f.click(); });

      /* channels, production line, team */
      await go("channels"); const ch = await ev(() => ({ box: [...document.querySelectorAll(".plat")].map(x => x.querySelectorAll("[data-item]").length), one: (document.querySelector(".pt-none") || {}).textContent }));
      c.check(L("channels: no empty box, the empty platforms share a line"), ch.box.length >= 1 && ch.box.every(x => x > 0) && ch.box.length < 3 && (zh ? /B站.*没有标了/ : /Bilibili.*no card/).test(ch.one), ch);
      await go("pipe"); const pi = await ev(() => { const g = document.querySelector(".pl-gs"); return { g: g && g.textContent, tag: document.querySelectorAll(".pl-guess").length, bar: document.querySelector("#pagebody").innerText.slice(0, 400), rows: g && Math.round(g.getBoundingClientRect().height) }; });
      c.check(L("pipeline: one line says who placed the cards, no tag on each"), !!pi.g && (zh ? /张卡还没定阶段/ : /stage/).test(pi.g) && !pi.tag, pi);
      c.check(L("pipeline: an empty week says so"), pi.bar.includes(zh ? "本周还没排发布" : "Nothing scheduled this week") && !/已排\s*0/.test(pi.bar), pi.bar); await c.shot(`pipe-${lang}`);
      await go("crew"); const mg = await ev(() => [...document.querySelectorAll(".roster .rc .now")].map(x => x.innerText.trim())[0]);
      c.check(L("Team: the manager is online, the last job has its time"), (zh ? /^● 在线 上一件：整理了周末的采购单（5 小时前）$/ : /^● online Last: .+ \(5 ?h ago\)$/i).test(mg), mg); await c.shot(`crew-${lang}`);

      /* the contents list of a long draft */
      const open = async () => { await ev(i => { if (App.UI.item) App.closeItem(); App.openItem(i); }, id("doc")); await c.until(() => ev(() => !!document.querySelector("#drawer [data-toc]") && !document.querySelector("#drawer [data-sk]")), 10000); await c.sleep(1100); };
      const top = y => ev(y => { const s = document.querySelector("#drawer .dw-scroll"); s.dispatchEvent(new WheelEvent("wheel")); s.scrollTop = y; }, y);
      await go("review"); await open();
      const vis = () => ev(() => { const b = document.querySelector("#drawer .toc-box"), l = b && b.querySelector(".toc-l"); return !!l && l.getClientRects().length > 0 && getComputedStyle(l).display !== "none"; });
      if (phone) {
        const o = await ev(() => { const b = document.querySelector("#drawer .toc-h"), x = document.querySelector("#drawer .toc-pill"), r = document.querySelector("#drawer .dw-top .r"); return { box: b.getClientRects().length, pill: x.getClientRects().length, slot: r.querySelector(".toc-slot").getClientRects().length }; });
        c.check(L("phone: still the pill above the reply box"), o.box === 1 && !o.pill && !o.slot, o);
        await top(200); await c.sleep(400); await c.tap("#drawer .toc-h"); await c.sleep(500); c.check(L("phone: it opens the sheet"), await vis()); await c.shot(`toc-${lang}`);
        await c.tap('#drawer [data-toc="2"]'); await c.sleep(500); c.check(L("phone: a pick closes it"), !await vis());
      } else {
        for (const w of [1440, 1100]) {
          await p.setViewportSize({ width: w, height: 900 }); await c.sleep(500); await top(300); await c.sleep(500);
          const g = await ev(() => { const R = e => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5, x = document.querySelector("#drawer .toc-pill"), q = R(x), T = document.querySelector("#drawer .dw-top"), t = R(T);
            return { t: x.innerText.replace(/\s+/g, " ").trim(), in: q.top >= t.top && q.bottom <= t.bottom, over: [...T.querySelectorAll("button, select, .tag, .dw-ht"), document.querySelector("#drawer .dw-scroll")].filter(e => e.getClientRects().length && hit(q, R(e))).map(e => e.className || e.tagName), ex: x.getAttribute("aria-expanded"), ov: T.scrollWidth - T.clientWidth, at: document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2).closest(".toc-pill") === x }; });
          c.check(L(`${w}: the pill is in the top bar and covers nothing`), g.in && !g.over.length && g.ov <= 0 && g.at && g.ex === "false" && g.t.startsWith(zh ? "目录 · 5" : "Contents · 5") && !await vis(), g); await c.shot(`toc-${w}-${lang}`);
        }
        await ev(() => document.querySelector("#drawer .toc-pill").focus()); await p.keyboard.press("Enter"); await c.sleep(500);
        const f = () => ev(() => { const a = document.activeElement; return a.dataset.toc != null ? +a.dataset.toc : a.className; });
        const k = [await vis(), await f()]; await p.keyboard.press("End"); k.push(await f()); await p.keyboard.press("Home"); k.push(await f()); await p.keyboard.press("ArrowDown"); k.push(await f());
        c.check(L("keyboard: Enter opens, arrows walk the list"), k[0] && typeof k[1] === "number" && k[2] === 4 && k[3] === 0 && k[4] === 1, k); await c.shot(`toc-open-${lang}`);
        const dn = await ev(() => { const b = document.querySelector("#drawer .toc-box").getBoundingClientRect(), t = document.querySelector("#drawer .dw-top").getBoundingClientRect(), d = document.querySelector("#drawer").getBoundingClientRect(), pl = document.querySelector("#drawer .toc-pill").getBoundingClientRect(); return b.top >= pl.bottom && b.left > d.left && b.right < d.right; }); c.check(L("the list drops down below the pill, inside the card"), dn);
        c.su("reply", id("doc"), "writer", "顺手说一句。"); await c.sleep(1500); c.check(L("a poll does not close it or take the focus"), await vis() && await f() === 1, await f());
        await p.keyboard.press("Escape"); await c.sleep(400); c.check(L("Esc closes the list only, focus is back on the pill"), !await vis() && String(await f()).includes("toc-pill") && await ev(i => App.UI.item === i, id("doc")), await f());
        await p.keyboard.press("Enter"); await c.sleep(400); await p.keyboard.press("End"); await p.keyboard.press("Enter"); await c.sleep(600);
        const at = await ev(() => { const h = [...document.querySelectorAll("#drawer .cs-card.draftc .md h2")][4].getBoundingClientRect(), s = document.querySelector("#drawer .dw-scroll").getBoundingClientRect(); return Math.round(h.top - s.top); }); c.check(L("a pick goes to that heading and closes the list"), !await vis() && at > -5 && at < 620, at);
        await p.click("#drawer .toc-pill"); await c.sleep(400); const o1 = await vis(); await top(200); await c.sleep(500); const o2 = await vis(); await p.click("#drawer .toc-pill"); await c.sleep(400); const o3 = await vis(); await p.click("#drawer .composer textarea"); await c.sleep(400); const o4 = await vis();
        c.check(L("a scroll and a click elsewhere close it"), o1 && !o2 && o3 && !o4, [o1, o2, o3, o4]);
        await p.setViewportSize({ width: 1800, height: 900 }); await ev(() => localStorage.setItem("dwWidth", "520")); await c.sleep(400); await open(); await c.sleep(300);
        const t = await ev(() => { const d = document.querySelector("#drawer"), T = d.querySelector(".dw-top"), q = d.querySelector(".toc-pill").getBoundingClientRect(), s = T.querySelector("select").getBoundingClientRect(); return { w: d.clientWidth, t: d.querySelector(".toc-pill").innerText.trim(), gap: Math.round(s.left - q.right), ov: T.scrollWidth - T.clientWidth, h: T.offsetHeight }; });
        c.check(L("a narrow card keeps only the word, still beside the category"), Math.abs(t.w - 520) < 3 && t.t === (zh ? "目录" : "Contents") && t.gap > 4 && t.gap < 30 && t.ov <= 0 && t.h < 70, t); await c.shot(`toc-520-${lang}`);
        await p.keyboard.press("Escape"); await c.sleep(300); c.check(L("Esc with the list closed still closes the card"), await ev(() => !App.UI.item)); await ev(() => localStorage.removeItem("dwWidth"));
        await p.setViewportSize({ width: 1440, height: 900 });
      }
      await ev(() => { if (App.UI.item) App.closeItem(); }); await c.sleep(400);
    }
  },
};
