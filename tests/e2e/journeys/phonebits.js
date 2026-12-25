/* t-improve-merge batch 6: small phone fixes (定时, settings, the viewer, notes, 招聘市场, 更多). Computer pages stay as they were.
 *  - 定时: a reminder shows its whole sentence (r-improve-1207 P5); the small line never breaks inside 「每周一、二」 (r-improve-1213 P4)
 *  - 44px-ish targets with the same look: 全部标为已读, 收起 ▴, ✕ / 新标签 / 保存 in the viewer (r-improve-1209 P5, 1210 P5); real taps beside the
 *    glyphs, and the neighbours keep theirs
 *  - PDF on a phone: one way to a new tab (r-improve-1210 P2); notes: one kind of back button (r-improve-1210 P3)
 *  - settings 手机首页: the note follows the option, the buttons take the line (r-improve-1208 P2, 1209 P4)
 *  - 招聘市场: no spare line (r-improve-1219 P4)
 *   node tests/e2e/drive.js run tests/e2e/journeys/phonebits.js --out <dir> [--views desk,phone] [--engines chromium,webkit]
 * Own cards, schedules and note per run and view. */
const fs = require("fs"), path = require("path"), RUN = Date.now().toString(36), mine = [], sched = [];
const PNG = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAHklEQVR42mP4z8DwnwJMHYDSDKMGjBowasCoAZQCAOCFP8Fq2ZMCAAAAAElFTkSuQmCC";
const PDF = "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] >>\nendobj\ntrailer\n<< /Size 4 /Root 1 0 R >>\n%%EOF\n";
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=review&lang=zh",
  async run(c) {
    const p = c.p, phone = c.view === "phone", K = `${c.engine[0]}${c.view[0]}${RUN}`, id = `pb-${K}`, errs = [];
    p.on("pageerror", e => errs.push(String(e).split("\n")[0]));
    const ev = (f, a) => p.evaluate(f, a), box = s => ev(q => { const e = [...document.querySelectorAll(q)].find(x => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, s);
    /* how far from the middle of a control a finger still hits it: [height, width] of that zone */
    const zone = s => ev(q => { const b = [...document.querySelectorAll(q)].find(x => x.getClientRects().length); if (!b) return [0, 0]; b.scrollIntoView({ block: "center" });
      const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, hit = (a, d) => { const e = document.elementFromPoint(a, d); return !!e && (e === b || b.contains(e)); };
      if (!hit(x, y)) return [0, 0]; const far = (dx, dy) => { let n = 0; while (n < 80 && hit(x + dx * (n + 1), y + dy * (n + 1))) n++; return n; }; return [far(0, -1) + far(0, 1) + 1, far(-1, 0) + far(1, 0) + 1]; }, s);
    const at = async (x, y) => { phone ? await p.touchscreen.tap(x, y) : await p.mouse.click(x, y); await c.sleep(450); };
    const page = async k => { if (!phone) { await ev(g => { location.hash = "#page=" + g; }, k); await c.sleep(900); return; } await c.tap("#tabbar button[data-k=more]"); await c.sleep(600); await c.tap(`#left [data-go="${k}"]`); await c.sleep(800); };

    /* own data */
    const say = `给阳台的花浇水 ${K}，先看看土干不干，再把靠墙那几盆转个方向，然后把落下来的叶子扫一扫倒进堆肥桶`;
    const add = (...a) => { const out = c.su("schedule", "add", ...a), m = /s-\d{4}-[0-9a-f]{4}/.exec(out); if (m) sched.push(m[0]); };
    add("--title", say, "--kind", "remind", "--rule", "daily 15:30"); add("--title", `整理书架 ${K}`, "--kind", "task", "--agent", "writer", "--rule", "weekly mon,tue,wed,thu,fri 08:30", "--text", "整理书架");
    const dir = path.join(c.SCRATCH, "work", id); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "a.png"), Buffer.from(PNG, "base64")); fs.writeFileSync(path.join(dir, "guide.pdf"), PDF);
    mine.push(id); const long = Array.from({ length: 30 }, (_, i) => `第 ${i + 1} 段，写得长一点好让草稿能收起来。`).join("\n\n");
    c.su("upsert-item", "--id", id, "--title", `书架说明 ${K}`, "--summary", "一张用来试点击范围的卡。".repeat(14), "--who", "writer", "--owner", "writer", "--category", "side", "--stage", "doing", "--draft", long, "--label", "v1");
    c.su("reply", id, "writer", `图和说明书 ${K}`, "--attach", `work/${id}/a.png`, "--attach", `work/${id}/guide.pdf`);
    const ok = await c.until(() => ev(([i, k]) => App.ST.items.some(x => x.id === i) && (App.ST.schedules || []).filter(s => s.title.includes(k)).length === 2, [id, K]), 15000);
    c.check("own data reached the page", ok);

    /* a number that rolls (app.js roll()) keeps its line's height: .nr is also the name of the 新回复 block, whose margins used to reach it */
    const rl = await ev(() => { const h = document.createElement("b"); h.style.cssText = "position:absolute;font:600 20px/1.2 sans-serif"; h.textContent = "12"; document.body.append(h); const a = h.offsetHeight; h.innerHTML = '1<span class="nr"><span class="nr-o">2</span><span class="nr-n">3</span></span>'; const b = h.offsetHeight; h.remove(); return [a, b]; });
    c.check("a rolling digit does not make its line taller", Math.abs(rl[0] - rl[1]) <= 1, rl);

    /* home: 全部标为已读 */
    if (phone) {
      await c.tap("#tabbar button[data-k=home]"); await c.sleep(700); await c.until(() => ev(() => !!document.querySelector(".nr-all")), 6000);
      const z = await zone(".nr-all"), b = await box(".nr-all"); c.check("全部标为已读: 40px or more to the finger, same look", z[0] >= 40 && b && b.h < 24, [z, b]);
      await c.shot("home");
    }

    /* 定时 */
    if (phone) { await c.tap("#tabbar button[data-k=quests]"); await c.sleep(600); await c.tap('.m-seg [data-go="ongoing"]'); await c.sleep(900); } else await page("ongoing");
    const rows = () => ev(k => [...document.querySelectorAll(".sc-row")].filter(r => r.textContent.includes(k)).map(r => { const b = r.querySelector(".rs-n b"), s = r.querySelector(".rs-s"), w = document.createTreeWalker(s, 4), split = [];
      for (let n = w.nextNode(); n; n = w.nextNode()) for (const m of n.data.matchAll(/[^\s·]+/g)) { const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); if (new Set([...g.getClientRects()].map(q => Math.round(q.top))).size > 1) split.push(m[0]); }
      return { cut: b.scrollHeight - b.clientHeight > 1 || b.scrollWidth - b.clientWidth > 1, lines: Math.round(b.getBoundingClientRect().height / parseFloat(getComputedStyle(b).lineHeight) || 1), split, text: s.textContent.replace(/\s+/g, " ").trim(), over: r.scrollWidth - r.clientWidth }; }), K);
    let R = await rows(); const rem = Math.max(...R.map(r => r.lines));
    c.check(phone ? "定时: the reminder's whole sentence is there" : "desk 定时: both rows are drawn", R.length === 2 && (!phone || (!R.some(r => r.cut) && rem >= 3)), R);
    c.check("定时: no part of the small line is broken in two, and it still reads 名字 · 频率", R.every(r => !r.split.length && r.over <= 1) && R.some(r => /\S · 每周一、二、三、四、五$/.test(r.text)), R.map(r => [r.split, r.text]));
    await ev(k => [...document.querySelectorAll(".sc-row")].find(r => r.textContent.includes(k)).scrollIntoView({ block: "center" }), K); await c.shot("schedule");
    if (phone) { await ev(() => { App.UI.lang = "en"; App.refreshPage(); }); await c.sleep(600); R = await rows(); c.check("English 定时: nothing cut, nothing wider than the card", R.length === 2 && R.every(r => !r.cut && r.over <= 1), R); await c.shot("schedule-en"); await ev(() => { App.UI.lang = "zh"; App.refreshPage(); }); await c.sleep(500); }

    /* card: 收起, viewer */
    await ev(i => App.openItem(i), id); await c.until(() => ev(() => !!document.querySelector("#drawer .cs-card.draftc .cs-more:not([hidden])")), 8000); await c.sleep(900);
    if (phone) {
      const more = "#drawer .draftc .cs-more:not([hidden])", z = await zone(more), b = await box(more); c.check("收起 ▴ under the draft: 40px or more to the finger, same look", z[0] >= 40 && b && b.h < 26, [z, b]);
      const t0 = await ev(q => document.querySelector(q).textContent, more), b1 = await box(more); await at(b1.x + b1.w / 2, b1.y + b1.h + 9);
      c.check("a tap 9px below its letters folds the draft", await ev(([q, t]) => { const e = document.querySelector(q); return !!e && e.textContent !== t; }, [more, t0]), t0);
      const zs = await zone("#drawer .uin-more:not([hidden])"); c.check("展开全文 under the summary: 34px or more", zs[0] >= 34, zs);
    }
    const view = async f => { const s = `#drawer .atts a[href$="/${f}"], #drawer .atts [data-lb$="/${f}"], #drawer .atts [data-lb*="${f}"]`; await p.locator(s).last().scrollIntoViewIfNeeded().catch(() => { }); await p.locator(s).last()[phone ? "tap" : "click"](); await c.until(() => ev(() => { const r = document.getElementById("lb"); return !!r && r.classList.contains("on"); }), 6000); await c.sleep(600); };
    const vis = s => ev(q => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0; }, s), gone = () => c.until(() => ev(() => { const r = document.getElementById("lb"); return !r || !r.classList.contains("on"); }), 3000);
    await view("a.png"); c.check("a picture keeps ↗ 新标签 and 保存", await vis("#lb .lb-new") && await vis("#lb .lb-dl"));
    if (phone) {
      const z = {}; for (const k of [".lb-x", ".lb-new", ".lb-dl"]) z[k] = (await zone("#lb " + k)).concat(Object.values(await box("#lb " + k)).map(Math.round));
      c.check("viewer: ✕, 新标签 and 保存 are 43px or more high to the finger, none wider than drawn (✕: 44)", Object.values(z).every(a => a[0] >= 43) && z[".lb-new"][1] <= z[".lb-new"][4] + 2 && z[".lb-dl"][1] <= z[".lb-dl"][4] + 2 && z[".lb-x"][5] === 36 && z[".lb-new"][5] === 30, z);
      await c.shot("viewer-image"); const x = await box("#lb .lb-x"); await at(x.x + x.w / 2, x.y + x.h + 3); c.check("a tap 3px under the ✕ closes", !!(await gone()));
    } else { await c.tap("#lb .lb-x"); await gone(); }
    await view("guide.pdf");
    c.check(phone ? "PDF on a phone: only the big 「新标签打开 PDF」, 保存 stays" : "desk PDF: ↗ 新标签 stays", (await vis("#lb .lb-new")) === !phone && await vis("#lb .lb-dl") && (!phone || await vis("#lb .lb-pdfc a.lb-pdfgo")));
    await c.shot("viewer-pdf"); await c.tap("#lb .lb-x"); await gone(); await ev(() => App.closeItem()); await c.sleep(600);

    /* notes */
    await page("notes");
    const lk = s => ev(q => { const e = document.querySelector(q); if (!e || !e.getClientRects().length) return null; const g = getComputedStyle(e); return [e.offsetWidth, e.offsetHeight, g.backgroundColor, g.borderTopColor, g.borderTopWidth, g.boxShadow].join("|"); }, s);
    const back0 = await lk("#pagebody > .m-subh .m-subh-b"); await c.tap(".nt-lbar .nt-new"); await c.until(() => ev(() => !!document.querySelector(".nt-edit .nl")), 6000); await p.keyboard.type(`种子清单 ${K}`); await c.sleep(1500);
    if (phone) {
      const back1 = await lk(".nt-back"); c.check("notes: ‹ in a note looks like ‹ on the list", !!back0 && back0 === back1, [back0, back1]);
      const z = []; for (const s of [".nt-back", "[data-nt-ck]", "[data-nt-more]"]) z.push(await zone(s)); c.check("notes: the three top buttons are 42px or more both ways", z.every(a => a[0] >= 42 && a[1] >= 41), z);
      await c.shot("note"); const m = await box("[data-nt-more]"); await at(m.x + m.w / 2, m.y - 4); c.check("a tap 4px above ⋯ opens its menu", await vis(".nt-menu")); await p.keyboard.press("Escape"); await c.sleep(300); if (await vis(".nt-menu")) await at(m.x + m.w / 2, m.y + m.h / 2);
      const b = await box(".nt-back"); await at(b.x + b.w / 2, b.y + b.h + 1); c.check("‹ goes back to the list", await vis("#pagebody > .m-subh"));
    } else c.check("desk notes: no back button", !(await vis(".nt-back")));

    /* 招聘市场 */
    await page("market"); await c.until(() => ev(() => document.querySelectorAll(".mk-card").length > 3), 6000);
    const mk = await ev(() => { const L = [...document.querySelectorAll(".mk-duty, .mk-style")], lh = e => parseFloat(getComputedStyle(e).lineHeight); return { min: [...new Set(L.map(e => getComputedStyle(e).minHeight))], spare: L.filter(e => { const g = document.createRange(); g.selectNodeContents(e); return e.clientHeight - g.getBoundingClientRect().height > lh(e) * .6; }).length, n: L.length }; });
    c.check(phone ? "招聘市场: no spare line in any card" : "desk 招聘市场: two lines stay reserved, so the columns line up", phone ? mk.spare === 0 : mk.min.every(x => parseFloat(x) > 30), mk); await c.shot("market");

    /* settings: 手机首页 */
    await ev(() => { try { localStorage.removeItem("rt.phoneHome"); } catch (_) { } }); await page("settings"); if (phone) await c.tap('[data-settab="general"]'); await c.sleep(500);
    const ph = () => ev(() => { const s = document.querySelector('.st-seg[data-seg="phhome"]'); if (!s) return null; const r = s.closest(".st-row"), a = r.getBoundingClientRect(), b = s.getBoundingClientRect(), t = r.querySelector("small").getBoundingClientRect(); s.scrollIntoView({ block: "center" }); return { note: r.querySelector("small").textContent, on: s.querySelector(".on").dataset.phhomeSet, w: b.width / a.width, under: b.top >= t.bottom, over: r.scrollWidth - r.clientWidth }; });
    if (phone) {
      const a = await ph(); c.check("手机首页: on 列表 the note says what the list is; the buttons take the line under it", !!a && a.on === "list" && /^列表：/.test(a.note) && a.w > .8 && a.under && a.over <= 1, a); await c.shot("settings");
      await ev(() => { document.querySelector(".st-row:has([data-phhome-set])").__pb = 1; }); await c.tap('[data-phhome-set="widgets"]'); await c.sleep(400); const b = await ph(), same = await ev(() => !!document.querySelector(".st-row:has([data-phhome-set])").__pb);
      c.check("a tap on 小组件 changes the note in place", b.on === "widgets" && /^小组件：/.test(b.note) && same, [b, same]); await c.tap('[data-phhome-set="list"]'); await c.sleep(400); c.check("and back", /^列表：/.test((await ph()).note));
      await c.tap('[data-lang-set="en"]'); await c.sleep(700); const e = await ph(); c.check("English: the same", /^List: /.test(e.note) && e.under && e.over <= 1, e); await c.shot("settings-en");
    } else c.check("desk settings: no 手机首页 row", await ph() === null);

    c.check("no page errors", !errs.length, errs);
  },
  cleanup({ su }) { while (sched.length) su("schedule", "rm", sched.pop()); while (mine.length) su("upsert-item", "--id", mine.pop(), "--stage", "done"); },
};
