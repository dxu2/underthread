/* t-improve-merge batch 11: settings pages, first paint and small clean-ups.
 *  - 设置 › 日志: lines by day under a sticky head, 100 at a time, 「加载更早」 reaches the oldest one without moving what you read; a line names its card
 *    (archived too) and opens it, a card that is gone says so (r-improve-1215 P4, 1220 P2); a new line on top does not move the page either
 *  - 设置 › 文档: group names in words, files with one name told apart, your own layer tagged, the open file says where it lives (1215 P2)
 *  - the saved theme is on the first frame in every mode, and switching still brings that theme's pictures (1219 P5)
 *  - home edit mode: 「固定在最上面」 and S / M / L do not touch; each size says what it gives (1220 P3); 320 px: 「To do +14 ongoing」 is whole
 *  - settle() in drive.js leaves scroll-driven animations alone (1212 P3)
 *   node tests/e2e/drive.js run tests/e2e/journeys/settingslog.js --out <dir> [--views desk,phone] [--engines chromium,webkit]
 * Writes its own log lines and docs into the scratch copy. */
const cp = require("child_process");
const SEED = `
import json,os,datetime as dt
import stateutil as S
n=dt.datetime.now().astimezone()
T=["开始整理素材","对了一遍尺寸，改了两处","把清单按时间排好","草稿写完，等着看","换了一张封面","补上来源"]
with S.mutate() as st:
    base={k:v for k,v in st["items"][0].items()}
    mk=lambda i,t,**k: {**base,"id":i,"title":t,"title_en":"","owner":"writer","thread":[],"versions":[],"draft":"","tags":[],"category":"side","kind":"task",**k}
    S.archive_write([i for i in S.archive_load() if i["id"]!="sl-old"]+[mk("sl-old","定时：阳台番茄浇水记录",stage="done")])
    mine={"sl-live":mk("sl-live","花架尺寸核对，顺便把去年的旧木板也一起量一遍看看够不够用",stage="doing")}
    for k in range(14): mine[f"sl-s{k}"]=mk(f"sl-s{k}",f"常驻 · 绿植记录 {k}",stage="doing",category="ongoing",owner="ops")
    st["items"]=[i for i in st["items"] if i["id"] not in mine]+list(mine.values())
    ids=["sl-live","sl-old","sl-gone",""]; ag=["writer","artist","scout","ops"]
    st["logs"]=[{"t":(n-dt.timedelta(minutes=9*(900-k)+30)).isoformat(timespec="seconds"),"agent":ag[k%4],"item":ids[(k//5)%4],"text":"第一行，最早的一条" if k==0 else "mail_read" if k%11==5 else f"{T[k%6]} {k}"} for k in range(900)]
for p in ("local/roles",".claude/skills/sl-a",".claude/skills/sl-b"): os.makedirs(p,exist_ok=True)
for p in ("local/manager.md","local/roles/smith.md",".claude/skills/sl-a/SKILL.md",".claude/skills/sl-b/SKILL.md",".claude/skills/sl-b/a-long-reference-name-that-needs-two-lines-in-the-list.md"):
    open(p,"w").write("# 示例\\n\\n"+"一段示例文字。\\n\\n"*30)
`;
const FRAMES = () => { window.__fr = []; const f = () => { const R = document.documentElement; if (document.body) { const s = R.dataset.theme + "|" + getComputedStyle(document.body).backgroundColor; if (window.__fr[window.__fr.length - 1] !== s) window.__fr.push(s); } if (performance.now() < 4000) requestAnimationFrame(f); }; requestAnimationFrame(f); };
module.exports = {
  views: ["desk", "phone"],
  hash: () => "#page=logs&lang=zh",
  async run(c) {
    const p = c.p, phone = c.view === "phone", ev = (f, a) => p.evaluate(f, a), py = s => cp.execFileSync("python3", ["-c", s], { cwd: c.SCRATCH }).toString();
    const boot = async (page, lang, ls = {}) => { await ev(o => { for (const k in o) localStorage.setItem("rt." + k, JSON.stringify(o[k])); }, { lang, ...ls }); await p.goto(`${c.BASE}/#page=${page}&lang=${lang}`); await p.reload({ waitUntil: "load" });
      await p.waitForFunction(() => !document.getElementById("ut-splash") && window.App && App.ST && App.ST.meta, null, { timeout: 15000 }); await c.sleep(700); };
    const log = () => ev(() => { const g = document.querySelector("#page"), $ = s => [...document.querySelectorAll(s)]; return { rows: $(".lg-l .log-i").length, h: g.scrollHeight, top: g.scrollTop, more: ($(".lg-more")[0] || {}).innerText || "", end: ($(".lg-end")[0] || {}).innerText || "", days: $(".lg-d").map(e => e.innerText.replace(/\s+/g, " ")), first: ($(".lg-l .log-i")[0] || {}).innerText || "", ov: g.scrollWidth - g.clientWidth, focus: document.activeElement.className }; });
    const place = i => ev(i => { const e = document.querySelectorAll(".lg-l .log-i")[i]; return Math.round(e.getBoundingClientRect().top); }, i);

    for (const lang of ["zh", "en"]) {
      const zh = lang === "zh", L = s => `${lang}: ${s}`;
      py(SEED); await boot("logs", lang); await c.until(async () => (await log()).rows === 100, 9000);
      let a = await log(); const all = 900 - 82;
      c.check(L("100 rows, a short page, and the button counts the rest"), a.rows === 100 && a.h < (phone ? 8000 : 6000) && a.more.includes(String(all - 100)) && a.ov <= 0, a);
      const d = await ev(z => { const n = new Date(); return z ? `今天 · ${n.getMonth() + 1}月${n.getDate()}日 周${"日一二三四五六"[n.getDay()]}` : "Today · " + n.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); }, zh);
      const early = await ev(() => { const n = new Date(); return n.getHours() * 60 + n.getMinutes() < 45; });   /* the newest seeded line is 39 minutes old */
      c.check(L("the first day head names the day; rows show the time only"), (early || a.days[0].startsWith(d)) && /^\d{1,2}:\d{2}\s/.test(a.first), [a.days, a.first]);
      const names = await ev(() => { const q = s => document.querySelector(".lg-l " + s), t = e => e && [e.tagName, e.textContent, e.title || ""]; return { live: t(q('.it[data-item="sl-live"]')), old: t(q('.it[data-item="sl-old"]')), gone: t(q(".it.gone")), raw: document.querySelector(".lg-l").innerText.includes("sl-live") }; });
      c.check(L("a line names its card, shortened, the id on hover"), names.live[0] === "BUTTON" && names.live[1].startsWith("花架尺寸核对") && names.live[1].endsWith("…") && names.live[2].includes("sl-live") && !names.raw, names);
      c.check(L("an archived card keeps its name, without 「定时：」; a gone one says so and is no link"), names.old[1] === "阳台番茄浇水记录" && names.old[2].includes(zh ? "已归档" : "archived") && names.gone[0] === "SPAN" && names.gone[1].includes(zh ? "卡已不在" : "card no longer here"), names);
      await ev(() => { document.querySelector("#page").scrollTop = 900; }); await c.sleep(300);
      const st = await ev(() => { const pg = document.querySelector("#page").getBoundingClientRect(), h = [...document.querySelectorAll(".lg-d")].filter(e => e.getBoundingClientRect().top < pg.top + 30).pop(), r = h.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { top: Math.round(r.top - pg.top), solid: !/rgba?\(0, 0, 0, 0\)/.test(getComputedStyle(h).backgroundColor), on: h.contains(e) || e === h }; });
      c.check(L("the day head stays on top and covers the lines under it"), Math.abs(st.top) <= 3 && st.solid && st.on, st); await c.shot(`log-${lang}`);

      /* a new line arrives while you read */
      const mark = await ev(() => { const t = document.querySelector("#page").getBoundingClientRect().top + 40, L = [...document.querySelectorAll(".lg-l .log-i")], e = L.find(x => x.getBoundingClientRect().bottom > t); return { i: L.indexOf(e), y: Math.round(e.getBoundingClientRect().top), t: e.innerText }; });
      c.su("log", "sl-live", "writer", `又量了一遍 ${lang}`);
      await c.until(() => ev(x => document.querySelector(".lg-l .log-i").innerText.includes(x), `又量了一遍 ${lang}`), 9000); await c.sleep(300);
      const now = await ev(t => { const L = [...document.querySelectorAll(".lg-l .log-i")], i = L.findIndex(e => e.innerText === t); return { i, y: Math.round(L[i].getBoundingClientRect().top) }; }, mark.t);
      c.check(L("a new line on top does not move the line you are reading"), now.i > mark.i && Math.abs(now.y - mark.y) <= 2, [mark, now]);

      /* to the oldest line */
      let n = 0, jump = 0, last = (await log()).rows;
      while (n < 14 && (await log()).more) { await ev(() => document.querySelector(".lg-more").scrollIntoView({ block: "center" })); const y = await place(last - 1); if (n === 0) { await ev(() => document.querySelector(".lg-more").focus()); await p.keyboard.press("Enter"); } else await c.tap(".lg-more");
        await c.until(async () => (await log()).rows > last, 6000); jump = Math.max(jump, Math.abs(await place(last - 1) - y)); if (n === 0) { a = await log(); c.check(L("Enter loads 100 more and the focus stays on the button"), a.rows >= 200 && a.focus.includes("lg-more"), a); } last = (await log()).rows; n++; }
      a = await log(); const tail = await ev(() => [...document.querySelectorAll(".lg-l .log-i")].pop().innerText);
      c.check(L("加载更早 reaches the very first line, nothing jumps, no line is missing"), a.rows >= all + 1 && tail.includes("第一行，最早的一条") && jump <= 2 && !a.more && !!a.end, [n, a.rows, all, jump, tail]); await c.shot(`log-end-${lang}`);
      const uniq = await ev(() => { const L = [...document.querySelectorAll(".lg-l .log-i > span:last-child")].map(e => (/ (\d+)$/.exec(e.textContent) || [])[1]).filter(Boolean).map(Number); return { n: L.length, ok: L.every((x, i) => !i || x < L[i - 1]) }; });
      c.check(L("every line once, newest first"), uniq.ok && uniq.n === all - 1, uniq);

      /* one teammate; then the page starts short again */
      await ev(() => document.querySelector('[data-logf="scout"]').click()); await c.until(async () => (await log()).rows === 100, 6000); a = await log();
      const who = await ev(() => [...new Set([...document.querySelectorAll(".lg-l .log-i > span:nth-child(3)")].map(e => e.textContent))]);
      c.check(L("one teammate: only theirs, by day, 100 again, with their own count"), a.rows === 100 && who.length === 1 && a.days.length > 1 && a.more.includes("125"), [a, who]);
      await ev(() => document.querySelector('.lg-l .it[data-item="sl-old"]').click());
      c.check(L("the name of an archived card opens it"), await c.until(() => ev(() => App.UI.item === "sl-old" && document.querySelector("#drawer.open") && document.querySelector("#drawer").innerText.includes("阳台番茄浇水记录")), 6000), await ev(() => [App.UI.item, document.querySelector("#drawer").className, document.querySelector("#drawer").innerText.slice(0, 80)])); await ev(() => App.closeItem()); await c.sleep(500);

      if (zh) { await ev(() => document.querySelector('.lg-l .it[data-item="sl-live"]').click()); c.check(L("and a live one"), await c.until(() => ev(() => App.UI.item === "sl-live"), 4000)); await ev(() => App.closeItem()); await c.sleep(500); }

      /* a failed load says so and keeps the page */
      await ev(() => document.querySelector('[data-logf=""]').click()); await c.until(async () => (await log()).rows === 100, 6000);
      for (let i = 0; i < 2; i++) { await ev(() => document.querySelector(".lg-more").click()); await c.sleep(500); }
      await ev(() => { window.__f = window.fetch; window.fetch = (u, o) => /k=logs.*end=/.test(u) ? Promise.reject(new TypeError("offline")) : window.__f(u, o); });   /* page.route misses fetch in WebKit */ const was = (await log()).rows; for (let i = 0; i < 2; i++) { await ev(() => document.querySelector(".lg-more").click()); await c.sleep(500); } const f = await log(); const toast = await ev(() => document.body.innerText.includes(App.UI.lang === "en" ? "Could not load earlier" : "更早的没加载出来")); await ev(() => { window.fetch = window.__f; });
      c.check(L("no connection: a message, the lines stay, the button is still there"), toast && f.rows >= was && !!f.more, [was, f.rows, f.more, toast]);

      /* docs */
      await boot("docs", lang); await c.until(() => ev(() => document.querySelectorAll(".docs [data-doc]").length > 10), 6000);
      const D = await ev(() => { const l = q => { const b = document.querySelector(`.docs .dl [data-doc="${q}"]`); return b && [b.innerText.replace(/\s+/g, " ").trim(), b.title]; }, B = [...document.querySelectorAll(".docs .dl button")], vis = B.map(b => b.innerText.replace(/\s+/g, " ").trim()); const layer = B.map((b, i) => (b.dataset.doc.startsWith("local/") ? "L " : "S ") + vis[i]);
        return { g: [...document.querySelectorAll(".docs .dl .g")].map(e => e.innerText), a: l(".claude/skills/sl-a/SKILL.md"), b: l(".claude/skills/sl-b/SKILL.md"), m: l("manager.md"), lm: l("local/manager.md"), dup: layer.filter((x, i) => layer.indexOf(x) !== i), cut: B.filter(b => b.scrollWidth > b.clientWidth + 1).length, abs: /\/Users\/|\/home\/|\/tmp\//.test(document.querySelector("#pagebody").innerHTML) }; });
      c.check(L("groups are words, not folder names"), D.g[0] === (zh ? "核心说明" : "Core") && D.g.includes(zh ? "技能" : "Skills") && !D.g.some(x => /[/.]/.test(x)), D.g);
      c.check(L("same-named files are told apart; none is cut"), D.a[0] === "sl-a/SKILL.md" && D.b[0] === "sl-b/SKILL.md" && !D.dup.length && !D.cut, D);
      c.check(L("your own layer is tagged; no path of this computer is on the page"), D.lm[0].includes(zh ? "你的一层" : "your layer") && !D.m[0].includes(zh ? "你的一层" : "your layer") && !D.abs, D); await c.shot(`docs-${lang}`);
      await ev(() => { const b = document.querySelector('.docs [data-doc="local/manager.md"]'); b.scrollIntoView({ block: "center" }); b.click(); });
      const at = () => ev(() => { const e = document.querySelector(".dcs-at"); if (!e) return null; const r = e.getBoundingClientRect(), g = document.querySelector("#page").getBoundingClientRect(); return { t: e.innerText.replace(/\s+/g, " "), code: e.querySelector("code").textContent, btn: (e.querySelector("button") || {}).textContent, in: r.top >= g.top - 1 && r.bottom <= g.bottom, ov: document.querySelector("#page").scrollWidth - document.querySelector("#page").clientWidth }; });
      await c.until(() => ev(() => document.querySelector(".docs .md").innerText.includes("一段示例文字")), 5000); await c.sleep(300); let q = await at();
      c.check(L("the open file says where it is and which layer"), !!q && q.code === "local/manager.md" && q.t.includes(zh ? "你的一层" : "your layer") && q.in && q.ov <= 0, q); await c.shot(`doc-${lang}`);
      await c.tap(".dcs-at button"); await c.until(async () => (await at() || {}).code === "manager.md", 5000); q = await at(); c.check(L("one press goes to the shared copy"), !!q && q.code === "manager.md" && !!q.btn, q);
      if (!phone) {   /* the last file of a long list: its text is beside it */
        await ev(() => { const b = document.querySelector('.docs [data-doc="local/roles/smith.md"]'); b.scrollIntoView({ block: "center" }); b.click(); }); await c.sleep(700); const y = await ev(() => { const g = document.querySelector("#page").getBoundingClientRect(), b = document.querySelector('.docs .dl [data-doc="local/roles/smith.md"]').getBoundingClientRect(); return { ok: b.top >= g.top && b.bottom <= g.bottom, b: b.top, g: [g.top, g.bottom], l: document.querySelector('.docs .dl').scrollTop, s: document.querySelector('#page').scrollTop, d: document.querySelector('.docs').getBoundingClientRect().top }; }); q = await at();
        c.check(L("the text of the last file opens in view and the list keeps its place"), q.code === "local/roles/smith.md" && q.in && y.ok, [q, y]);
      }
    }

    /* first frame */
    await p.addInitScript(FRAMES); const DARK = /rgb\((?:\d|[1-4]\d), (?:\d|[1-4]\d), (?:\d|[1-4]\d)\)/;
    const amb = []; p.on("request", r => { if (/ambience\/[^?]*dark/.test(r.url())) amb.push(r.url().split("/").pop()); });
    for (const [nm, sys, ls, want] of [["manual day", "dark", { theme: "white", themeMode: "manual", ut: "ut" }, "white"], ["manual night", "light", { theme: "dark", themeMode: "manual", ut: "ut" }, "dark"], ["auto, system light", "light", { theme: "dark", themeMode: "auto", ut: "ut" }, "white"], ["auto, system dark", "dark", { theme: "white", themeMode: "auto", ut: "ut" }, "dark"], ["Ink, manual day", "dark", { theme: "white", themeMode: "manual", ut: "ink" }, "white"]]) {
      await p.emulateMedia({ colorScheme: sys }); await c.sleep(900); amb.length = 0;   /* a page on auto answers the change first */
      await boot("review", "zh", ls);
      const fr = await ev(() => window.__fr); c.check(`${nm}: every frame from the first is ${want}`, fr.length > 0 && fr.every(x => x.startsWith(want + "|") && DARK.test(x) === (want === "dark")) && (want === "dark" || !amb.length), [fr, amb]);
    }
    /* still in Ink, day: go to night, then auto, then the system changes */
    amb.length = 0; await ev(() => App.setTab("general")); await c.sleep(700); await ev(() => document.querySelector('[data-tmode="dark"]').click()); await c.sleep(1200);
    c.check(`switching to night works${phone ? "" : " and brings the night pictures"}`, await ev(() => document.documentElement.dataset.theme === "dark" && JSON.parse(localStorage.getItem("rt.theme")) === "dark") && (phone || amb.some(x => x.startsWith("amb-dark"))), amb);
    await p.emulateMedia({ colorScheme: "light" }); await ev(() => document.querySelector('[data-tmode="auto"]').click()); await c.sleep(900); const t1 = await ev(() => document.documentElement.dataset.theme); await p.emulateMedia({ colorScheme: "dark" }); await c.sleep(900);
    c.check("auto follows the system, there and back", t1 === "white" && await ev(() => document.documentElement.dataset.theme === "dark"), t1);

    /* home */
    for (const lang of ["zh", "en"]) {
      const zh = lang === "zh", L = s => `${lang}: ${s}`;
      if (phone) for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 844 }); await boot("home", lang, { theme: "dark", themeMode: "manual", ut: "ut", texture: "leather", phoneHome: "list" });
        const t = await ev(() => { const x = document.querySelector(".hv3-tag .hv-st"), k = x.closest(".hv3-tag").getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(x.parentElement); const q = g.getBoundingClientRect(); return { t: x.parentElement.innerText.replace(/\s+/g, " "), cut: x.scrollWidth - x.clientWidth, in: q.left >= k.left && q.right <= k.right + 1 }; });
        c.check(L(`${w} px: the standing count is whole`), t.cut <= 0 && t.in && /\d+ (常驻|ongoing)$/.test(t.t), t); if (w === 320) await c.shot(`tile-320-${lang}`); }
      for (const w of phone ? [390] : [1440, 1380]) {
        await p.setViewportSize({ width: w, height: phone ? 844 : 900 }); await boot("home", lang, { theme: "dark", themeMode: "manual", ut: "ut", texture: "leather", phoneHome: "widgets", chatFold: false });
        await ev(() => document.querySelector("[data-wg-edit]").click()); await c.until(() => ev(() => !!document.querySelector("#wg.edit .sct-pin")), 5000); await c.sleep(500);
        const e = await ev(() => { const pin = document.querySelector(".sct-pin"), sz = [...document.querySelectorAll(".wg-sz")].find(x => x.parentElement.contains(pin)), g = document.createRange(); g.selectNodeContents(pin); const a = g.getBoundingClientRect(), b = sz.getBoundingClientRect(); return { t: pin.innerText, w: a.width, hit: a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom, l: [...sz.querySelectorAll("button")].map(x => x.getAttribute("aria-label")) }; });
        c.check(L(`${w}: 固定在最上面 is clear of S / M / L, and each size says what it is`), e.w > 0 && !e.hit && e.t === (zh ? "固定在最上面" : "Always first") && e.l.length === 3 && new Set(e.l).size === 3 && e.l.every(x => x.length > 3), e);
        if (w !== 1380) await c.shot(`edit-${lang}`); await ev(() => { const b = document.querySelector("[data-wg-edit]"); if (b && document.querySelector("#wg.edit")) b.click(); });
      }
    }

    /* settle() finishes ordinary animations and leaves a scroll-driven one where the page is */
    if (await ev(() => typeof ScrollTimeline === "function")) {
      await ev(() => { const e = document.createElement("div"); e.id = "sl-an"; document.body.append(e); e.animate({ opacity: [1, 0] }, { fill: "both", timeline: new ScrollTimeline({ source: document.querySelector("#page") }) }); const f = document.createElement("div"); f.id = "sl-fin"; document.body.append(f); f.animate({ opacity: [0, 1] }, { duration: 60000, fill: "both" }); document.querySelector("#page").scrollTop = 0; });
      await c.shot("settle"); const o = await ev(() => ["sl-an", "sl-fin"].map(i => getComputedStyle(document.getElementById(i)).opacity)); c.check("a shot leaves scroll-driven animations alone", +o[0] > .9 && o[1] === "1", o);
    }
  },
};
