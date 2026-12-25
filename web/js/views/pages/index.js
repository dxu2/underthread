// Dashboard pages: the PAGES table (one renderer per page), renderPage() and the widget-home switch, phaseFree(), the rules block and docs.
// t-oss-struct S10 (A5): moved out of app.js unchanged; a wire*() function, if any, holds the top-level event wiring and app.js calls it where
// the code used to run, so listeners register in the same order as before.


import { $, LS } from "../../core/util.js";
import { CATS, PLAT, STAGES, ago, agoH, dayKey, dayOff, grpLabel, hm, rowLabel, rtTag, srvT, stageLabel, t, titleEn, when, whenH, whoName } from "../../core/i18n.js";
import { ST, UI, byAct, byCreated, grpOf, archIx, idleDoing, idleL, items, laneOf, logsFor, logsInfo, logsOlder, mailAll, onYouCard } from "../../core/store.js";
import { aduty, agent, agents, aname, atitle, av, hasArt, ringOnce } from "../../core/av.js";
import { UE_ART, api, toast, utEmpty } from "../../core/ui.js";
import { hashPage, route } from "../../core/router.js";
import { autoFold, setChat } from "../chat.js";
import { openItem, snzLine } from "../drawer.js";
import { idcGo, idcMap } from "../cardref.js";
import { mgrState, renderHeader, ruCard } from "../header.js";
import { renderLeft } from "../left.js";
import { homeCounts, nrMail, logRows, logText, mailFiltered, mailGroups, mailPv, mailRep, mailRow, mbEmpty, mbGroups, mbRow, newReplies, nrBlock, nrRead, rdaStart, rdaTake, renderMailbox, sansName, wkFrom } from "../mail.js";
import { MOBQ, card, lsGet, lsSet, pageHead } from "./common.js";
import { lookBtns } from "../rolelook.js";
import { catPage, doneOpen, questsPage } from "./quests.js";
import { RV, askGroups, askGuard, decHead, decRow, decisions, grpHTML, nowBlock, reviewCard, reviewRow, todayBlock } from "./review.js";
import { ongoingPage, schedPage } from "./schedule.js";
import { renderNotes, wireNotes } from "./notes.js";
import { hooks, liveItem, mgrOnline, wkAttr, wkFx, wkTag, workersOf } from "../../app.js";
/* r-improve-1203 P4: a poll carries the text of the last few daily reports; an older one is fetched when you open it and kept until the page reloads */
const REPF = {};
function repFull(id) {
  const en = UI.lang === "en", f = REPF[id] || (REPF[id] = { p: 1 });
  if (f.p === 1) { f.p = 2;
    fetch("/api/history?k=report&id=" + encodeURIComponent(id)).then(r => r.ok ? r.json() : null).then(j => { REPF[id] = j && j.report ? j.report : { err: 1 }; }, () => { REPF[id] = { err: 1 }; })
      .then(() => { if (UI.page === "reports") renderPage(); }); }
  if (f.err) { delete REPF[id]; return `<div class="empty" role="status">${en ? "This report did not load. Tap its title twice to try again." : "这份日报没加载出来。点两下标题再试一次。"}</div>`; }
  return `<div class="empty" aria-busy="true">${en ? "Loading…" : "载入中…"}</div>`;
}
/* r-improve-1214 P2: resting standing cards (laneOf "standing") fold into one row under 待办: one click opens it, the choice is kept per place in this browser
   (rt.standOpen.<at>). A standing card with an unread reply for the user stays in view under the closed row; one that waits on the user is in 等你拍板 anyway. */
const standOpen = at => lsGet("rt.standOpen." + at, false) === true;
function standFold(g, at, row) {
  if (!g.length) return "";
  const en = UI.lang === "en", open = standOpen(at), show = open ? g : g.filter(i => nrMail(i.id).length), l = en ? `Ongoing · ${g.length}` : `常驻 · ${g.length} 张`;
  return `<button type="button" class="df-row st-fold" data-standfold="${esc(at)}" aria-expanded="${open}" title="${en ? "Ongoing cards between runs, not counted in To do" : "两次活动之间歇着的常驻卡，不算在待办里"}"><span>${l}</span><i aria-hidden="true">▸</i></button>${show.map(row).join("")}`;
}
/* r-improve-1215 P2: 设置 › 文档. Group names in words; a file that shares its name with others in the same layer shows the shortest folder part that tells
   them apart (verify/SKILL.md); files of your own layer (local/) carry a tag. Paths are always from the dashboard's folder, never the disk's. */
const DOC_G = { core: ["核心说明", "Core"], roles: ["角色说明 · 通用", "Role notes · shared"], docs: ["使用文档", "Guides"], ".claude/agents": ["队友设定", "Teammate setup"], ".claude/skills": ["技能", "Skills"], "local/roles": ["角色说明 · 你的一层", "Role notes · your layer"] };
const docOwn = p => p === "local" || p.startsWith("local/"), docTag = () => ` <small class="dcs-own">${UI.lang === "en" ? "your layer" : "你的一层"}</small>`;
const docList = { y: 0, p: 0 };
function docLabel(p) {
  if (docLabel.of !== UI.docs) { docLabel.of = UI.docs; const L = docLabel.m = new Map(), n = new Map(), tail = (q, k) => (docOwn(q) ? "1 " : "0 ") + q.split("/").slice(-k).join("/");
    for (const d of UI.docs || []) for (let k = 1, z = d.path.split("/").length; k <= z; k++) { const x = tail(d.path, k); n.set(x, (n.get(x) || 0) + 1); }
    for (const d of UI.docs || []) { const z = d.path.split("/").length; let k = 1; while (k < z && n.get(tail(d.path, k)) > 1) k++; L.set(d.path, d.path.split("/").slice(-k).join("/")); } }
  return docLabel.m.get(p) || p.split("/").pop();
}
/* r-improve-1215 P4 + 1220 P2: 设置 › 日志. Lines are grouped by day under a sticky head, the newest LOG_N rows are drawn and 「加载更早」 adds LOG_N more
   until the oldest line the server keeps. A line names its card instead of its id. */
const LOG_N = 100, LG = { n: LOG_N, rows: [], hold: null, busy: false };
/* 「常驻 · 」, 「定时：」 and the speaker's own name go; about 18 characters stay (a Latin letter is half a 汉字). Archived cards keep their name; a card that is
   gone from both lists is said to be gone, with its id, and is not a link. */
