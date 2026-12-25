/* t-improve-merge batch 9: card tags, names, and how times read.
 *  - 「a、b、c、d」: every id is a tag (r-improve-1130 P2); links, #item= links, code, paths, file names and ids inside a word are left alone
 *  - a tag shows up to 22 characters and never passes the line's edge; a table is not pushed wider by it (r-improve-1130 P3)
 *  - a card's own id in its own detail is 「本卡」, in a chat it is a tag (r-improve-1205 P3)
 *  - 「提交审核 · 撤了 N 个过期提问」 in one line; a withdrawal on its own keeps its line (r-improve-1130 P4)
 *  - no 「常驻 · 」 in 新回复, the card's top bar and search rows, the stored title keeps it (r-improve-1130 P5, 1213 P2)
 *  - past a day: 「昨天 20:59」 / 「12/6 13:30」, never 「46 小时前」, and the narrow columns hold it (r-improve-1208 P3; clock changes: tests/unit/test_time_words.py)
 *  - desk reply box: 「@名字 · 负责人」 (r-improve-1208 P1); Team page: no internal agent name, but in the tooltip and label (r-improve-1205 P5)
 *   node tests/e2e/drive.js run tests/e2e/journeys/tagstime.js --out <dir> [--views desk,phone] [--engines chromium,webkit]
 * Own cards per run and view. */
