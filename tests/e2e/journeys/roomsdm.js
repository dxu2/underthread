/* t-improve-merge batch 7: direct messages.
 *  - phone thread header: a long name ends in …, a short one does not (r-improve-1206 P4)
 *  - 「N 条是新消息 · 时间」 in one line, the time stays when the line goes (r-improve-1211 P4)
 *  - the avatar strip comes back to the open chat after folding (r-improve-1215 P3)
 *  - a message that arrives while you read back, type, or compose with an input method moves nothing and loses nothing
 *   node tests/e2e/drive.js run tests/e2e/journeys/roomsdm.js --out <dir> [--views desk,phone] [--engines chromium,webkit]
 * Two teammates' DMs get a few lines. */
const cp = require("child_process"), RUN = Date.now().toString(36);
const SOAK = "先泡一晚。\n\n" + "水要没过种子，第二天沥干再下土。\n\n".repeat(14);   // longer than the window: a line that fits on screen is cleared at once
/* messages with a time of their own: written through stateutil's locked store in the scratch copy (never by editing state.json) */
const SEED = `
import json,sys,datetime as dt
import stateutil as S
a=json.load(sys.stdin); T=lambda m:(dt.datetime.now().astimezone()-dt.timedelta(minutes=m)).isoformat(timespec="seconds")
with S.mutate() as st:
    l=st["dms"].setdefault(a["dm"],[]); del l[:]
    for x in a["msgs"]: l.append({"who":x["who"],"text":x["text"],"t":T(x["ago"])})
    st["mail"][:]=[m for m in st["mail"] if m.get("agent")!=a["dm"] or m.get("item")]   # an earlier run's read letters would move the read mark
    (st["meta"].get("chat_seen") or {}).pop(a["dm"],None)
print(T(a["read"]) if "read" in a else "")
`;
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=review&lang=zh",
  async run(c) {
    const p = c.p, phone = c.view === "phone", K = `${c.engine[0]}${c.view[0]}${RUN}`, errs = []; p.on("pageerror", e => errs.push(String(e).split("\n")[0]));
    const ev = (f, a) => p.evaluate(f, a), seed = o => cp.execFileSync("python3", ["-c", SEED], { cwd: c.SCRATCH, input: JSON.stringify(o), encoding: "utf8" }).trim();
    const LIST = "#right .ch-msgs", TA = "#right .ch-comp textarea";
    const open = async id => {
      if (!phone) { await ev(w => document.querySelector(`#right [data-pick="${w}"]`).click(), id); await c.sleep(1300); return; }
      if (await ev(() => document.body.dataset.cv === "thread" && document.body.dataset.mtab === "chat")) { await c.tap(".cl-back > button:first-child"); await c.sleep(700); }
      await c.tap("#tabbar button[data-k=dms]"); await c.sleep(700); await ev(i => document.querySelector(`.cl-row[data-conv="${i}"]`).click(), id); await c.until(() => ev(l => document.body.dataset.cv === "thread" && !!document.querySelector(l + " .msg"), LIST), 8000); await c.sleep(1100);
    };
    c.su("dm", "writer", `先说一句 ${K}`); await c.until(() => ev(k => App.chatList("writer").some(m => m.text.includes(k)), K), 9000);
    await open("writer");
    if (phone) {
      const nm = () => ev(() => { const e = document.querySelector(".cl-back .who .nm-t"), s = getComputedStyle(e), w = e.closest(".who").getBoundingClientRect(), r = e.getBoundingClientRect(); return { cut: e.scrollWidth > e.clientWidth, dots: s.textOverflow, inside: r.right <= w.right + .5, text: e.textContent }; });
      let n = await nm(); c.check("phone header: a teammate's name is whole", !n.cut && n.inside, n);
      await ev(() => { const e = document.querySelector(".cl-back .who .nm-t"); e.dataset.was = e.textContent; e.textContent = "周末花园改造和阳台种菜经验交流的一位朋友"; });
      n = await nm(); c.check("phone header: a long name ends in …", n.cut && n.dots === "ellipsis" && n.inside, n);
      await ev(() => { const e = document.querySelector(".cl-back .who .nm-t"); e.textContent = e.dataset.was; });
    }

    /* typing and composing while messages arrive */
    await p.locator(TA).click(); await p.keyboard.type("先写半句"); await ev(q => { const t = document.querySelector(q); t.__keep = 1; t.setSelectionRange(2, 2); }, TA);
    c.su("dm", "writer", "打字时到的一句"); await c.until(() => ev(l => document.querySelector(l).textContent.includes("打字时到的一句"), LIST), 9000);
    let t = await ev(q => { const e = document.querySelector(q); return [e.value, e.selectionStart, document.activeElement === e, e.__keep]; }, TA); c.check("typing: text, cursor, focus and the field itself stay", t[0] === "先写半句" && t[1] === 2 && t[2] && t[3] === 1, t);
    await p.fill(TA, ""); await p.locator(TA).click();
    await ev(q => { const e = document.querySelector(q); window.__ime = []; for (const k of ["compositionstart", "compositionend", "blur"]) e.addEventListener(k, () => window.__ime.push(k)); }, TA);
    let cdp = null; if (c.engine === "chromium") { cdp = await p.context().newCDPSession(p); await cdp.send("Input.imeSetComposition", { text: "jiao shui", selectionStart: 9, selectionEnd: 9 }); }
    else await ev(q => { const e = document.querySelector(q); e.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })); e.value = "jiao shui"; e.dispatchEvent(new CompositionEvent("compositionupdate", { data: "jiao shui", bubbles: true })); e.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true })); }, TA);
    c.su("dm", "writer", "拼音没打完时到的一句"); await c.until(() => ev(l => document.querySelector(l).textContent.includes("拼音没打完时到的一句"), LIST), 9000); await c.sleep(600);
    t = await ev(q => { const e = document.querySelector(q); return [e.value, document.activeElement === e, window.__ime.join()]; }, TA); c.check("pinyin not finished: the letters stay and the composition is not cut off", t[0] === "jiao shui" && t[1] && t[2] === "compositionstart", t);
    if (cdp) { await cdp.send("Input.insertText", { text: "浇水" }); await c.sleep(200); c.check("and it ends as 浇水", await ev(q => document.querySelector(q).value, TA) === "浇水"); }
    await p.fill(TA, "");

    /* the new-message line */
    const sep = l => ev(q => { const b = document.querySelector(q), s = b.querySelector(".new-sep"); if (!s) return null; const n = s.nextElementSibling, v = s.previousElementSibling, r = s.getBoundingClientRect(); return { text: s.textContent, stampAfter: n.classList.contains("m-tsep"), stamps: b.querySelectorAll(".m-tsep").length, gap: Math.round(n.getBoundingClientRect().top - v.getBoundingClientRect().bottom), lines: Math.round(s.querySelector(".ns-t") ? s.querySelector(".ns-t").getClientRects().length : 1), h: r.height }; }, l);
    const many = (n, x) => Array.from({ length: n }, (_, i) => Object.assign({ who: i % 2 ? "me" : "writer", text: `花盆 ${i + 1}：${"土干了再浇，".repeat(4)}`, ago: 600 - i * 3 }, x));
    const dm = async (who, late) => { const read = seed({ dm: who, msgs: many(14).concat([{ who, text: "种子到了", ago: late }, { who, text: `${K} ${SOAK}`, ago: late - 1 }]), read: 558 }); await ev(([w, t]) => { App.UI.seen = App.UI.seen || {}; App.UI.seen["chat." + w] = t; }, [who, read]); await c.until(() => ev(w => App.chatList(w[0]).some(m => m.text.startsWith(w[1])), [who, K]), 9000); if (phone) await open(who); else { await ev(w => document.querySelector(`#right [data-pick="${w}"]`).click(), who); await c.sleep(1300); } };
    if (!phone) await ev(() => document.querySelector('#right [data-pick="manager"]').click()); else { await c.tap(".cl-back > button:first-child"); await c.sleep(700); }
    await dm("writer", 30); let s = await sep("#right .ch-msgs");
    c.check("DM: 「以下 2 条是新消息 · 时间」 in one line, no stamp row under it", !!s && /^以下 2 条是新消息 · .*\d\d:\d\d$/.test(s.text) && !/你上次/.test(s.text) && !s.stampAfter && s.gap <= 60, s); await c.shot("divider");
    c.su("dm", "writer", "又到一包") ; await c.until(() => ev(() => document.querySelector("#right .ch-msgs").textContent.includes("又到一包")), 9000); await c.sleep(600); s = await sep("#right .ch-msgs");
    c.check("one more arrives: 3 条, or the line is gone and its time stays", s ? /^以下 3 条是新消息 · .*\d\d:\d\d$/.test(s.text) && !s.stampAfter : await ev(() => { const m = [...document.querySelectorAll("#right .ch-msgs .msg")].find(x => x.textContent.includes("种子到了")); return m.previousElementSibling.classList.contains("m-tsep"); }), s);
    /* the DM, read back and half typed, while two more arrive: the redrawn line and stamps move nothing */
    const DL = "#right .ch-msgs", DT = "#right .ch-comp textarea", dspot = () => ev(l => { const b = document.querySelector(l), y = b.getBoundingClientRect().top, n = window.__dm && window.__dm.isConnected ? window.__dm : [...b.querySelectorAll(".msg")].find(e => e.getBoundingClientRect().bottom > y + 60); window.__dm = n; return [Math.round(n.getBoundingClientRect().top - y), Math.round(b.scrollHeight - b.scrollTop - b.clientHeight)]; }, DL);
    await p.locator(DT).click(); await p.keyboard.type("半句话"); await ev(l => { const b = document.querySelector(l); b.dispatchEvent(new WheelEvent("wheel", { deltaY: -300, bubbles: true })); b.scrollTop = Math.round(b.scrollHeight * .2); }, DL); await c.sleep(700);
    const d0 = await dspot(); c.su("dm", "writer", "第二包也到了"); c.su("dm", "writer", "第三包也到了"); await c.until(() => ev(l => document.querySelector(l).textContent.includes("第三包也到了"), DL), 9000); await c.sleep(800); const d1 = await dspot();
    c.check("DM: messages arriving while you read back move nothing, and the half sentence stays", d0[1] > 100 && Math.abs(d1[0] - d0[0]) <= 2 && await ev(q => document.querySelector(q).value === "半句话" && document.activeElement === document.querySelector(q), DT), [d0, d1]); await p.fill(DT, "");
    await dm("artist", 559); s = await sep("#right .ch-msgs"); c.check("no time due there: the line keeps its own words", !s || (/你上次看到/.test(s.text) && !s.stampAfter), s);

    /* desk: the avatar strip after folding */
    if (!phone) {
      const strip = () => ev(() => { const r = document.querySelector("#right .ch-roster"), b = r.querySelector("button.on"); if (!b) return null; const x = b.getBoundingClientRect(), y = r.getBoundingClientRect(); return { seen: x.left >= y.left - 1 && x.right <= y.right + 1, left: Math.round(r.scrollLeft), max: r.scrollWidth - r.clientWidth }; });
      await ev(() => { const b = [...document.querySelectorAll("#right .ch-roster button[data-pick]")]; b[b.length - 1].click(); }); await c.sleep(1200);
      const a = await strip(); await c.tap("#right .ch-fold"); await c.sleep(900); await c.tap("#right .ch-fold"); await c.sleep(1500); const b = await strip();
      c.check("fold and unfold the column: the open chat's avatar is in view again", !!a && a.max > 20 && a.seen && !!b && b.seen, [a, b]);
      await ev(() => { document.querySelector("#right .ch-roster").scrollLeft = 0; }); await c.sleep(3500); const d = await strip(); c.check("a strip you scrolled yourself stays where you left it", d.left === 0, d);
    }

    c.check("no page errors", !errs.length, errs);
  },
};