function logCard(id, name) {
  const en = UI.lang === "en", it = idcMap().get(id); if (!it) return `<span class="it gone">${en ? "card no longer here" : "卡已不在"} · ${esc(id)}</span> `;
  const full = en ? titleEn(it.title || "") : it.title || "", s = [...(sansName(full.replace(/^\s*(定时|Scheduled)\s*[·:：]\s*/, ""), name) || id)];
  let w = 0, i = 0; while (i < s.length && (w += s[i] > "\u2e7f" ? 1 : .55) <= 18) i++;
  return `<button type="button" class="it" data-item="${esc(id)}" title="${esc(`${full} · ${id}${it.archived ? (en ? " · archived" : " · 已归档") : ""}`)}">${esc(i < s.length ? s.slice(0, i).join("").trimEnd() + "…" : s.join(""))}</button> `;
}
function logDay(k) {
  const [y, m, d] = k.split("-").map(Number), D = new Date(y, m - 1, d), en = UI.lang === "en", far = y !== new Date().getFullYear(), rel = k === dayOff(0) ? t("today_w") : k === dayOff(-1) ? t("yesterday") : "";
  const day = en ? D.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", ...(far ? { year: "numeric" } : {}) }) : `${far ? y + "年" : ""}${m}月${d}日 周${"日一二三四五六"[D.getDay()]}`;
  return rel ? `${rel} · ${day}` : day;
}
/* a redraw (a new line, 加载更早) keeps the line you are reading where it is: note the first one in view and its place, put it back after the draw */
const logY = el => { let y = -$("#page").scrollTop; for (let e = el; e && e.id !== "page"; e = e.offsetParent) y += e.offsetTop; return y; };   /* layout only: the rows may be sliding in (.enter) */
function logHold() {
  LG.hold = null; const pg = $("#page"); if (!pg || pg.scrollTop < 40 || !LG.rows.length) return;
  const els = pg.querySelectorAll(".lg-l .log-i");
  for (let i = 0; i < els.length && i < LG.rows.length; i++) { const y = logY(els[i]); if (y + els[i].offsetHeight > 40) { LG.hold = { i, y, rows: LG.rows }; return; } }
}
function logUnhold() {
  const H = LG.hold; LG.hold = null; if (!H) return;
  const els = document.querySelectorAll(".lg-l .log-i"), at = new Map(LG.rows.map((r, i) => [r.l, i]));
  for (let i = H.i; i < H.rows.length; i++) { const j = at.get(H.rows[i].l); if (j == null || !els[j]) continue; if (i === H.i) $("#page").scrollTop += logY(els[j]) - H.y; return; }
}
async function logMore() {
  if (LG.busy) return; LG.busy = true; const ag = UI.logAgent, want = LG.n + LOG_N; let ok = true; renderPage();
  try { while (ag === UI.logAgent && logsInfo() && logsInfo().start && logRows(logsFor(ag).slice().reverse()).length < want) if (!await logsOlder()) { ok = false; break; } } catch (e) { ok = false; }
  LG.busy = false; if (ag !== UI.logAgent) return;
  if (ok) LG.n = want; else toast(UI.lang === "en" ? "Could not load earlier lines, try again" : "更早的没加载出来，再试一次", true);
  if (UI.page !== "settings" || UI.setTab !== "logs") return;
  renderPage(); const b = $("[data-logmore]"); if (b) b.focus({ preventScroll: true });
}
const HOME_N = 6;   /* r-improve-1216 P4: how many cards the phone home lists */
const PAGES = {
  notes() { return renderNotes(); },   /* t-notes: keeps its own DOM (returns null); notes are files in local/notes/ */
  quests() { return questsPage(); },
  market() { return window.Market ? Market.page(pageHead("market")) : pageHead("market"); },
  /* t-hm-build: web/market.js (null = keep its DOM) */
  /* t-roster-rail (11-21, option A): 团队 / Team in the left rail is the roster that used to be 设置 · 角色, cards as they were, plus
     改名 (display name) and 换头像 (one of the role's own pictures), web/js/views/rolelook.js. 设置 no longer has a 角色 tab (user, 11-21 22:03).
     (The old t-rb-build 团队 page in web/team.js has had no rail row since t-drop-team-tab; its home widget stays.) */
  crew() { return rosterPage(); },
  ongoing() { return Array.isArray(ST.schedules) ? schedPage() : ongoingPage(); },   /* t-ri1104-p3; t-schedule-ui: 定时 page when the server sends state.schedules */
  review() {
    if (widgetHome()) return window.Widgets ? Widgets.html($("#pagebody"), rulesBlock()) : rulesBlock();   // t-home-widgets: null = keep the current DOM
    const phoneLike = MOBQ.matches;   /* t-home-style-trim: on a desktop the 首页 is always the widget home above, so below here is the phone home */
    const hf = phoneLike ? (UI.hf || "review") : "review", wkc = wkFrom();   /* ri1107-P3: same 7 calendar days as the count */   // hf: set by the phone home strip's stat row
    const list = items().filter(i => i.id !== RV.pending && (hf === "week" ? (i.stage === "done" && i.closed && new Date(i.closed) > wkc) : hf === "review" ? onYouCard(i) : laneOf(i) === hf)).sort(UI.sort === "created" ? byCreated : byAct);
    const dec = hf === "review" ? decisions() : [];   // t-imp-p1
    const decH = list.length + dec.length ? decHead(list, dec) : "", decR = dec.map(decRow).join(""), today = hf === "review" && !list.length ? todayBlock() : "";
    const bar = (hf === "review" ? nrBlock() : "") + `<div class="ph-bar"><button data-sort="activity" class="${UI.sort === "activity" ? "on" : ""}">${t("by_cat_act")}</button>
      <button data-sort="created" class="${UI.sort === "created" ? "on" : ""}"><span class="gl" aria-hidden="true">▼ </span>${t("by_cat_new")}</button>
      <span class="count">${hf === "review" ? (UI.lang === "en" ? "On you" : "等你拍板") : hf === "week" ? (UI.lang === "en" ? "Shipped · 7 days" : "近 7 天交付") : stageLabel(hf)} <b>${list.length + dec.length}</b></span></div>`;   // t-home-nobtn: the 切回 button is gone; ⌘K「首页样式」and #home=classic stay as the back door
    const sz = hf === "review" ? snzLine() : "";   // ri1103-P2
    /* t-ri1104-p5: phone (and app-style desktop) home with nothing to approve: one quiet line instead of the big empty block,
       and no sort row (nothing to sort), so 此刻 / 今天交付 move up into the first screen. The sort row comes back with the first card. */
    if (!list.length && phoneLike && hf === "review" && !dec.length) return pageHead("review", nrBlock()) + sz + `<div class="dc-none dc-ok ue" role="status">${UE_ART}<b class="ue-h">${UI.lang !== "en" ? "线头都收好了" : "All threads tied off"}</b><i aria-hidden="true">✓</i><span class="ue-t">${t("empty_ok")}</span></div>` + today;
    const stand = hf === "todo" ? standFold(items().filter(i => laneOf(i) === "standing").sort(UI.sort === "created" ? byCreated : byAct), "home", i => reviewRow(i, false)) : "";   /* r-improve-1214 P2 */
    if (!list.length && stand) return pageHead("review", bar) + sz + utEmpty(t("empty_review")) + stand;
    if (!list.length) return pageHead("review", bar) + sz + (dec.length ? decH + decR : hf === "review" ? utEmpty(t("empty_review"), "dc-none top") : utEmpty(t("empty_review"))) + today;
    const seen = UI.seen.review || "";
    const fresh = list.filter(i => (i.activity || "") > seen);
    let html = pageHead("review", bar) + sz;
    const mob = phoneLike, rowf = i => reviewRow(i, !!seen && fresh.includes(i)), wrap = h => `<div class="act-list">${h}</div>`;
    if (mob && hf === "review") {   // P5: one flat column of review cards (new first, then by category), no group headers; the category sits in each card's meta line
      const rest = seen ? list.filter(i => !fresh.includes(i)) : list, cats = ["urgent", "main", "side", "daily", "ongoing"], isUg = i => i.category === "urgent";
      const ord = (seen ? fresh : []).concat(cats.flatMap(c => rest.filter(i => i.category === c)), rest.filter(i => !cats.includes(i.category))).sort((a, b) => isUg(b) - isUg(a));   /* urgent before new, so the short list below always has them */
      /* r-improve-1216 P4: only the first HOME_N entries (a same-question group = one entry), then one line that says
         how many cards are left and opens 委托, where the same 等你拍板 list is complete. Every urgent card and every group is always in: 委托 has no
         「全部 X」 row, so a group left out here could only be answered card by card. The counts above still count every card. */
      const all = askGroups(ord), must = e => e.g || isUg(e.it), decU = dec.filter(isUg).length;
      let q = Math.max(0, HOME_N - decU - all.filter(must).length);   /* places left for the others, in order */
      const show = all.filter(e => must(e) || q-- > 0), decS = dec.slice(0, Math.max(decU, HOME_N - show.length));
      const left = list.length + dec.length - show.reduce((n, e) => n + (e.g ? e.g.items.length : 1), 0) - decS.length, zh = UI.lang !== "en";
      const more = left ? `<button type="button" class="df-row hm-more" data-go="quests"><span>${zh ? `还有 ${left} 张 · 去「委托」看全部` : `${left} more · see all in Quests`}</span><i aria-hidden="true">›</i></button>` : "";
      const rc = i => reviewCard(i, !!seen && fresh.includes(i));   /* t-ri1113-a P3: the same sweep question on 3+ cards = one group card */
      return html + decH + `<div class="rv-list">${show.map(e => e.g ? grpHTML(e.g, "rv") + (e.g.open ? e.g.items.map(rc).join("") : "") : rc(e.it)).join("")}</div>` + decS.map(decRow).join("") + more + nowBlock();   // t-now-always
    }
    if (fresh.length && seen) html += `<div class="grp-h"><b>${UI.lang === "en" ? "New" : "新到待批"}</b> · ${fresh.length}</div>` + wrap(fresh.map(rowf).join(""));
    const rest = seen ? list.filter(i => !fresh.includes(i)) : list;
    for (const c of ["urgent", "main", "side", "daily", "ongoing"]) {
      const g = rest.filter(i => i.category === c); if (!g.length) continue;
      html += `<div class="grp-h"><b>${t(c)}</b> · ${g.length}</div>` + wrap(g.map(rowf).join(""));
    }
    return html + stand + (dec.length ? decH.replace('class="dc-h"', 'class="dc-h after"') + decR : "");
  },
  board() {
    const cutoff = Date.now() - 7 * 864e5;
    const list = items().filter(i => i.stage !== "done" || new Date(i.closed || i.updated) > cutoff);
    const en = UI.lang === "en", lane = {}; for (const i of list) (lane[laneOf(i)] = lane[laneOf(i)] || []).push(i);
    const mini = i => { const ws = workersOf(i.id); return `<div class="mini${ws.length ? " wk-on" : ""}" draggable="true" data-drag="${esc(i.id)}" data-item="${esc(i.id)}"${wkAttr(ws)}>${wkFx(ws)}<div class="t">${esc(i.title)}</div>${wkTag(ws)}<div class="m">${av(agent(i.owner), "sm", i.id)}${idleDoing(i) ? `<span class="tag">${rtTag(i) || idleL(i)}</span>` : ""}<span>${t(i.category)}</span><span>${when(i.activity)}</span></div></div>`; };
    /* r-improve-1214 P5: 完成 says which days it covers. Cards closed in those days but already swept to the archive (3 quiet days) are not in this column, so it says how many. */
    const day0 = dayKey(new Date(cutoff)), arc = archIx().filter(x => (x[3] || "") >= day0).length;
    const arcL = arc ? `<div class="bd-arc">${en ? `${arc} more closed in these 7 days ${arc === 1 ? "is" : "are"} in the archive; ⌘K finds ${arc === 1 ? "it" : "them"}` : `这 7 天里另有 ${arc} 张已收进归档，⌘K 能搜到`}</div>` : "";
    const none = s => s !== "done" ? (en ? "Nothing here now" : "现在没有") : arc ? "" : (en ? "Nothing closed in 7 days. Older cards are in the archive" : "近 7 天没有关单，更早的在归档里");
    const cols = STAGES.map(s => {
      let g = (lane[s] || []).sort(byAct); const total = g.length, st = s === "todo" ? (lane.standing || []).sort(byAct) : [], empty = !total && !st.length;
      const more = s === "done" && !UI.boardAll && !MOBQ.matches && total > 12 ? total - 12 : 0; if (more) g = g.slice(0, 12);   // t-web-audit 01: the done column shows the latest 12
      return { empty, h: `<div class="col${empty ? " bd-none" : ""}" data-drop="${s}"><div class="col-h"><span>${grpLabel(s)}${s === "done" ? `<small> · ${en ? "7 days" : "近 7 天"}</small>` : ""}</span><span>${total}</span></div>${g.map(mini).join("")}${more ? `<button class="col-more" data-board-all>${en ? `${more} more · show all` : `还有 ${more} 张 · 展开`}</button>` : ""}${empty && none(s) ? `<p class="bd-e">${none(s)}</p>` : ""}${s === "done" ? arcL : ""}${standFold(st, "board", mini)}</div>` };
    });
    /* an empty column gives its width to the others (desk only, --bd-c is read above 760px); it still takes a dropped card. All empty = equal columns. */
    return pageHead("board") + `<div class="board"${cols.every(c => c.empty) ? "" : ` style="--bd-c:${cols.map(c => c.empty ? "110px" : "minmax(118px,1fr)").join(" ")}"`}>${cols.map(c => c.h).join("")}</div>`;
  },
  logs() {
    const ids = ["", ...agents().map(a => a.id), "me"], en = UI.lang === "en";
    if ($("#pagebody .lg-l")) logHold(); else { LG.n = LOG_N; LG.rows = []; LG.hold = null; }
    const got = logsFor(UI.logAgent), list = (got || []).slice().reverse(), all = logRows(list), I = logsInfo(), older = !!(I && I.start);   /* ri1105-P4: logs come from /api/history while this tab is open */
    if (LG.hold) { const end = LG.rows[LG.rows.length - 1].l, i = all.findIndex(r => r.l === end); if (i >= LG.n) LG.n = i + 1; }   /* new lines on top do not push out the ones you are reading */
    const rows = LG.rows = all.slice(0, LG.n), line = l => UI.logAgent || l.text !== "mail_read";
    const have = list.filter(line).length, left = rows.length ? Math.max(have, older && I.count || 0) - rows[rows.length - 1].at : 0;
    /* lines per day, from every line held; the oldest day held may go on in what is not loaded, so it has no number until it is */
    const by = {}; for (const r of all) { const k = dayKey(new Date(r.l.t)); by[k] = (by[k] || 0) + (r.n || 1); }
    const part = older && all.length ? dayKey(new Date(all[all.length - 1].l.t)) : "";
    let day = "", h = "";
    for (const { l, hb, n } of rows) {
      const k = dayKey(new Date(l.t)), nm = whoName(l.agent), who = `<span class="tm">${hm(l.t)}</span>${l.agent === "me" ? av("me", "sm") : av(agent(l.agent), "sm")}<span>${esc(nm)}</span>`;
      if (k !== day) { h += `${day ? "</section>" : ""}<section class="lg-day"><h4 class="lg-d"><b>${logDay(k)}</b>${k === part ? "" : `<small>${en ? `${by[k]} line${by[k] === 1 ? "" : "s"}` : `${by[k]} 条`}</small>`}</h4>`; day = k; }
      h += hb ? `<div class="log-i hb">${who}<span>${en ? "Heartbeat" : "在线心跳"}${n > 1 ? ` × ${n}` : ""}</span></div>` : `<div class="log-i">${who}<span>${l.item ? logCard(l.item, nm) : ""}${esc(logText(l.text))}</span></div>`;
    }
    const more = left > 0 ? `<button type="button" class="df-row lg-more" data-logmore${LG.busy ? ' aria-busy="true"' : ""}><span>${LG.busy ? (en ? "Loading…" : "载入中…") : en ? `Load earlier (${left} more)` : `加载更早（还有 ${left} 条）`}</span></button>` : LG.n > LOG_N ? `<p class="lg-end">${en ? "That is the oldest line kept" : "再往前没有了"}</p>` : "";
    return pageHead("logs") + `<div class="filters"><div class="seg" data-seg="logs">${ids.map(id => `<button class="seg-i ${UI.logAgent === id ? "on" : ""}" data-logf="${esc(id)}">${id ? esc(whoName(id)) : t("all")}</button>`).join("")}</div></div><div class="lg-l">` +
      (rows.length ? h + "</section>" + more : `<div class="empty">${got ? t("empty") : en ? "Loading…" : "载入中…"}</div>`) + "</div>";
  },
  reports() {
    const list = (ST.reports || []).slice().reverse();
    const open = UI.openRep || (list[0] && list[0].id);
    if (UI.page === "reports" && list.some(r => r.id === open)) {   /* t-ri1114-a P1: reading a report reads its 日报 letter */
      const ids = mailAll().filter(m => !m.read && mailRep(m) === open).map(m => m.id); if (ids.length) nrRead(ids);
    }
    /* r-improve-1119 P3: the report comes by itself at report_time, so no standing 「让管家写日报」 button: before today's report is out the head says
       when it comes with a quiet 「现在就要一份 ›」; once it is out, nothing. */
    const today = dayKey(new Date()), outToday = (ST.meta && ST.meta.last_report_date === today) || list.some(r => r.date === today);
    const bar = outToday ? "" : `<div class="ph-bar rq-next"><span>${t("report_next", { t: (ST.meta && ST.meta.report_time) || "18:00" })}</span><button data-repreq>${t("report_req")} ›</button></div>`;
    return pageHead("reports", bar) +
      (list.length ? list.map(r => {
        /* t-ri1110-a P5: a body that opens with its own 「# 日报 …」 line said the title twice; that line becomes the row title (keeps the weekday) */
        if (r.slim && REPF[r.id] && REPF[r.id].body) r = REPF[r.id];
        const m = /^#\s+(日报[^\n]*)\n*/.exec(r.body || ""), head = m ? m[1].trim() : `${r.title} · ${r.date}`, body = m ? r.body.slice(m[0].length) : r.body;
        return `<div class="rep"><div class="rep-h" data-rep="${esc(r.id)}"><b>${esc(head)}</b><span class="dim">${whenH(r.t)}</span></div>
        ${r.id === open ? (r.slim ? repFull(r.id) : `<div class="md" style="margin-top:10px">${md(body)}</div>`) : ""}</div>`; }).join("") : `<div class="empty">${t("reports_empty", { t: "18:00" })}</div>`);
  },
  channels() {
    const its = items().filter(i => i.stage !== "done" || new Date(i.closed || i.updated) > Date.now() - 14 * 864e5);
    const col = (key, name, list) => `<div class="plat"><h3>${name}</h3><div class="sub">${list.length}</div>${list.sort(byAct).map(i =>
      { const ws = workersOf(i.id); return `<div class="mini${ws.length ? " wk-on" : ""}" data-item="${esc(i.id)}"${wkAttr(ws)}>${wkFx(ws)}<div class="t">${esc(i.title)}</div>${wkTag(ws)}<div class="m"><span class="tag">${rowLabel(i)}</span>${av(agent(i.owner), "sm", i.id)}<span>${t(i.category)}</span></div></div>`; }).join("")}</div>`;
    const none = its.filter(i => !(i.platforms || []).length && ["main", "side"].includes(i.category));
    /* r-improve-1214 P3: a platform with no card draws no box; the empty ones share one quiet line */
    const ps = Object.entries(PLAT).map(([k, n]) => [k, n, its.filter(i => (i.platforms || []).includes(k))]), full = ps.filter(x => x[2].length), bare = ps.filter(x => !x[2].length).map(x => x[1]), en = UI.lang === "en";
    return pageHead("channels") + (full.length ? `<div class="plats">${full.map(x => col(...x)).join("")}</div>` : "") +
      (bare.length ? `<p class="pt-none">${en ? `${bare.join(", ")}: no card is tagged with ${bare.length > 1 ? "these platforms" : "this platform"} right now` : `${bare.join("、")}：现在没有标了${bare.length > 1 ? "这些" : "这个"}平台的卡`}</p>` : "") +
      (none.length ? `<div class="grp-h"><b>${t("ch_none")}</b> · ${none.length}</div>` + none.map(card).join("") : "");
  },
  docs() {
    if (!UI.docs) { fetch("/api/docs").then(r => r.json()).then(d => { UI.docs = d; renderPage(); }).catch(() => { });   /* cut off by a reload or no connection: the next render asks again */ return pageHead("docs"); }
    docList.y = ($(".docs .dl") || {}).scrollTop || 0; docList.p = $(".docs") ? $("#page").scrollTop : 0;   /* the list scrolls on its own on desk; a redraw keeps its place, and the page's (WebKit goes to the top) */
    const groups = {}; for (const d of UI.docs) (groups[d.group] = groups[d.group] || []).push(d);
    /* t-phone-docs: phones stack the panes, so the text landed under the long list. .has-doc hides the list there (mobile.css) and
       .doc-back returns to it; on desk the back button is hidden and both panes stay. */
    const en = UI.lang === "en", back = UI.doc ? `<button type="button" class="doc-back" data-doc-back><svg viewBox="0 0 12 20" width="8" height="14" aria-hidden="true"><path d="M10 2 2 10l8 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>${en ? "All docs" : "全部文档"}<span>${esc(docLabel(UI.doc))}</span></button>` : "";
    const row = (g, d) => { const on = (UI.doc || UI.docLast) === d.path, own = docOwn(d.path) && !docOwn(g); return `<button class="${on ? "on" : ""}" data-doc="${esc(d.path)}" title="${esc(d.path)}" aria-label="${esc(d.path)}"${on ? ' aria-current="true"' : ""}>${esc(docLabel(d.path)).replace(/([\/_-])/g, "$1<wbr>")}${own ? docTag() : ""}</button>`; };
    /* the full place of the open file, from the dashboard's own folder, and the other layer's copy if there is one */
    const at = p => { const o = docOwn(p) ? p.slice(6) : "local/" + p, two = UI.docs.some(d => d.path === o);
      return `<div class="dcs-at"><code>${esc(p).replace(/([\/_-])/g, "$1<wbr>")}</code>${docOwn(p) ? docTag() : ""}${two ? `<button type="button" data-doc="${esc(o)}">${docOwn(p) ? (en ? "See the shared copy" : "看通用的那份") : en ? "See your layer's copy" : "看你那一层的"}</button>` : ""}</div>`; };
    return pageHead("docs") + `<div class="docs${UI.doc ? " has-doc" : ""}"><div class="dl">${Object.entries(groups).map(([g, ds]) => `<div class="g">${esc((DOC_G[g] || [g, g])[en ? 1 : 0])}</div>` + ds.map(d => row(g, d)).join("")).join("")}</div>
      <div class="md">${back}${UI.doc ? at(UI.doc) + (UI.docText ? md(UI.docText) : `<div class="empty">${en ? "Loading…" : "加载中…"}</div>`) : `<div class="empty">${t("docs_pick")}</div>`}</div></div>`;
  },
  mail() {
    const f = UI.mailFilter, mob = MOBQ.matches;
    let list = mailFiltered(300);
    const fs = [["all", t("all")], ["unread", t("unread")], ["reply", t("replies")], ["update", t("updates")], ["urgent", t("urgent")]];
    const segs = `<div class="seg" data-seg="mail">${fs.map(([k, n]) => `<button class="seg-i ${f === k ? "on" : ""}" data-mailf="${k}">${n}</button>`).join("")}</div>`;
    const head = mob   // t-mailbox-polish: phone = one row, filters + a small 全部已读 pill (masthead is hidden there)
      ? pageHead("mail") + `<div class="filters mb-row">${segs}<button class="btn-s mb-readall" data-mailall>${t("mark_all")}</button></div>`
      : pageHead("mail", `<div class="ph-bar"><button class="btn-s" data-mailall>${t("mark_all")}</button></div>`) + `<div class="filters">${segs}</div>`;
    if (mob) return head + (list.length ? `<div class="act-list">${ringOnce(() => mailGroups(list).map(mailRow).join(""))}</div>` : mbEmpty(t("empty_mail"), "empty calm"));
    return head +
      /* r-improve-1121 P2: the desk page uses the drop-down's rows (name, kind tag, card name, two-line preview; one card + one person folded) */
      (list.length ? `<div class="mb-page">${ringOnce(() => { const ix = new Map(items().map(i => [i.id, i])); return mbGroups(list).map((g, i) => mbRow(g, i, ix)).join(""); })}</div>` : mbEmpty(t("empty")));
  },
};
// ===== t-roster-rail: the 团队 / Team page (was 设置 · 角色). Same cards; a lead line counts the team; 改名 / 换头像 per card (rolelook.js) =====
function rosterPage() {
  const ls = ST.lessons || [], en = UI.lang === "en";
  window.RF && RF.ensure(() => { if (UI.page === "crew") renderPage(); });
  const all = agents(), on = all.filter(a => a.enabled !== false), busy = on.filter(a => a.status === "working" && a.id !== "manager").length;
  const lead = `<p class="rl-lead">${en ? `${on.length} on the team · ${busy} busy. Each card is one teammate: status, their cards, message, rename, avatar, transfer, retire.` : `${on.length} 位队员 · ${busy} 位在忙。每张卡是一位队员：状态、手上的单子、私信、改名、换头像、调岗、退休。`}</p>`;
  return pageHead("crew") + lead + `<div class="roster">${all.map(a => {

      const mine = items().filter(i => i.owner === a.id);
      const done = mine.filter(i => i.stage === "done"), arc = (((ST.meta || {}).archive || {}).by || {})[a.id] || [0, 0], nDone = done.length + arc[0], first = done.filter(i => !i.rejects).length + arc[1];   /* r-improve-1212 P1: older done cards sit in archive.json and count too */
      const adopted = ls.filter(l => l.agent === a.id && l.status === "adopted").length;
      const pend = ls.filter(l => l.agent === a.id && l.status === "pending");
      const cur = liveItem(a);   // t-now-closed: a closed card is not "current"
      return `<div class="rc frame ${a.enabled === false ? "disabled" : ""}">${hasArt(a, "jpg") || !(ST.meta && ST.meta.art) ? `<img class="rc-art" src="/static/art/${esc(a.id)}.jpg?v=1" alt="" width="560" height="840" loading="lazy" decoding="async" onerror="this.remove()">` : ""}<div class="rc-h" ${rcWho(a)}>${av(a, "lg")}<div><div class="nm">${esc(aname(a))}</div><div class="ti">${esc(atitle(a))}</div></div></div>
        <div class="du">${esc(aduty(a))}</div>
        <div class="now">${mgrOnline(a) || (a.id === "manager" && a.status === "idle" && !liveItem(a)) ? mgrNow(a) : a.status === "working" ? `<span style="color:var(--accent)">▶ ${t("working")}</span> ${esc(a.activity || "")} ${cur ? `· <a data-item="${esc(cur.id)}" href="#">${esc(cur.title)}</a>` : ""}` : `<span class="dim">${t(a.status || "idle")} ${a.last_seen ? "· " + ago(a.last_seen) : ""}</span>`}</div>
        <div class="stats"><div><b>${nDone}</b><small>${t("closed")}</small></div><div><b>${nDone ? Math.round(first / nDone * 100) + "%" : "—"}</b><small>${t("first_pass")}</small></div><div><b>${adopted}</b><small>${t("adopted")}</small></div></div>
        ${rcLinks(a)}
        ${rcTasks(a, mine)}
        ${pend.length ? `<div class="dim" style="font-size:12px;margin-top:6px"><a href="#" data-ui12go="review">${UI.lang === "en" ? `${pend.length} rule proposal(s) → Review page` : `${pend.length} 条规则提议 → 在「审核」页处理`}</a></div>` : ""}
        <div class="rc-bt"><button class="btn-s" data-chat="${esc(a.id)}">${t("dm")}</button>${lookBtns(a)}</div>${window.HT ? HT.acts(a) : ""}</div>`;
    }).join("")}</div>`;
}
/* r-improve-1218 P3: the manager's session is always "working"; with no card in hand it is only online, and its activity line is the last thing it
   did, maybe a day old. So: 在线 + 「上一件：…（时间）」. The time is when that line was written (activity_at, core/agents.py), left out when unknown. */
