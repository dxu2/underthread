/* t-md-comment: comments pinned to a passage of an .md attachment (web/js/mdcomments.js, core/mdcomments.py).
 * Seeds a card in review with two versions of one script (<view>-v1.md, <view>-v2.md: one family, so they share comments) and, in the viewer:
 * selects a phrase -> 💬 评论 -> sends; uses the block 💬 of a list item -> sends with ⌘/Ctrl+Enter; a second-round comment above them opens
 * at its own passage with the caret in it; replies and resolves (card folds);
 * Esc inside a comment box closes the box, not the viewer; arrow keys while typing do not switch files.
 * Server side: the comments are stored (stateutil md-comments), the card got the comment in its thread (to = owner) and went review -> doing.
 * Then an agent replies with stateutil md-comment-reply, and v2 (text edited) re-anchors: the moved phrase is still marked (tag 写于 v1),
 * the edited one is listed under 原文已改.
 *   node tests/e2e/drive.js run tests/e2e/journeys/mdcomment.js --out work/t-md-comment/verify/<run> --engines chromium,webkit
 */
const fs = require("fs"), path = require("path");
const ID = "fx-mdcomment";
const V1 = ["# 口播脚本 v1", "", "开场先说结论：每天的剪辑时间从三小时压到四十分钟。", "",
  "| 时间 | 台词 |", "|---|---|", "| 0:12 | 我以前要三个小时。 |", "| 3:57 | 关键不是软件，是先把素材分好类。 |", "",
  "- 素材按三档分好", "- 片头片尾做成模板", "", "最后一句收尾：工具会变，习惯才是真正省时间的东西。", ""].join("\n");
const V2 = ["# 口播脚本 v2", "", "> 改了钩子。", "", "开场先说结论：剪辑时间压到四十分钟，以前要三小时。", "",
  "| 时间 | 台词 |", "|---|---|", "| 0:12 | 我以前要三个小时。 |", "| 3:57 | 你真以为是软件的问题吗？ |", "",
  "- 素材按三档分好", "- 片头片尾做成模板", "", "最后一句收尾：工具会变，习惯才是真正省时间的东西。", ""].join("\n");
