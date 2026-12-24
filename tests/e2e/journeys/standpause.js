/* r-improve-1213 P5: a standing card with its own schedules. The card and the bottom bar say when it runs next; 暂停 lists the schedules that
 * stop with it and stops them; 开启 brings back exactly those. Cancel changes nothing. Own card per run and view.
 *   node tests/e2e/drive.js run tests/e2e/journeys/standpause.js --out <dir> [--views desk,phone] [--engines chromium,webkit] */
const RUN = Date.now().toString(36);
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=review",
  async run(c) {
    const p = c.p, tag = `${c.engine[0]}${c.view[0]}-${RUN}`, id = `sd-${tag}`, A = `早班 ${tag}`, B = `周末班 ${tag}`, O = `本来就停 ${tag}`;
    c.su("upsert-item", "--id", id, "--title", `常驻卡 ${tag}`, "--who", "smith", "--owner", "smith", "--category", "ongoing", "--kind", "task", "--stage", "doing");
    for (const [t, r] of [[A, "daily 23:58"], [B, "weekly sat 10:00"], [O, "daily 12:00"]]) c.su("schedule", "add", "--title", t, "--kind", "task", "--rule", r, "--text", "e2e", "--agent", "smith", "--item", id);
    const sch = async t => (await c.state()).schedules.find(s => s.title === t);
    c.su("schedule", "pause", (await sch(O)).id);
    const txt = sel => p.evaluate(s => ((document.querySelector(s) || {}).innerText || "").replace(/\s+/g, " "), sel);
    await c.until(() => p.evaluate(([i, n]) => App.items().some(x => x.id === i) && App.ST.schedules.filter(s => s.enabled && s.task && s.task.item === i).length === n, [id, 2]), 12000);
    await p.evaluate(i => App.openItem(i), id); await c.sleep(700);
    c.check("the bottom bar says when it runs next", /(下次|next) .*23:58/.test(await txt("#drawer .rt-on")), await txt("#drawer .rt-on"));
    c.check("the card line too, with the count", /(下次|next) .*23:58 · (共 2 个定时|2 schedules)/.test(await txt("#drawer .dw-rt")), await txt("#drawer .dw-rt"));

    await c.tap('#drawer [data-rt="pause"]'); await c.sleep(500);
    const dlg = await txt(".ncf");
    c.check("暂停 lists the two running ones only", dlg.includes(A) && dlg.includes(B) && !dlg.includes(O), dlg);
    await c.shot("confirm");
    await p.keyboard.press("Escape"); await c.sleep(500);
    c.check("cancel changes nothing", (await sch(A)).enabled && (await sch(B)).enabled);

    await c.tap('#drawer [data-rt="pause"]'); await c.sleep(500);
    await p.locator(".ncf button").filter({ hasText: /^(暂停|Pause)$/ }).first().click();
    c.check("both stop on the server", await c.until(async () => !(await sch(A)).enabled && !(await sch(B)).enabled, 8000));
    await c.until(async () => /停了|off too/.test(await txt("#drawer .dw-rt")), 8000);
    c.check("the card says so", /2 个定时也停了|2 schedules are off too/.test(await txt("#drawer .dw-rt")), await txt("#drawer .dw-rt"));
    await c.shot("paused");
    await c.tap('#drawer [data-rt="resume"]');
    c.check("开启 brings both back", await c.until(async () => (await sch(A)).enabled && (await sch(B)).enabled, 8000));
    c.check("the one that was off stays off", !(await sch(O)).enabled);
    for (const t of [A, B, O]) c.su("schedule", "rm", (await sch(t)).id);
  },
  cleanup() { },
};