function mgrNow(a) {
  const en = UI.lang === "en", ms = mgrState(), x = String(a.activity || "").trim(), last = x && !/^(online|在线|watching|看着信箱)/i.test(x) ? x : "";
  if (!ms.on) return `<span class="dim">${esc(ms.txt)}</span>`;
  return `<span class="mg-on">● ${t("online")}</span>${last ? ` <span class="dim">${en ? "Last: " : "上一件："}${esc(last)}${a.activity_at ? (en ? ` (${agoH(a.activity_at)})` : `（${agoH(a.activity_at)}）`) : ""}</span>` : ""}`;
}
/* r-improve-1205 P5: the internal agent name (underthread-<id>) is not on the card any more; it is in the tooltip and in the name a screen reader says */
const rcWho = a => { const s = esc(`${aname(a)} · ${atitle(a)} · ${a.agent_name || (UI.lang === "en" ? "main session" : "主会话")}`); return `role="group" aria-label="${s}" title="${s}"`; };
// ===== t-agent-memory v2: 记忆 / 灵魂 pills on the role card (viewer lives in rolefiles.js; read-only) =====
function rcLinks(a) {
  const c = window.RF && RF.counts, n = c && c !== "old" ? c[a.id] : null;
  const soul = window.RF ? RF.soulFiles(a.id, a.agent_name).length : 0;
  const at = `data-rf-id="${esc(a.id)}" data-rf-agent="${esc(a.agent_name || "")}" data-rf-name="${esc(aname(a))}"`;
  return `<div class="rc-links"><button class="rf-pill" data-rf-open="mem" ${at}>${UI.lang === "en" ? "Memory" : "记忆"}${n != null ? ` <b>${n}</b>` : ""}</button><button class="rf-pill" data-rf-open="soul" ${at}>${UI.lang === "en" ? "Soul" : "灵魂"} <b>${soul}</b></button>${window.VoicePanel ? `<button class="rf-pill" data-vp-open="${esc(a.id)}" data-vp-name="${esc(aname(a))}">${UI.lang === "en" ? "Voice" : "声音"}</button>` : ""}</div>`;
}
function rcTasks(a, mine) {
  const x = UI.rcx[a.id] || {}, zh = UI.lang !== "en";
  const by = s => mine.filter(i => laneOf(i) === s);
  const row = i => `<div class="rt-r" data-item="${esc(i.id)}" role="link" tabindex="0"><span class="rt-t">${esc(i.title)}</span><span class="tag rt-s rt-${grpOf(i)}">${rowLabel(i)}</span></div>`;
  const groups = ["doing", "review", "todo", "waiting", "standing"].map(s => [s, by(s)]).filter(g => g[1].length);
  const done = by("done").sort((p, q) => String(q.updated || q.created || "").localeCompare(String(p.updated || p.created || "")));
  const open = groups.map(([s, g]) => `<div class="rt-g"><b>${grpLabel(s)}</b> · ${g.length}</div>` + g.map(row).join("")).join("");
  const nrows = groups.reduce((n, g) => n + g[1].length + 1, 0);
  const doneBlock = done.length ? `<button class="rt-dn" data-rcdone="${esc(a.id)}" aria-expanded="${!!x.done}">${x.done ? "▾" : "▸"} ${stageLabel("done")} · ${done.length}</button>` + (x.done ? done.slice(0, 3).map(row).join("") : "") : "";
  /* t-roster-polish: the Done toggle and its rows sit after the clipped open list (and its 展开全部), never inside it. Inside, a card with a
     short open list plus three done rows overflowed the 168px box without earning 展开全部 (row count ≠ height), so the list was cut off. */
  const body = open || (doneBlock ? "" : `<div class="rt-e">${zh ? "没有单子" : "No items"}</div>`);
  const long = nrows > 6;
  return `<div class="rt ${x.all ? "all" : ""}"><div class="rt-b">${body}</div>${long ? `<button class="rt-more" data-rcall="${esc(a.id)}" aria-expanded="${!!x.all}">${x.all ? (zh ? "收起" : "Less") : (zh ? "展开全部" : "Show all")}</button>` : ""}${doneBlock}</div>`;
}
// ===== ui12 (t-common-rules): 「待确认的规则」block under the review queue. Source: ST.lessons status=pending, newest first.
// agent "common" = team-wide (tag 「全员」). Buttons reuse data-lesson -> api("lesson"). The roster page only shows a count link now (de-dup). =====
function rulesBlock() {
  const en = UI.lang === "en";
  const ls = (ST.lessons || []).filter(l => l.status === "pending").sort((x, y) => (y.t || "").localeCompare(x.t || ""));
  if (!ls.length) return "";
  const rows = ls.map(l => {
    const common = l.agent === "common";
    const it = l.item ? (ST.items || []).find(i => i.id === l.item) : null;
    const who = common ? `<span class="av lg rl-team" title="${en ? "Team-wide" : "全员"}">${en ? "ALL" : "全员"}</span>` : av(agent(l.agent), "lg");
    const nm = common ? (en ? "Everyone" : "全员") : aname(agent(l.agent));
    const link = it ? `<a href="#" class="rl-src" data-item="${esc(it.id)}">${esc(it.title)}</a>` : "";
    const dim = l.t ? (en ? `proposed ${when(l.t)}` : `${when(l.t)} 提`) : "";   /* r-improve-1129 P5: the card title is already the link above; the date reads like every other time */
    return `<div class="rl-row ${common ? "common" : ""}">${who}<div class="rl-main"><div class="rl-top"><span class="rl-tag">${common ? (en ? "Team" : "全员") : (en ? "Rule" : "规则")}</span>${common ? `<span class="rl-tag">${en ? "Rule" : "规则"}</span>` : ""}<b class="rl-nm">${esc(nm)}</b>${link}</div>
      <div class="rl-tx">${esc(srvT(l.text))}</div><div class="rl-dim dim">${esc(dim)}</div></div>
      <div class="rl-bt"><button class="btn-s" data-lesson="${esc(l.id)}" data-d="adopt">${t("adopt")}</button><button class="btn-s" data-lesson="${esc(l.id)}" data-d="drop">${t("drop")}</button></div></div>`;
  }).join("");
  return `<div class="rl-block"><div class="grp-h"><b>${en ? "Rules awaiting your call" : "待确认的规则"}</b> · ${ls.length}</div>${rows}</div>`;
}