module.exports = {
  views: ["desk", "phone"],
  hash: () => "",
  async run(c) {
    const p = c.p, errs = [];
    p.on("pageerror", e => errs.push(String(e).split("\n")[0]));
    const tag = `${path.basename(c.dir || c.view)}-${Date.now().toString(36)}`;   /* one family per run x engine x view: runs on one server never share comments */
    const v1 = `${tag}-v1.md`, v2 = `${tag}-v2.md`, rel = `work/${ID}/${v1}`;
    const dir = path.join(c.SCRATCH, "work", ID);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, v1), V1); fs.writeFileSync(path.join(dir, v2), V2);
    await c.su("upsert-item", "--id", ID, "--title", "md comment fixture", "--who", "writer", "--owner", "writer", "--category", "side",
      "--kind", "deliverable", "--stage", "review", "--draft", "Fixture card for md comments.", "--label", "v1");
    await c.su("reply", ID, "writer", "两版脚本", "--attach", `work/${ID}/${v1}`, "--attach", `work/${ID}/${v2}`);
    const list = () => JSON.parse(c.su("md-comments", rel, "--all", "--json")).comments;
    const n0 = list().length;

    await p.evaluate(() => localStorage.setItem("rt.lang", '"zh"'));
    await p.goto(c.BASE + "/", { waitUntil: "load" });
    await p.waitForFunction(() => window.App && App.ST && App.ST.meta && !document.getElementById("ut-splash"), null, { timeout: 20000 });
    await c.sleep(800);
    const openDoc = async name => {
      await p.evaluate(id => App.openItem(id), ID);
      const sel = `#drawer .atts a[href$="/${name}"]`;
      await c.until(() => p.locator(sel).count(), 8000);
      /* the drawer re-renders on every poll: click the link the page has right now (viewer.js listens on document) */
      await c.until(() => p.evaluate(s => { const a = [...document.querySelectorAll(s)].pop(); if (!a) return false; a.scrollIntoView({ block: "nearest" }); a.click(); return true; }, sel), 4000);
      return c.until(() => p.evaluate(() => !!document.querySelector("#lb.on .mdc-bar") && !!window.MDC && !!MDC._state() && MDC._state().data), 8000);
    };
    const tapIn = sel => c.view === "phone" ? p.tap(sel) : p.click(sel);

    c.check("v1 opens in the viewer with the comment bar", await openDoc(v1));
    // 1. select a phrase in the last paragraph -> 💬 评论
    await p.evaluate(() => {
      const ps = [...document.querySelectorAll("#lb .lb-docin > p")], para = ps[ps.length - 1];
      const t = [...para.childNodes].find(n => n.nodeType === 3 && n.data.includes("习惯")), i = t.data.indexOf("习惯");
      const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 2); getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    c.check("a selection shows 💬 评论", !!(await c.until(() => p.evaluate(() => { const f = document.querySelector("#lb .mdc-fab"); return f && !f.hidden; }), 3000)));
    await c.shot("select");
    await tapIn("#lb .mdc-fab");
    await c.until(() => p.locator("#lb .mdc-new textarea").count(), 3000);
    c.check("the composer quotes the selection and has focus", await p.evaluate(() => document.activeElement && document.activeElement.matches("#lb .mdc-new textarea") && /习惯/.test(document.querySelector("#lb .mdc-new .mdc-q").textContent)));
    await p.fill("#lb .mdc-new textarea", "「习惯」太虚，换成具体动作");
    await p.keyboard.press("ArrowRight");
    c.check("arrow keys while typing keep the viewer on this file", await p.evaluate(n => document.getElementById("lb").classList.contains("on") && document.querySelector("#lb .lb-cnt").textContent.includes(n), v1));
    await c.shot("compose");
    await tapIn("#lb .mdc-new .mdc-pri");
    const added = await c.until(() => list().length === n0 + 1 && list(), 6000);
    const cm = added && added.find(x => x.text.includes("太虚"));
    c.check("the comment is stored with its quote and context", !!cm && cm.quote === "习惯" && cm.prefix.endsWith("工具会变，") && cm.who === "me", cm);
    c.check("the passage is marked and the card shows beside / under it", !!(await c.until(() => p.evaluate(id => !!document.querySelector(`#lb mark.mdc-hl[data-cids~="${id}"]`) && !!document.querySelector(`#lb .mdc-card[data-cid="${id}"]`), cm && cm.id), 4000)));
    const it = (await c.state()).items.find(i => i.id === ID);
    const th = it && it.thread[it.thread.length - 1];
    c.check("the card got the comment (thread to its owner) and went review -> doing", !!th && th.who === "me" && th.to === "writer" && /太虚/.test(th.text) && it.stage === "doing", th && { text: th.text, to: th.to, stage: it.stage });

    // 2. block 💬 on a list item, sent with Cmd/Ctrl+Enter
    const li = p.locator("#lb .lb-docin li").first();
    /* Playwright WebKit's tap() on a plain <li> sends no click (iOS does, the doc box has a click listener): click there */
    if (c.view === "phone") await (c.engine === "webkit" || /webkit/.test(c.dir || "") ? li.click({ position: { x: 20, y: 8 } }) : li.tap({ position: { x: 20, y: 8 } })); else await li.hover({ position: { x: 20, y: 8 } });
    c.check("a block shows its 💬", !!(await c.until(() => p.evaluate(() => { const b = document.querySelector("#lb .mdc-bb"); return b && !b.hidden; }), 3000)));
    await tapIn("#lb .mdc-bb");
    await c.until(() => p.locator("#lb .mdc-new textarea").count(), 3000);
    await p.fill("#lb .mdc-new textarea", "三档写清楚");
    await p.keyboard.press("ControlOrMeta+Enter");
    const blk = await c.until(() => { const l = list(); return l.length === n0 + 2 && l.find(x => x.block); }, 6000);
    c.check("block comment quotes the whole item", !!blk && blk.quote === "素材按三档分好", blk);

    // 2b. second round (t-notes bug: 「第二轮 comment，cursor 会移到第一轮最后一个 comment 之后」): a new comment on a passage ABOVE the
    // first round's comments; its composer must open at that passage (wide: level with it in the margin; narrow: right under it), focused
    await c.until(() => p.evaluate(id => !document.querySelector("#lb .mdc-new") && !!document.querySelector(`#lb .mdc-card[data-cid="${id}"]`), blk && blk.id), 5000);   /* the send re-renders: select after it */
    await c.sleep(300);
    await p.evaluate(() => {
      const para = [...document.querySelectorAll("#lb .lb-docin > p")].find(x => x.textContent.includes("开场先说结论"));
      const t = [...para.childNodes].find(n => n.nodeType === 3 && n.data.includes("四十分钟")), i = t.data.indexOf("四十分钟");
      const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 4); getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    await c.until(() => p.evaluate(() => { const f = document.querySelector("#lb .mdc-fab"); return f && !f.hidden; }), 3000);
    await tapIn("#lb .mdc-fab");
    await c.until(() => p.locator("#lb .mdc-new textarea").count(), 3000);
    await c.sleep(400);
    const r2 = await p.evaluate(() => {
      const nc = document.querySelector("#lb .mdc-new"), para = [...document.querySelectorAll("#lb .lb-docin > p")].find(x => x.textContent.includes("开场先说结论"));
      const wide = document.querySelector("#lb .lb-docin").classList.contains("mdc-wide"), a = nc.getBoundingClientRect(), b = para.getBoundingClientRect();
      const lastOld = [...document.querySelectorAll("#lb .mdc-card[data-cid]")].map(x => x.getBoundingClientRect().bottom).reduce((m, v) => Math.max(m, v), -1e9);
      return { q: nc.querySelector(".mdc-q").textContent, focus: document.activeElement === nc.querySelector("textarea"), wide,
        at: wide ? Math.abs(a.top - b.top) < 30 : !!(para.nextElementSibling && para.nextElementSibling.matches(".mdc-under") && para.nextElementSibling.contains(nc)),
        cardTop: Math.round(a.top), paraTop: Math.round(b.top), belowOld: a.top > lastOld };
    });
    c.check("round 2: the composer quotes the new passage and its textbox has the caret", /四十分钟/.test(r2.q) && r2.focus, r2);
    c.check("round 2: the composer opens at its passage, not after the first round's last comment", r2.at && !r2.belowOld, r2);
    await c.shot("round2");
    await p.click("#lb .mdc-new [data-mdc=\"cancel\"]");

    // 3. reply, 4. resolve -> folded, mark gone
    const card = `#lb .mdc-card[data-cid="${cm.id}"]`;
    await p.click(`${card} [data-mdc="reply"]`);
    await p.fill(`${card} textarea`, "好");
    await p.click(`${card} [data-mdc="send-reply"]`);
    c.check("reply stored", !!(await c.until(() => { const x = list().find(y => y.id === cm.id); return x && x.replies.length === 1; }, 6000)));
    await c.until(() => p.locator(`${card} [data-mdc="resolve"]`).count(), 4000);
    await p.click(`${card} [data-mdc="resolve"]`);
    c.check("resolve folds the card and drops its mark", !!(await c.until(() => p.evaluate(id => !!document.querySelector(`#lb .mdc-card.is-fold[data-cid="${id}"]`) && !document.querySelector(`#lb mark.mdc-hl[data-cids~="${id}"]`), cm.id), 6000)) && list().find(y => y.id === cm.id).resolved);
    // Esc inside a comment box
    await p.click(`#lb .mdc-card[data-cid="${blk.id}"] [data-mdc="reply"]`);
    await p.focus(`#lb .mdc-card[data-cid="${blk.id}"] textarea`);
    await p.keyboard.press("Escape");
    c.check("Esc in a comment box closes the box, not the viewer", await p.evaluate(() => document.getElementById("lb").classList.contains("on") && !document.querySelector("#lb .mdc-card textarea")));
    await c.shot("after");

    // 5. an agent replies from the command line; v2 re-anchors
    c.su("md-comment-reply", rel, blk.id, "writer", "已改成三档并列");
    await p.evaluate(path => fetch("/api/action", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "md_comment", op: "add", path, quote: "关键不是软件，是先把素材分好类。", prefix: "3:57", suffix: "", text: "太平" }) }), rel);
    await p.keyboard.press("Escape");
    await c.until(() => p.evaluate(() => !document.querySelector("#lb.on")), 3000);
    c.check("v2 opens", await openDoc(v2));
    const v = await c.until(() => p.evaluate(() => {
      const m = MDC._state(); if (!m || !m.data) return null;
      const lost = [...document.querySelectorAll("#lb .mdc-lost .mdc-card")].map(x => x.dataset.cid);
      return { lost, marks: document.querySelectorAll("#lb mark.mdc-hl").length, tag: (document.querySelector("#lb .mdc-card:not(.is-lost) .mdc-tag") || {}).textContent || "",
        reply: [...document.querySelectorAll("#lb .mdc-card .mdc-t")].some(t => t.textContent.includes("已改成三档并列")) };
    }), 6000);
    c.check("v2: comments from v1 re-anchor (marked, tagged 写于 v1) and the agent reply shows", !!v && v.marks >= 1 && /v1/.test(v.tag) && v.reply, v);
    c.check("v2: the comment on the edited line is listed under 原文已改", !!v && v.lost.length === 1, v);
    await c.shot("v2");
    c.check("no page errors", !errs.length, errs);
  },
};
