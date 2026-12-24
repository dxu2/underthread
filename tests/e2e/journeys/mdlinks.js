/* t-md-card-links: [text](#item=<id>) and the board's other deep links in messages, cards, drafts and reports.
 *  - rendered as a link in a chat bubble, a card's thread, a draft and a report; a tap opens that card in the same page
 *  - a card id that does not exist: a notice, nothing opens; a second tap on the same link works again
 *  - other hashes, javascript: and crafted values stay text and run nothing; the web / work/ links still work
 *   node tests/e2e/drive.js run tests/e2e/journeys/mdlinks.js --out <dir> [--views desk,phone] [--engines chromium,webkit] */
const fs = require("fs"), path = require("path");
const RUN = Date.now().toString(36), mine = [];
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=review",
  async run(c) {
    const p = c.p, phone = c.view === "phone", tag = `${c.engine[0]}${c.view[0]}-${RUN}`, A = `ml-a-${tag}`, B = `ml-b-${tag}`, NO = `ml-none-${tag}`;
    /* a page is rebuilt on every poll: when the node goes away under the scroll, find it again */
    const tap = async sel => { const l = p.locator(sel).last(); for (let n = 0; ; n++) try { await l.scrollIntoViewIfNeeded(); break; } catch (e) { if (n > 3 || !/not attached/.test(e.message)) throw e; } phone ? await l.tap() : await l.click(); };
    const mk = (id, ...x) => { mine.push(id); c.su("upsert-item", "--id", id, "--title", `链接测试 ${id}`, "--who", "writer", "--owner", "writer", "--category", "side", "--kind", "plan", "--stage", "review", ...x); };
    mk(B, "--draft", `目标卡 ${tag}`); 
    const dir = path.join(c.SCRATCH, "work", "e2e-ml"); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${tag}.md`), `# 附件\n\n[文档里的链接](#item=${B})\n`);
    mk(A, "--draft", `草稿里也有 [那张卡](#item=${B})。`, "--attach", `work/e2e-ml/${tag}.md`);
    c.su("reply", A, "writer", `回复里的 [另一张](#item=${B})，还有 [没有的](#item=${NO})。`);
    c.su("dm", "writer", `见[这张](#item=${B})，[没有的](#item=${NO})，[信箱](#page=mail)。`);
    const r = await p.evaluate(b => {
      const bad = ["[x](javascript:alert(1))", "[x](#foo=1)", "[x](#中文)", "[x](#item=)", '[x](#item=a"onmouseover="window.__ml=1)', "[x](#item=<img src=x onerror=window.__ml=1>)", "[x](#page=Mail)", "[x](#page=mail&item=t-a)", "[x](#item=a&dm=b)", "[x](data:text/html,1)", "[x](//evil.example)"];
      const el = document.createElement("div"); document.body.append(el);
      const out = { bad: bad.filter(s => { el.innerHTML = md(s); return el.querySelector("a.md-go, img") || [...el.querySelectorAll("a")].some(a => !/^\/\//.test(a.getAttribute("href"))); }) };
      const one = s => { el.innerHTML = md(s); const a = el.querySelector("a"); return a && [a.getAttribute("href"), a.textContent, a.className, a.target].join("|"); };
      out.good = [one(`[**卡**](#item=${b})`), one("[a](#dm=writer)"), one("[a](#rep=r-0101-0a1b)"), one("[a](#page=mail)"), one("[a](https://example.com/#item=x)"), one("[a](work/x/y.md)")];
      el.remove(); return out;
    }, B);
    c.check("only the board's own deep links become links", !r.bad.length, r.bad);
    c.check("good links", JSON.stringify(r.good) === JSON.stringify([`#item=${B}|卡|md-go|`, "#dm=writer|a|md-go|", "#rep=r-0101-0a1b|a|md-go|", "#page=mail|a|md-go|", "https://example.com/#item=x|a||_blank", "work/x/y.md|a||_blank"]), r.good);

    const openId = () => p.evaluate(() => { const d = document.querySelector("#drawer"); return d && !d.hidden && d.classList.contains("open") ? App.UI.item : null; });
    const shown = id => p.evaluate(i => { const e = document.querySelector("#drawer .dw-scroll"); if (!e || App.UI.item !== i) return false; const b = e.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height * .4); return !!t && !!t.closest("#drawer"); }, id);
    const chat = async () => { await p.evaluate(ph => ph ? MRoute({ dm: "writer" }) : App.route("#dm=writer", "hash"), phone); return c.until(() => p.evaluate(i => !!document.querySelector(`#right .msg a.md-go[href="#item=${i}"]`), B), 12000); };
    c.check("chat bubble: the link is there, no raw markdown", await chat() && await p.evaluate(() => !/\]\(#item=/.test(document.querySelector("#right .ch-msgs").innerText)));
    await c.shot("chat");
    await tap(`#right .msg a.md-go[href="#item=${NO}"]`); await c.sleep(400);
    c.check("unknown card: a notice, nothing opens", !(await openId()) && await p.evaluate(i => document.body.innerText.includes(i) && /没找到这张卡|No card called/.test(document.body.innerText), NO));
    c.check("the notice is readable (text and fill differ)", await p.evaluate(() => { const g = getComputedStyle(document.querySelector("#toast")); return g.color !== g.backgroundColor && !(/rgb\(192, 40, 30\)/.test(g.backgroundColor) && g.color !== "rgb(255, 255, 255)"); }), await p.evaluate(() => { const g = getComputedStyle(document.querySelector("#toast")); return [g.color, g.backgroundColor]; }));
    await c.shot("unknown");
    await tap(`#right .msg a.md-go[href="#item=${B}"]`);
    c.check("chat link opens the card, on screen", await c.until(() => shown(B), 6000)); await c.shot("opened");
    c.check("the address bar does not keep the card", !/item=/.test(await p.evaluate(() => location.hash)));
    await p.evaluate(() => App.closeItem()); await c.sleep(500); await chat(); await tap(`#right .msg a.md-go[href="#item=${B}"]`);
    c.check("the same link again opens it again", await c.until(() => shown(B), 6000));

    await p.evaluate(i => { App.closeItem(); App.route("#item=" + i, "hash"); }, A);
    await c.until(() => p.evaluate(i => App.UI.item === i && document.querySelectorAll(`#drawer .cs a.md-go`).length >= 3, A), 12000);
    c.check("card: links in the draft and the reply", await p.evaluate(b => !!document.querySelector(`#drawer .draftc a.md-go[href="#item=${b}"]`) && !!document.querySelector(`#drawer .cs > [data-ti] a.md-go[href="#item=${b}"]`), B));
    await tap(`#drawer .draftc a.md-go[href="#item=${B}"]`);
    c.check("from a card: the other card opens", await c.until(() => shown(B), 6000));
    const back = p.locator("#drawer .dw-back"); phone ? await back.tap() : await back.click();
    c.check("back returns to the first card", await c.until(() => p.evaluate(i => App.UI.item === i, A), 6000));
    // a .md attachment in the full-screen viewer: the viewer closes, the card opens; back = the card it came from
    await tap('#drawer .atts a[href$=".md"]'); await c.until(() => p.evaluate(() => !!document.querySelector("#lb.on .lb-docin a.md-go")), 6000);
    await c.sleep(300); await tap("#lb .lb-docin a.md-go");
    c.check("from the document viewer: it closes and the card opens", await c.until(() => shown(B), 6000));
    phone ? await back.tap() : await back.click();
    c.check("back from there returns to the first card", await c.until(() => p.evaluate(i => App.UI.item === i, A), 6000));
    await p.evaluate(() => App.closeItem()); await c.sleep(500);

    // a daily report, and a #rep= link to it
    c.su("report", "--title", `日报 ${tag}`, "--text", `见 [这张卡](#item=${B})。`);
    const rep = JSON.parse(fs.readFileSync(path.join(c.SCRATCH, "state.json"), "utf8")).reports.find(x => (x.title || "").includes(tag)).id;
    c.su("dm", "writer", `[看日报](#rep=${rep})`); await chat();
    await c.until(() => p.evaluate(i => !!document.querySelector(`#right .msg a.md-go[href="#rep=${i}"]`), rep), 12000); await tap(`#right .msg a.md-go[href="#rep=${rep}"]`);
    c.check("#rep= link opens the report, its link is there", await c.until(() => p.evaluate(b => App.UI.page === "reports" && !!document.querySelector(`#pagebody .rep a.md-go[href="#item=${b}"]`), B), 8000));
    await tap(`#pagebody .rep a.md-go[href="#item=${B}"]`);
    c.check("report link opens the card", await c.until(() => shown(B), 6000));
    await p.evaluate(() => App.closeItem()); await c.sleep(500);

    await p.evaluate(() => { App.refreshPage(); }); await chat(); await tap(`#right .msg a.md-go[href="#page=mail"]`);
    c.check("#page=mail link opens the mailbox page", await c.until(() => p.evaluate(() => App.UI.page === "mail" || !!document.querySelector("#mailbox:not([hidden]), body[data-mtab=mail]")), 6000), await p.evaluate(() => App.UI.page));
    c.check("nothing crafted ran", await p.evaluate(() => window.__ml === undefined));
    for (const id of mine.splice(0)) c.su("upsert-item", "--id", id, "--stage", "done");
  },
};