/* t-home-style-trim (11-11, user): the desktop 首页 is the widget home only (web/widgets.js + widgets.css); phones keep their own home */
/* t-home-sml P2 (11-22): a phone shows the same widget home (2 columns) only after the user turns it on in 设置 · 手机首页 (rt.phoneHome, per device);
   until then every phone keeps the list home exactly as before */
const phoneWg = () => LS.get("phoneHome", "list") === "widgets";
const widgetHome = () => UI.page === "review" && (!MOBQ.matches || phoneWg());
const phaseFree = h => h.replace(/--wp:-?[\d.]+s|animation-delay:-\d+ms|--wg-fd:-\d+ms| tl-(?:in|out)/g, "").replace(/(<time class="(?:wk-el|rel)"[^>]*>)[^<]*/g, "$1");   // t-home-flicker
function renderPage(scrollTop) {
  document.documentElement.dataset.home = widgetHome() ? "widgets" : "classic"; delete document.documentElement.dataset.dense;   /* t-home-style-trim: "widgets" on the desktop 首页, "classic" everywhere else (phones, other pages); data-dense is cleared for pages that still carry it */
  autoFold();
  const page = $("#page");
  let body = $("#pagebody", page);
  if (!body) { page.innerHTML = `<div class="office" id="officebox"></div><div id="pagebody"></div>`; body = $("#pagebody", page); }
  const ob = $("#officebox", page);
  if (UI.page === "review" && !widgetHome()) {   /* the widget home (desk, and a phone with 手机首页 = 小组件) has no D1 strip: its widgets carry the same counts */
    ob.hidden = false;
    if (window.HomeD) {   /* t-office-d1-s12: phones get the D1 / A2 strip (a desktop 首页 is always the widget home, t-home-style-trim) */
      HomeD.render(ob, { agents: agents(), counts: homeCounts() });
    } else { ob.hidden = true; ob.dataset.hv = ""; ob.innerHTML = ""; }
  } else { ob.hidden = true; ob.innerHTML = ""; }
  if (!PAGES[UI.page] && !CATS.includes(UI.page)) { UI.page = "review"; LS.set("page", "review"); hashPage("review"); renderLeft(); }   /* t-oss-secreview P0: an unknown page key (a crafted #page= link, an old saved value) lands on 首页; r-improve-1127 P5: the rail and the address follow */
  const html = (PAGES[UI.page] || (() => catPage(UI.page)))();
  if (html != null) {   // t-imp29-p4: a page may return null to keep its DOM (the asset library keeps scroll, focus and loaded thumbs across polls)
    // t-home-flicker (11-03): every state rev (any chat message) re-renders; on the phone / app-style home an unchanged page keeps its DOM, so the
    // spinners, breathing rings and sweeps don't restart. The compare ignores wall-clock phases and the elapsed labels the 20 s ticker keeps fresh.
    const hk = UI.page === "review" && !widgetHome() ? phaseFree(html) : "";
    if (!hk || hk !== body._hk || !body.firstElementChild) body.innerHTML = html;
    body._hk = hk;
  }
  if (scrollTop) page.scrollTop = 0;
  hooks.forEach(f => f("page"));
  /* last: on a phone one of the hooks above adds the page's own head, which moves the lines */
  if (UI.page === "settings") { logUnhold(); const l = $(".docs .dl"); if (l) { if (docList.p && !scrollTop) page.scrollTop = docList.p; if (docList.y) l.scrollTop = docList.y; } }
}