const cp = require("child_process"), fs = require("fs"), path = require("path"), RUN = Date.now().toString(36);
/* lines with a time of their own: through stateutil's locked store in the scratch copy (never by editing state.json) */
const SEED = `
import json,sys,datetime as dt
import stateutil as S
a=json.load(sys.stdin); T=lambda h:(dt.datetime.now().astimezone()-dt.timedelta(hours=h)).isoformat(timespec="seconds")
with S.mutate() as st:
    it=next(i for i in st["items"] if i["id"]==a["id"])
    for e in a.get("thread",[]): it.setdefault("thread",[]).append({"id":e["id"],"t":T(e["ago"]),"who":e["who"],"text":e["text"],"kind":e["kind"]})
    it["thread"].sort(key=lambda e:e["t"])
    if "activity" in a: it["activity"]=it["updated"]=T(a["activity"])
    for m in st["mail"]:
        if m.get("item")==a["id"] and "mail" in a: m["t"]=T(a["mail"])
    for w,h in (a.get("seen") or {}).items(): st["agents"][w]["last_seen"]=T(h)
`;
let mine = [];
module.exports = {
  cleanup() { for (const f of mine) try { fs.unlinkSync(f); } catch (_) { } mine = []; },
  views: ["desk", "phone"],
  hash: () => "#page=review&lang=zh",
  async run(c) {
    const p = c.p, phone = c.view === "phone", K = `${c.engine[0]}${c.view[0]}${RUN}`, ev = (f, a) => p.evaluate(f, a);
    const id = `tt-${K}`, ids = ["a", "b", "c", "d"].map(x => `tt-${K}-${x}`), titles = ["阳台番茄怎么搭架子，什么时候打顶最合适", "薄荷分盆：根太密了要不要剪掉一半再种", "浇水", "周末去花市要买的东西和要问老板的几个问题，还有回来以后怎么安排，先写在这里"];
    const seed = o => cp.execFileSync("python3", ["-c", SEED], { cwd: c.SCRATCH, input: JSON.stringify(o) });
    const boot = async lang => { await p.goto(`${c.BASE}/#page=review&lang=${lang}`); await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => !document.getElementById("ut-splash") && window.App && App.ST && App.ST.meta, null, { timeout: 15000 }); await c.sleep(700); };
    const open = async i => { await ev(k => { if (App.UI.item) App.closeItem(); App.openItem(k); }, i); await c.until(() => ev(k => { const x = App.ST.items.find(q => q.id === k); return !!x && !x.slim && !!document.querySelector("#drawer .cs-card.draftc") && !document.querySelector("#drawer [data-sk]"); }, i), 10000); await c.sleep(900); };

    ids.forEach((x, i) => c.su("upsert-item", "--id", x, "--title", titles[i], "--who", "writer", "--owner", "writer", "--category", "side", "--kind", "task", "--stage", "todo"));
    const list = ids.join("、"), DRAFT = [`# ${id} v2：都在这里`, "", `一串：${list}。`, "", `括号里（${ids[0]}），「${ids[1]}」。`, "", `普通链接 https://example.com/${ids[0]}/x?id=${ids[1]} 和 [写了字的](#item=${ids[2]})，代码 \`${ids[0]}、${ids[1]}\`，路径 work/${ids[0]}/plan.md，文件 ${ids[1]}.md，词里面 x${ids[0]} 和 ${ids[0]}x、my_${ids[1]}。`,
      "", "```", list, "```", "", "| 哪张 | 说明 | 什么时候 |", "|---|---|---|", `| ${ids[3]} | 花市 | 周六 |`, "", `最后再说一次 ${ids[3]}，就这些。`].join("\n");
    c.su("upsert-item", "--id", id, "--title", "常驻 · 每周浇水提醒", "--who", "writer", "--owner", "writer", "--category", "side", "--kind", "plan", "--stage", "review", "--draft", DRAFT, "--label", "v2");
    c.su("reply", id, "writer", `这张 ${id} 写完了，连着看 ${list}`);
    c.su("say-mgr", `私信里 ${id}，还有 ${list}。`);
    seed({ id, activity: 46, mail: 46, seen: { artist: 46, ops: 200 }, thread: [
      { id: K + "1", ago: 60, who: "writer", kind: "event", text: "提交审核 · submitted for review" }, { id: K + "2", ago: 60, who: "manager", kind: "event", text: "已撤 2 个过期提问" },
      { id: K + "3", ago: 59, who: "writer", kind: "msg", text: "先看这一版。" }, { id: K + "4", ago: 58, who: "manager", kind: "event", text: "已撤 1 个过期提问" }] });
    /* a note from the same moment: the list's narrow date column */
    const ND = path.join(c.SCRATCH, "local", "notes"), nf = path.join(ND, id + ".md"), old = Date.now() / 1000 - 46 * 3600; fs.mkdirSync(ND, { recursive: true }); fs.writeFileSync(nf, "# 一条标题比较长的笔记，看日期那一格放不放得下\n\n正文。\n"); fs.utimesSync(nf, old, old); mine.push(nf);
    const stored = async () => { const it = (await c.state()).items.find(i => i.id === id); return JSON.stringify([it.title, it.draft, (it.thread || []).map(e => e.text)]); };
    const s0 = await stored();

    for (const lang of ["zh", "en"]) {
      const zh = lang === "zh", L = s => `${lang}: ${s}`; await boot(lang); await c.until(() => ev(i => App.ST.items.some(x => x.id === i), id), 9000);

      /* the detail */
      await open(id);
      const d = await ev(ids => {
        const md = document.querySelector("#drawer .cs-card.draftc .md"), ps = [...md.querySelectorAll("p")], at = e => [...e.querySelectorAll(".idc")].map(x => x.dataset.idc), r = md.getBoundingClientRect();
        const chips = [...document.querySelectorAll("#drawer .idc")], out = chips.filter(x => { const q = x.getBoundingClientRect(), b = x.closest(".tbl") || x.closest(".md"); if (x.closest(".tbl")) return false; const w = b.getBoundingClientRect(); return q.right > w.right + 1 || q.left < w.left - 1; }).length;
        const wrap = [...document.querySelectorAll("#drawer .ref-nw")].filter(x => { const b = x.closest(".md").getBoundingClientRect(); return [...x.getClientRects()].some(q => q.right > b.right + 1.5); }).length;
        return { h: md.querySelector("h1").textContent, hs: at(md.querySelector("h1")), list: at(ps[0]), par: at(ps[1]), mix: at(ps[2]), links: [...ps[2].querySelectorAll("a")].map(a => a.getAttribute("href")), code: ps[2].querySelector("code").textContent, pre: md.querySelector("pre").textContent, preChips: md.querySelectorAll("pre .idc, code .idc, a .idc").length,
          text: ps[2].textContent, out, wrap, self: [...document.querySelectorAll("#drawer .idc-self")].map(x => [x.textContent, x.title]), selfTag: document.querySelectorAll(`#drawer .idc[data-idc="${ids.id}"]`).length, cut: [...ps[0].querySelectorAll(".idc b")].map(b => b.scrollWidth > b.clientWidth + 1), bw: [...ps[0].querySelectorAll(".idc b")].map(b => Math.round(b.clientWidth / parseFloat(getComputedStyle(b).fontSize))), br: [...ps[1].querySelectorAll(".ref-nw")].map(x => x.textContent[0] + x.textContent.slice(-1)), dw: document.querySelector("#drawer .dw-scroll").scrollWidth - document.querySelector("#drawer .dw-scroll").clientWidth };
      }, { id });
      c.check(L("four ids in a row are four tags"), d.list.join() === ids.join() && d.par.join() === ids.slice(0, 2).join(), [d.list, d.par]);
      c.check(L("links, code, paths, file names and ids inside a word have no tag"), !d.mix.length && !d.preChips && d.links.length === 2 && d.links[1] === `#item=${ids[2]}` && d.links[0].includes(`${ids[0]}/x?id=${ids[1]}`) && d.code === `${ids[0]}、${ids[1]}` && d.pre.trim() === list && d.text.includes(`work/${ids[0]}/plan.md`), d);
      c.check(L("tags show the title up to 22 characters, nothing passes the edge"), (phone || (!d.cut[0] && !d.cut[1])) && d.bw[0] >= 16 && !d.out && !d.wrap && d.dw <= 0, [d.cut, d.bw, d.out, d.wrap, d.dw]);
      c.check(L("brackets stay with their tag"), d.br[0][0] === "（" && d.br[1][0] === "「", d.br);
      c.check(L("the card's own id reads 本卡, with the id in the tooltip"), d.self.length === 2 && d.self.every(s => s[0] === (zh ? "本卡" : "this card") && s[1].includes(id)) && !d.selfTag && !d.hs.length, [d.self, d.selfTag, d.h]);
      await ev(() => { const s = document.querySelector("#drawer .dw-scroll"); s.dispatchEvent(new WheelEvent("wheel")); s.scrollTop = document.querySelector("#drawer .cs-card.draftc").offsetTop - 120; }); await c.sleep(400); await c.shot(`detail-${lang}`);
      const ln = await ev(() => [...document.querySelectorAll("#drawer .cs-line .tx")].map(x => x.textContent.trim()));
      const one = zh ? "提交审核 · 撤了 2 个过期提问" : "Submitted for review · 2 outdated questions withdrawn", own = zh ? "已撤 1 个过期提问" : "1 outdated question withdrawn";
      c.check(L("提交审核 and its withdrawal are one line; a withdrawal alone keeps its own"), ln.filter(x => x === one).length === 1 && ln.filter(x => x === own).length === 1 && !ln.some(x => x === (zh ? "已撤 2 个过期提问" : "2 outdated questions withdrawn")), ln);
      const ht = await ev(() => { const h = document.querySelector("#drawer .dw-ht"); return [h.textContent, h.title, document.querySelector("#drawer .dw-title").textContent]; });
      c.check(L("top bar without 常驻, the full title in the tooltip and the heading"), ht[0] === "每周浇水提醒" && ht[1] === "常驻 · 每周浇水提醒" && ht[2].includes("常驻 · 每周浇水提醒"), ht);
      const to = await ev(() => { const x = document.querySelector("#drawer .cm-to"), o = x.querySelector(".cm-own"); return { t: x.innerText.replace(/\s+/g, " ").trim(), own: !!o && getComputedStyle(o).display !== "none", row: document.querySelector("#drawer .cm-row").innerText, cut: x.scrollWidth > x.clientWidth + 1 }; });
      c.check(L("the reply box names the owner once"), !/默认|default/.test(to.row) && !to.cut && to.own === !phone && (phone || (zh ? / · 负责人$/ : / · owner$/).test(to.t)), to);
      if (!phone) {
        await p.click("#drawer .composer textarea"); await p.keyboard.type("@"); await c.sleep(300); await ev(() => document.querySelector('#drawer [data-pick-to="artist"]').dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))); await c.sleep(100); await ev(() => { const x = document.querySelector('#drawer [data-pick-to="artist"]'); if (x) x.click(); }); await c.sleep(300);
        const q = await ev(() => { const x = document.querySelector("#drawer .cm-to"); return [x.innerText, !!x.querySelector("[data-to-reset]"), !!x.querySelector(".cm-own")]; }); c.check(L("someone else: ✕ goes back to the owner"), q[1] && !q[2], q);
        await p.click("#drawer [data-to-reset]"); await c.sleep(200); c.check(L("…and it does"), await ev(() => !!document.querySelector("#drawer .cm-own") && !document.querySelector("#drawer [data-to-reset]")));
        await p.fill("#drawer .composer textarea", "");
      }
      /* a tag in the list opens that card; there the first card's id is a tag again */
      await ev(i => document.querySelector(`#drawer .cs-card.draftc .idc[data-idc="${i}"]`).click(), ids[1]); c.check(L("a tag still opens its card"), await c.until(() => ev(i => App.UI.item === i, ids[1]), 4000));
      await ev(() => App.closeItem()); await c.sleep(500);

      /* the same words in the chat */
      if (phone) { await c.tap("#tabbar button[data-k=dms]"); await c.sleep(600); await ev(() => document.querySelector('.cl-row[data-conv="manager"]').click()); await c.sleep(1200); }
      else { await ev(() => { const b = document.querySelector('#right [data-pick="manager"]'); if (b) b.click(); }); await c.sleep(800); }
      const ch = await ev(ids => { const m = [...document.querySelectorAll("#right .ch-msgs .msg")].filter(x => x.textContent.includes("私信里") && x.querySelector(`[data-idc="${ids[0]}"]`)).pop(); if (!m) return null; const b = m.querySelector(".mb"), r = b.getBoundingClientRect(); return { ids: [...m.querySelectorAll(".idc")].map(x => x.dataset.idc), self: m.querySelectorAll(".idc-self").length, out: [...m.querySelectorAll(".idc")].filter(x => x.getBoundingClientRect().right > r.right + 1).length, dots: [...m.querySelectorAll(".idc")].map(x => x.getBoundingClientRect().width) }; }, ids);
      c.check(L("in a chat all five are tags, inside the bubble"), !!ch && ch.ids.join() === [id, ...ids].join() && !ch.self && !ch.out, ch); await c.shot(`chat-${lang}`);
      if (phone) { await c.tap(".cl-back > button:first-child"); await c.sleep(600); await c.tap("#tabbar button[data-k=home]"); await c.sleep(600); }

      /* search */
      const rows = async q => phone ? null : (await ev(q => { Pal.open(); const i = document.querySelector("#pal input"); if (i) { i.value = q; i.dispatchEvent(new Event("input", { bubbles: true })); } }, q), await c.sleep(600), await ev(() => [...document.querySelectorAll(".pl-row b")].map(b => b.innerHTML)));
      const r2 = await ev(() => [Pal.rowTitle("常驻 · 每周浇水提醒", "浇水"), Pal.rowTitle("常驻 · 每周浇水提醒", "常驻"), Pal.rowTitle("常驻 · 每周浇水提醒", "")]);
      c.check(L("search rows drop 常驻 unless you typed it"), r2[0] === "每周<mark>浇水</mark>提醒" && r2[1] === "<mark>常驻</mark> · 每周浇水提醒" && r2[2] === "每周浇水提醒", r2);
      if (!phone) { const r = await rows("每周浇水"); c.check(L("⌘K shows it that way"), r.some(x => x === "<mark>每周浇水</mark>提醒"), r); await p.keyboard.press("Escape"); await c.sleep(400); }

      /* times: 46 h ago on a card, its letter and a teammate; look at every page that shows them, in the narrow columns too */
      const want = await ev(i => App.when(App.ST.items.find(x => x.id === i).activity), id);
      c.check(L("46 hours ago reads as a day and a time"), /^(昨天 |Yesterday |\d+\/\d+ )\d\d:\d\d$/.test(want), want);
      const bad = async where => { const b = await ev(() => { const R = document.createRange(), out = [], W = innerWidth; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
          while ((n = w.nextNode())) { const s = n.data.trim(), e = n.parentElement; if (!s || !e.offsetParent || e.closest("script,style,textarea")) continue; const old = /(\d+) ?(?:小时前|h ago)/.exec(s); if (old && +old[1] >= 24) out.push("old: " + s);
            if (!/^(· )?(昨天|Yesterday|\d+\/\d+) \d\d:\d\d$/.test(s)) continue; R.selectNodeContents(n); const q = [...R.getClientRects()]; if (!q.length) continue; const cs = getComputedStyle(e); if (new Set(q.map(x => Math.round(x.top))).size > 1) out.push("wraps: " + e.className + " " + s); if (q.some(x => x.right > W + 1 && x.left < W)) out.push("off screen: " + e.className + " " + s); if (cs.overflow !== "visible" && e.scrollWidth > e.clientWidth + 1) out.push("cut: " + e.className + " " + s); }
          return out; }); c.check(L(`${where}: nothing says 46 小时前; dates are on one line, whole`), !b.length, b); };
      for (const w of phone ? [390, 320] : [1440, 1100]) {
        await p.setViewportSize({ width: w, height: phone ? 844 : 900 }); await c.sleep(500);
        for (const pg of ["review", "side", "board", "logs", "notes", "crew", "reports", "mail", "ongoing"]) { await ev(x => App.go(x), pg); await c.sleep(700); await bad(`${w} ${pg}`); if (pg === "notes") c.check(L(`${w} notes: the row says ${want}`), await c.until(() => ev(t => [...document.querySelectorAll("#page *")].some(e => !e.children.length && e.offsetParent && e.textContent.includes(t)), want), 4000)); if (w === 320 && zh && pg === "mail") await c.shot("320-mail"); }
      }
      await p.setViewportSize({ width: phone ? 390 : 1440, height: phone ? 844 : 900 });

      /* the Team page */
      await ev(() => App.go("crew")); await c.sleep(900);
      const cr = await ev(() => [...document.querySelectorAll(".roster .rc-h")].map(h => [h.innerText, h.title, h.getAttribute("aria-label"), h.getAttribute("role")]));
      c.check(L("Team: name and job only; the internal name in the tooltip and the label"), cr.length >= 5 && cr.every(x => !/underthread-|主会话|main session/.test(x[0]) && x[1] === x[2] && x[3] === "group" && /underthread-|主会话|main session/.test(x[1])), cr.slice(0, 2)); await c.shot(`team-${lang}`);
      await ev(() => App.go("review")); await c.sleep(400);
    }
    c.check("display only: title, draft and activity lines are stored as they were", await stored() === s0);
  },
};