/* t-phone-docs: on a phone the opened text replaces the list, so bring the top of the docs block into view */
const docTop = () => { requestAnimationFrame(() => { const d = document.querySelector(".docs"); if (d && (matchMedia("(max-width: 760px)").matches || d.getBoundingClientRect().top < $("#page").getBoundingClientRect().top)) d.scrollIntoView({ block: "start" }); }); };

function wirePages() {
  wireNotes();   /* t-notes */
  // ===== ui20 (t-role-tasks): task list inside each roster card. Open work grouped doing > review > todo > waiting; done collapsed (latest 3). Rows reuse data-item -> openItem. =====
  UI.rcx = UI.rcx || {};
  document.addEventListener("click", e => {
    const d = e.target.closest("[data-rcdone]"), m = e.target.closest("[data-rcall]"); if (!d && !m) return;
    const id = (d || m).dataset.rcdone || (d || m).dataset.rcall; const x = UI.rcx[id] = UI.rcx[id] || {};
    if (d) x.done = !x.done; else x.all = !x.all; renderPage();
  });
  document.addEventListener("keydown", e => { const r = e.target.closest && e.target.closest(".rt-r"); if (r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openItem(r.dataset.item); } });
  { const r0 = PAGES.review; PAGES.review = function () { if (widgetHome()) return r0.call(this); return (window.Onboard ? Onboard.phoneCard() : "") + ruCard() + r0.call(this) + rulesBlock(); };   /* t-onboarding P0: the 开工清单 card under the stat row */ }   /* t-home-usage: ruCard() is "" off phones */   // t-home-widgets: the widget home puts the rules inside #wg itself
}

function wirePages2() {
  MOBQ.addEventListener("change", () => { if (ST) renderHeader(); if (UI.page === "review" || UI.page === "mail") renderPage(); });   // t-stamina-stale: the stamina subtitle differs on phones
  window.addEventListener("beforeunload", () => { if (UI.page === "review") { UI.seen.review = new Date().toISOString(); LS.set("seen", UI.seen); } });
  document.addEventListener("click", e => {
    const s = e.target.closest("[data-sort]"); if (s) { UI.sort = s.dataset.sort; LS.set("sort", UI.sort); renderPage(); }
    const nr = e.target.closest("[data-nr]"); if (nr) { openItem(nr.dataset.nr); return; }   // t-home-newreplies
    if (e.target.closest("[data-nr-all]")) rdaStart(newReplies().flatMap(g => g.ms.map(m => m.id)));
    if (e.target.closest("[data-board-all]")) { UI.boardAll = true; renderPage(); }
    const sf = e.target.closest("[data-standfold]"); if (sf) { const at = sf.dataset.standfold; lsSet("rt.standOpen." + at, !standOpen(at)); renderPage(); const b = $(`[data-standfold="${at}"]`); if (b) b.focus({ preventScroll: true }); return; }   /* r-improve-1214 P2: the click redraws the page; focus stays on the row */
    const df = e.target.closest("[data-donefold]"); if (df) { lsSet("rt.doneOpen." + df.dataset.donefold, !doneOpen(df.dataset.donefold)); renderPage(); }   // t-done-fold
    const lf = e.target.closest("[data-logf]"); if (lf) { UI.logAgent = lf.dataset.logf; LG.n = LOG_N; LG.rows = []; renderPage(); }
    const lc = e.target.closest(".lg-l .it[data-item]"); if (lc) return idcGo(lc, lc.dataset.item);
    if (e.target.closest("[data-logmore]")) logMore();
    if (e.target.closest("[data-repreq]")) api("report_request").then(() => toast(t("report_asked")));
    const rp = e.target.closest("[data-rep]"); if (rp) { UI.openRep = UI.openRep === rp.dataset.rep ? "-" : rp.dataset.rep; renderPage(); }
    const dc = e.target.closest("[data-doc]"); if (dc) { const path = dc.dataset.doc; UI.doc = path; UI.docText = ""; renderPage(); docTop();   /* t-phone-docs: show 加载中 + jump to the text at once */
      fetch("/api/doc?path=" + encodeURIComponent(path)).then(r => r.json()).then(j => { if (UI.doc !== path) return; UI.docText = j.text || j.error; renderPage(); }); }
    if (e.target.closest("[data-doc-back]")) { const was = UI.doc; UI.docLast = was; UI.doc = null; UI.docText = ""; renderPage();   /* t-phone-docs: back to the list, the doc just read in view */
      requestAnimationFrame(() => { const b = was && [...document.querySelectorAll(".docs [data-doc]")].find(x => x.dataset.doc === was); if (b) b.scrollIntoView({ block: "center" }); }); }
    const ls = e.target.closest("[data-lesson]"); if (ls) api("lesson", { id: ls.dataset.lesson, decision: ls.dataset.d });
    /* t-phone-filter-row v2: a pick inside the page's 1.4 s entrance (.enter, fx.js) would replay it on the rebuilt row (opacity 0 -> 1 under the sliding pill): end it first */
    const mf = e.target.closest("[data-mailf]"); if (mf) { UI.mailFilter = mf.dataset.mailf; const pb = $("#pagebody"); if (pb) pb.classList.remove("enter"); renderPage(); renderMailbox(); }
    if (e.target.closest("[data-mailall]")) rdaStart();   /* r-improve-1209 P1: held 4.5 s with 撤销 */
    const ml = e.target.closest("[data-mail]");
    if (ml) {
      const m = mailAll().find(x => x.id === ml.dataset.mail); if (!m) return;
      const mids = ml.dataset.mailids ? ml.dataset.mailids.split(",") : [m.id]; rdaTake(mids);
      api("mail_read", { ids: mids });
      const rep = mailRep(m);   /* t-ri1114-a P1: a 日报 letter opens that report, not the manager DM */
      if (m.item) openItem(m.item); else if (rep) route(new URLSearchParams("rep=" + rep)); else if (m.agent) setChat(m.agent);
    }
  });
  // board drag & drop
  document.addEventListener("dragstart", e => { const d = e.target.closest("[data-drag]"); if (d) e.dataTransfer.setData("text/item", d.dataset.drag); });
  document.addEventListener("dragover", e => { const c = e.target.closest("[data-drop]"); if (c && e.dataTransfer.types.includes("text/item")) { e.preventDefault(); c.classList.add("over"); } });
  document.addEventListener("dragleave", e => { const c = e.target.closest("[data-drop]"); if (c) c.classList.remove("over"); });
  document.addEventListener("drop", e => {
    const c = e.target.closest("[data-drop]"); if (!c) return; const id = e.dataTransfer.getData("text/item"); if (!id) return;
    e.preventDefault(); c.classList.remove("over"); const to = c.dataset.drop;
    if (to === "done") return askGuard(id, "done", skip => api("set_stage", { item: id, stage: to, skip_asks: skip || undefined }));
    api("set_stage", { item: id, stage: to });
  });
}

export { PAGES, rcLinks, rcTasks, rulesBlock, widgetHome, phoneWg, phaseFree, renderPage, docTop, wirePages, wirePages2 };
