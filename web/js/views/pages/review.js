// Dashboard page 首页 / review: review cards, asks and their chips, quick approve with undo, groups, decisions, today / now / ship blocks.
// t-oss-struct S10 (A5): moved out of app.js unchanged; a wire*() function, if any, holds the top-level event wiring and app.js calls it where
// the code used to run, so listeners register in the same order as before.

import { $, LS } from "../../core/util.js";
import { agoH, dayKey, hm, rowLabel, t, when, whenH } from "../../core/i18n.js";
import { ST, UI, busy, byAct, items, onYou, onYouCard, poll, snoozed, urgFirst, waitMs, waitSince } from "../../core/store.js";
import { agent, agents, aname, av, avatarUrl } from "../../core/av.js";
import { api, closeModal, openModal, postAct, toast } from "../../core/ui.js";
import { DW, jumpState, openItem, renderDrawer } from "../drawer.js";
import { mailPv, nrDot, rdaCommit, sumPv } from "../mail.js";
import { MOBQ, actRow } from "./common.js";
import { renderPage } from "./index.js";
import { MGR_ON, dcDur, liveItem, mgrOnline, workersOf } from "../../app.js";
function reviewRow(it, fresh) {
  const a = agent(it.owner), th = it.thread_m != null ? it.thread_m : (it.thread || []).filter(x => x.kind !== "event").length;   /* thread_m: r-improve-1203 P4, the thread is cut short */
  return actRow({ attr: `data-item="${esc(it.id)}"`, av: av(a, "", it.id), ws: workersOf(it.id), unread: fresh, name: aname(a), title: it.title, time: agoH(it.activity || it.updated),
    preview: sumPv(it.summary || ""), chip: rowLabel(it), n: th, extra: waitTag(it) });
}
// ===== P5 (t-aes-p5): phone home 待审 = a review card per item: first image on top, owner + time, title, summary, 看详情 / 批准.
// 批准 only where the detail page has it (stage review AND kind plan / deliverable); questions and other kinds get 看详情 only.
// A tap on 批准 is held for RV_HOLD ms behind an undo pill before the same POST /api/action {kind:"approve"} the detail page sends.
const RV = { pending: null, timer: 0 }, RV_HOLD = 4500;
const rvCanApprove = it => !!it && it.stage === "review" && (it.kind === "plan" || it.kind === "deliverable");
/* the card's picture: the first image of the open draft, else of the item's attachments. Shared with the desk lane cards (common.js card, t-web-quest-cards). */
const cardImg = it => (it.draft_attachments && it.draft_attachments.length ? it.draft_attachments : it.attachments || []).find(p => /^(uploads|work)\/.+\.(png|jpe?g|webp|gif)$/i.test(p));
/* r-improve-1217 P1: the category word in a card's small print; 紧急活动 is red with a flag */
const catTag = it => it.category === "urgent" ? `<b class="ug-t">${t("urgent")} <span aria-hidden="true">⚑</span></b>` : t(it.category);
/* r-improve-1129 P3: past 24 h the card head says when (昨天 17:35 / 11/27 22:44), not 「36 小时前」 next to 「等了 1 天」 */
const rvAgo = iso => iso && Date.now() - new Date(iso) >= 23.5 * 36e5 ? whenH(iso) : agoH(iso);   // ago() rounds, so 23.5 h already reads 「24 小时前」
function reviewCard(it, fresh) {
  const a = agent(it.owner), zh = UI.lang !== "en";
  const img = cardImg(it);
  const kind = esc(t(onYouKind(it) || "deliverable"));
  const u = img && "/" + img.split("/").map(encodeURIComponent).join("/");
  const media = img ? `<div class="rv-media"><img src="/api/thumb?p=${encodeURIComponent(img)}&w=780" alt="" loading="lazy" data-fb="${esc(u)}" onerror="imgFb(this,'rm')"><span class="rv-kind">${kind}</span></div>` : "";
  const ok = rvCanApprove(it);
  return `<div class="rv-card${img ? "" : " no-img"}" data-item="${esc(it.id)}">${media}<div class="rv-body">
    <div class="rv-meta">${av(a, "sm", it.id)}<b>${esc(aname(a))}</b>${fresh ? `<i class="rv-dot"></i>` : ""}<span>· ${catTag(it)} · ${rvAgo(it.activity || it.updated)}</span>${waitTag(it)}<span class="rv-kind sm">${kind}</span></div>
    <h3>${nrDot(it.id)}${window.Onboard ? Onboard.exT(it) : esc(it.title)}</h3>${it.summary ? `<p>${esc(sumPv(it.summary))}</p>` : ""}${askRow(it, false, true)}
    <div class="rv-acts${ok ? "" : " one"}"><button class="rv-open" data-rv-open="${esc(it.id)}">${zh ? "看详情" : "Open"}</button>${ok ? `<button class="rv-ok${openAsks(it).length ? " has-ask" : ""}" data-rv-ok="${esc(it.id)}">${okBtnIn(it)}</button>` : ""}</div>
  </div></div>`;
}
// ===== t-imp-p1: 等你拍板 = review items + waiting items whose open draft is a plan or a question (the owner is waiting on the user).
// Shown as compact rows under the review cards; when nothing is waiting on review, the page shows 此刻 (who is working on what) and 今天交付.
const awaitsUser = it => !!it && it.stage === "waiting" && (it.kind === "plan" || it.kind === "question");
/* r-improve-1125 P3: a waiting card of another kind (task / deliverable) that still holds a question for the user is listed in 等你拍板 as 「问题」;
   its small stage tag (list card, detail header, search rows) says the same instead of 「等别人」. The stage menu keeps the real stage. */
const askWait = it => !!it && it.stage === "waiting" && !awaitsUser(it) && openAsks(it).length > 0;
const askWaitL = () => t("question");
/* r-improve-1130 P1 + r-improve-1218 P1: the one word for what a card on the user wants, the same on every list, the home counts, the detail header, ⌘K and
   phone search: an unanswered question -> question (问题), whatever the card's kind; else plan (方案); else deliverable (待验收). A kind added by an
   extension keeps its own label. null = the card is not on the user (its stage word is shown). t(kind) gives the text, .tag.<kind> the colour. */
const onYouKind = it => {
  if (!it || it.stage === "done") return null;
  const on = it.stage === "review" || awaitsUser(it);
  if (openAsks(it).length && (on || it.stage === "waiting" || !busy(it) && !snoozed(it))) return "question";
  return !on ? null : it.kind === "task" ? "deliverable" : it.kind;
};
// t-wait-days: a card on the user (review, or waiting on a plan / question) for more than 24 h gets an amber 「等了 N 天」 tag (same idea as 暂停).
// The wait starts at the last 提交审核 event in the thread; no such event -> it.updated.
/* r-improve-1119 P1: waitSince now lives in core/store.js (shared with widgets, ticker and the phone hero) */
/* fold (t-web-quest-cards-p2, desk lane cards): a card that came back from Later AND waits >24 h shows one pill, 「推迟过 · 2 天」 / "Snoozed · 2d", not two */
function waitTag(it, fold) {
  const s = snzWas(it), w = waitTag0(it); if (!fold || !s || !w) return s + w;
  const d = Math.floor(waitMs(it) / 864e5); return `<span class="wait-d snz" title="${UI.lang === "en" ? "Came back from Later" : "之前点过稍后，到点回来了"}">${UI.lang === "en" ? `Snoozed · ${d}d` : `推迟过 · ${d} 天`}</span>`;
}
const snzWas = it => it && it.snoozed && !snoozed(it) ? `<span class="snz-was" title="${UI.lang === "en" ? "Came back from Later" : "之前点过稍后，到点回来了"}">${UI.lang === "en" ? "Snoozed" : "推迟过"}</span>` : "";   // ri1103-P2
function waitTag0(it) {
  if (!onYouKind(it)) return "";   /* r-improve-1211 P1: a card in another stage that holds a question for the user waits too */
  const h = waitMs(it) / 36e5; if (!(h >= 24)) return "";
  const d = Math.floor(h / 24); return `<span class="wait-d">${UI.lang === "en" ? `Waiting ${d}d` : `等了 ${d} 天`}</span>`;
}
// ===== t-open-questions: it.asks = questions for the user with clickable options (stateutil ask / upsert-item --ask). An older server sends no asks: nothing shows. =====
const liveAsks = it => ((it && it.asks) || []).filter(a => !a.closed);
const openAsks = it => liveAsks(it).filter(a => !a.answer);
// t-btn-names: the approve button is named by what happens after the press (plan -> back to doing, the specialist goes on;
// deliverable -> the card closes; question -> the answer is recorded). Only labels: the action kinds (approve / done) are unchanged.
/* t-hr-build: an HR interview card's draft is approved with 批准入职 (the server runs new_role.py) */
const isHire = it => !!(it && it.hire && it.kind === "deliverable");
/* t-ht-build: a transfer card (hire.mode transfer) says 批准调岗 */
const isXfer = it => isHire(it) && it.hire.mode === "transfer";
const okLabel = (it, en = UI.lang === "en") => isXfer(it) ? (en ? "Approve transfer" : "批准调岗") : isHire(it) ? (en ? "Approve hire" : "批准入职") : it && it.kind === "plan" ? (en ? "Approve & start" : "批准开工") : it && it.kind === "question" ? (en ? "Answer" : "回答") : (en ? "Accept & close" : "验收 · 关单");
const okDone = (it, en = UI.lang === "en") => isXfer(it) ? (en ? "Approved · transferring" : "已批准 · 正在调岗") : isHire(it) ? (en ? "Approved · onboarding" : "已批准 · 正在办入职") : it && it.kind === "plan" ? (en ? "Approved · work begins" : "已批准开工 · 专员接着做") : it && it.kind === "question" ? (en ? "Answered" : "已回答") : (en ? "Accepted · card closed" : "已验收 · 卡已关");
const askLeft = (it, en = UI.lang === "en") => { const n = openAsks(it).length; return !n ? "" : en ? `${n} question${n > 1 ? "s" : ""} unanswered` : `还有 ${n} 个问题没答`; };
// ===== t-ask-rec: the asker's recommended option = ask.rec (written as "B*" in stateutil), else an option whose text says （推荐） (older asks).
// 「全按推荐」 shows when 2+ asks are open and at least one has a recommendation; it answers those after a 4.5 s undo hold, one ordinary answer each.
const REC_TXT = /[（(]\s*推荐/;
const recOf = a => (a && a.rec && a.options.includes(a.rec)) ? a.rec : ((a && a.options) || []).find(o => REC_TXT.test(o)) || null;
// t-opt-star: chat quick-reply chips. "B*" marks the manager's recommendation (same convention as --ask): the * is never shown or sent;
// the starred chip gets the 推荐 outline + badge. An option whose text already says （推荐） gets the outline only.
const optChips = (opts, mid, multi) => { const clean = o => String(o).replace(/\s*[*＊]\s*$/, ""); const star = opts.find(o => /[*＊]\s*$/.test(o)); const rec = star || opts.find(o => REC_TXT.test(o)) || null;
  const sel = multi && mid ? MSEL.get(mid) : null;   // t-hr-multiselect: --multi chips toggle; picks live in MSEL so a poll re-render keeps them lit
  return `<div class="opts${multi ? " opts-multi" : ""}">${opts.map(o => { const c = clean(o), r = o === rec, on = sel && sel.has(c); return `<button class="btn-s${r ? " rec" : ""}${on ? " on" : ""}" ${multi ? `data-mopt` : `data-opt`}="${esc(c)}"${multi ? ` aria-pressed="${on ? "true" : "false"}"` : ""}${mid ? ` data-mid="${esc(mid)}"` : ""}>${esc(c)}${r && !REC_TXT.test(c) ? `<i class="rec-b">${UI.lang === "en" ? "Rec." : "推荐"}</i>` : ""}</button>`; }).join("")}${multi ? msendBtn(mid, sel ? sel.size : 0) : ""}</div>`; };
const MSEL = new Map();   // mid -> Set of picked option texts (client only, until 发送)
const msendBtn = (mid, n) => `<button class="btn-s msend" data-msend="${esc(mid || "")}"${n ? "" : " disabled"}>${UI.lang === "en" ? (n ? `Send (${n})` : "Pick one or more") : (n ? `发送（${n}）` : "可多选")}</button>`;
// r-improve-1102 P2: a card chip wrapped in full-width brackets 「（chip）」 already reads as a bracket; drop the pair so the line does not break three ways
const CHIP_RE = '<span class="idc[^"]*"[^>]*>(?:(?!<\\/span>)[\\s\\S])*<\\/span>';
const chipParens = h => String(h).replace(new RegExp(`（\\s*(${CHIP_RE})\\s*）`, "g"), " $1 ")
  .replace(new RegExp(`(${CHIP_RE})\\s*([。，、；：！？」』]+)`, "g"), '<span class="idc-nw">$1$2</span>');   // punctuation stays on the chip's line
const optDone = (opts, said, at) => {   // r-improve-1102 P1; t-option-quote: at = time of the quoting reply
  const norm = x => String(x || "").replace(/\s*[*＊]\s*$/, "").replace(/\s+/g, " ").trim(), s = norm(said), en = UI.lang === "en";
  const parts = s.split(/\s*[、，,]\s*/), many = opts.map(norm).filter(o => o && parts.includes(o));
  const hit = many.length > 1 ? many.join("、") : opts.map(norm).find(o => o && (s === o || s.startsWith(o)));
  return `<div class="opt-done">${hit ? (en ? `✓ You chose “${esc(hit)}”` : `✓ 你选了「${esc(hit)}」`) : (en ? "Replied" : "已回复")}${hit && at ? ` · ${whenH(at)}` : ""}</div>`;
};
const AR = { pending: null, timer: 0, sent: null };   // pending = { id, picks: [{ ask, opt }], hand }; sent = the batch in flight (keeps the chip lit until the poll has the answer)
const arPick = (id, askId) => { for (const p of [AR.pending, AR.sent]) { const x = p && p.id === id && p.picks.find(x => x.ask === askId); if (x) return x.opt; } return undefined; };
function arButton(it) {
  const oa = openAsks(it), n = oa.filter(a => recOf(a)).length, zh = UI.lang !== "en";
  if (oa.length < 2 || !n || it.stage === "done" || (AR.pending && AR.pending.id === it.id)) return "";
  return `<button type="button" class="ask-allrec" data-ask-allrec="${esc(it.id)}">${zh ? `全按推荐（${n}）` : `Use recommended (${n})`}</button>`;
}
function arCommit(keepalive) {
  const P = AR.pending; if (!P) return;
  clearTimeout(AR.timer); AR.pending = null; arHide();
  if (keepalive) { P.picks.forEach(x => { try { fetch("/api/action", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "answer", item: P.id, ask: x.ask, opt: x.opt }) }); } catch (e) { } }); return; }
  const zh = UI.lang !== "en", it = ST.items.find(i => i.id === P.id), a0 = it && (it.asks || []).find(q => q.id === P.picks[0].ask), by = aname(agent((a0 && a0.by) || (it && it.owner)));
  AR.sent = P;
  P.picks.reduce((q, x) => q.then(() => api("answer", { item: P.id, ask: x.ask, opt: x.opt })), Promise.resolve())
    .then(() => toast(!P.hand ? (zh ? `已按推荐答了 ${P.picks.length} 题` : `${P.picks.length} answered as recommended`)
      : P.picks.length > 1 ? (zh ? `已回答 ${P.picks.length} 题 · 转给${by}` : `${P.picks.length} answered · sent to ${by}`) : (zh ? `已回答 · 转给${by}` : `Answered · sent to ${by}`)))
    .catch(() => { })
    .then(() => { if (AR.sent === P) AR.sent = null; pickPaint(P.id); if (UI.item === P.id) renderDrawer(); });
}
/* r-improve-1125 P1: the undo bar (#ar-undo, bottom right) shared by 全按推荐, one tapped option and 「全部 X」 */
function arBar(html, undoAttr) {
  rdaCommit();   /* r-improve-1209 P1: one undo pill at a time */
  let b = document.getElementById("ar-undo");
  if (!b) { b = document.createElement("div"); b.id = "ar-undo"; b.setAttribute("role", "status"); b.hidden = true; document.body.appendChild(b); }
  const zh = UI.lang !== "en";
  b.innerHTML = `<span class="rv-u-tx"><b>${html}</b>${zh ? "4.5 秒后发出" : "sending in 4.5 s"}</span><button type="button" ${undoAttr}>${zh ? "撤销" : "Undo"}</button><i class="rv-u-bar" style="--hold:${RV_HOLD}ms"></i>`;
  clearTimeout(b._h); b.hidden = false; arFloatPlace(b); void b.offsetWidth; b.classList.add("on");
  clearTimeout(b._p); b._p = setTimeout(() => { if (!b.hidden) arFloatPlace(b); }, 340);   // again once the dock bar has finished folding away (.dup)
}
/* t-undo-toast-pos C (for the floating bar only): with a card open, centre it over the detail column right above its dock, so it covers
   neither the chat column nor the chips; elsewhere (review list groups) the stylesheet place stays */
function arFloatPlace(b) {
  const vis = el => { const q = el && el.getBoundingClientRect(); return q && q.width && q.height ? q : null; };   /* .dw-dock is display:contents: anchor on its visible top part */
  const r = UI.item ? vis(document.querySelector("#drawer .dw-askbar:not([hidden]):not(.dup)")) || vis(document.querySelector("#drawer .composer")) : null;
  if (!r) { b.style.cssText = ""; return; }
  const w = Math.min(420, r.width - 16);
  b.style.cssText = `left:${Math.round(r.left + (r.width - w) / 2)}px;right:auto;width:${Math.round(w)}px;bottom:${Math.round(innerHeight - r.top + 10)}px;top:auto`;
}
/* t-undo-toast-pos B: a tapped option's undo row grows in place, right under the chip row that was tapped (detail dock, list card, home
   row): the eye stays where the finger was and nothing floats over chat. Poll re-renders replace that chip row, so while the pick is held a
   MutationObserver puts the row back under the new one; the countdown line keeps its phase through a negative animation-delay. */
const ARI = { el: null, host: null, at: 0, tap: null, mo: null, raf: 0 };
function arInHost() {
  const P = AR.pending, t = ARI.tap; if (!P || !t) return null;
  if (ARI.host && ARI.host.isConnected && ARI.host.getClientRects().length) return ARI.host;
  const sel = `[data-ask-item="${CSS.escape(P.id)}"][data-ask="${CSS.escape(t.ask)}"][data-ask-opt]`;
  const all = [...document.querySelectorAll(sel)].map(b => b.closest(".ask-opts")).filter(h => h && h.getClientRects().length);
  return all.find(h => arZone(h) === t.zone) || all[0] || null;
}
const arZone = el => el.closest(".dw-askbar") ? "bar" : el.closest("#drawer") ? "detail" : "page";   // the detail has two chip rows per question (list + dock bar)
function arPlace() {
  ARI.raf = 0;
  const row = ARI.el; if (!row || !AR.pending) return;
  const h = arInHost(); if (!h) { row.remove(); return; }
  if (h !== ARI.host) { if (ARI.host) ARI.host.classList.remove("aru-host", "aru-swap"); ARI.host = h; }
  h.classList.add("aru-host");
  if (arSwap(h, row)) return;
  let at = h; while (at.nextElementSibling && at.nextElementSibling.classList.contains("ri14-more")) at = at.nextElementSibling;
  if (at.nextElementSibling !== row) { const re = row._was; row.classList.toggle("re", !!re); row._was = true;   // re: back after a re-render, no entrance again
    row.querySelector(".rv-u-bar").style.animationDelay = `-${Date.now() - ARI.at}ms`; at.after(row); }
}
/* r-improve-1220 P5: on a phone list card the undo row takes the place of 「其他…」 / 「还有 N 题」 (they cannot be used during the hold anyway) instead of
   opening a new row, so the card keeps its height and nothing below it moves. It starts where the first of them sits and runs to the edge of the
   card; when an option shares that line and little room is left, only 「撤销」 with the countdown line is drawn (the lit chip says what was picked).
   A question with neither chip has no such place: the row opens under the options as before. */
function arSwap(h, row) {
  const f = MOBQ.matches && ARI.tap && ARI.tap.zone === "page" && h.querySelector(".ask-tail > *"); if (!f) return false;
  h.classList.add("aru-swap");
  const w = h.clientWidth - f.offsetLeft;
  if (row.parentElement === h) return true;
  row.classList.add("swap"); row.classList.toggle("tight", w < 210); row.classList.toggle("re", !!row._was); row._was = true;
  row.style.cssText = `left:${f.offsetLeft}px;top:${f.offsetTop}px;height:${f.offsetHeight}px;${w < 210 ? "" : `width:${w}px`}`;
  row.querySelector(".rv-u-bar").style.animationDelay = `-${Date.now() - ARI.at}ms`; h.append(row); return true;
}
function arInShow(html) {
  const zh = UI.lang !== "en";
  if (!ARI.el) { ARI.el = document.createElement("div"); ARI.el.id = "ar-in"; ARI.el.className = "aru-in"; ARI.el.setAttribute("role", "status"); }
  ARI.at = Date.now();
  ARI.el.innerHTML = `<span class="rv-u-tx"><b>${html}</b>${zh ? "4.5 秒后发出" : "sending in 4.5 s"}</span><button type="button" data-ar-undo>${zh ? "撤销" : "Undo"}</button><i class="rv-u-bar" style="--hold:${RV_HOLD}ms"></i>`;
  ARI.el.remove(); ARI.el._was = false; ARI.el.classList.remove("swap", "tight"); ARI.el.style.cssText = ""; arPlace();
  if (!ARI.mo) { ARI.mo = new MutationObserver(() => { if (!ARI.raf && AR.pending && (!ARI.el.isConnected || !ARI.host || !ARI.host.isConnected)) ARI.raf = requestAnimationFrame(arPlace); });
    ARI.mo.observe(document.body, { childList: true, subtree: true }); }
}
function arInHide() {
  if (ARI.mo) { ARI.mo.disconnect(); ARI.mo = null; } cancelAnimationFrame(ARI.raf); ARI.raf = 0;
  if (ARI.el) ARI.el.remove(); if (ARI.host) ARI.host.classList.remove("aru-host", "aru-swap"); ARI.host = null; ARI.tap = null;
}
/* every chip of this card on screen (list card, home row, detail) shows the held pick, else the stored answer; no page rebuild needed */
function pickPaint(id) {
  const it = ST.items.find(i => i.id === id); if (!it) return;
  document.querySelectorAll(`[data-ask-item="${CSS.escape(id)}"][data-ask-opt]`).forEach(b => {
    const a = (it.asks || []).find(q => q.id === b.dataset.ask); if (!a) return;
    const p = arPick(id, a.id); b.classList.toggle("on", p !== undefined ? p === b.dataset.askOpt : !!a.answer && a.answer.opt === b.dataset.askOpt);
    b.classList.toggle("rec", p === undefined && !a.answer && recOf(a) === b.dataset.askOpt);
  });
}
/* r-improve-1125 P1: one tapped option was sent at once (the card left 等你拍板 before a mis-tap could be taken back). Now it is held like
   全按推荐: the card stays where it is with the option lit, #ar-undo counts 4.5 s, then the ordinary answer action goes out. Another option on
   the same card replaces that question's pick and restarts the hold; picking the stored answer again drops the pick; a tap on another card
   sends the held one first. The approve / done guard sheet (askGuard) still answers at once. */
function pickStart(id, askId, opt, el) {
  const it = ST.items.find(i => i.id === id), a = it && (it.asks || []).find(q => q.id === askId); if (!a) return;
  if (GRP.pending) grpCommit();
  if (AR.pending && AR.pending.id !== id) arCommit();
  const P = AR.pending || (AR.pending = { id, picks: [] });
  P.hand = true;
  P.picks = P.picks.filter(x => x.ask !== askId);
  if (!(a.answer && a.answer.opt === opt)) P.picks.push({ ask: askId, opt });
  if (!P.picks.length) return arUndo();
  pickPaint(id);
  const zh = UI.lang !== "en", one = P.picks.length === 1 ? P.picks[0].opt : null;
  arFloatHide();   // t-undo-toast-pos B: a hand pick (also one joining a 全按推荐 hold) shows its undo in place, not floating
  ARI.tap = { ask: askId, zone: el ? arZone(el) : "page" }; ARI.host = el && el.closest(".ask-opts") || null;
  arInShow(one != null ? (zh ? (/[「『]/.test(one) ? `已选：${esc(one)}` : `已选「${esc(one)}」`) : `Picked “${esc(one)}”`) : (zh ? `已选 ${P.picks.length} 题` : `${P.picks.length} picked`));
  clearTimeout(AR.timer); AR.timer = setTimeout(() => arCommit(), RV_HOLD);
}
function arFloatHide() { const b = document.getElementById("ar-undo"); if (b && !b.hidden) { b.classList.remove("on"); clearTimeout(b._h); b._h = setTimeout(() => { b.hidden = true; }, 260); } }
function arHide() { arFloatHide(); arInHide(); }
function arStart(id) {
  const it = ST.items.find(i => i.id === id); if (!it) return;
  if (AR.pending) arCommit(); if (GRP.pending) grpCommit();   /* t-ri1113-a P3: one hold at a time (they share #ar-undo) */
  const picks = openAsks(it).map(a => ({ ask: a.id, opt: recOf(a) })).filter(x => x.opt); if (!picks.length) return;
  AR.pending = { id, picks }; const zh = UI.lang !== "en";
  if (UI.item === id) renderDrawer();
  arBar(zh ? `按推荐答 ${picks.length} 题` : `${picks.length} answered as recommended`, "data-ar-undo");
  clearTimeout(AR.timer); AR.timer = setTimeout(() => arCommit(), RV_HOLD);
}
function arUndo() { const P = AR.pending; if (!P) return; clearTimeout(AR.timer); AR.pending = null; arHide(); pickPaint(P.id); if (UI.item === P.id) renderDrawer(); }
/* ===== t-ri1113-a P3: the card sweep (twice a day) asks one and the same question on many cards. A card that is on you ONLY for one open ask
   (not in review) joins a group with every card whose ask has the very same text and options; GRP_MIN or more are drawn as one group row in
   等你拍板 (widget home + phone home). 「全部 X」 answers each card with the ordinary answer action after the same 4.5 s undo hold as 全按推荐;
   「逐张看」 expands the cards under the group row. Counts stay per card. Exact matches only, no fuzzy grouping. */
const GRP = { open: new Set(), pending: null, timer: 0 }, GRP_MIN = 3;
const grpAsk = it => { if (!it || it.stage === "review" || it.category === "urgent") return null;   /* r-improve-1217 P1: an urgent card always stands on its own, 「全部 X」 never answers it */
  const oa = openAsks(it); return oa.length === 1 ? oa[0] : null; };
const grpId = a => { const k = a.q + "\u241f" + a.options.join("\u241e"); let h = 5381; for (let i = 0; i < k.length; i++) h = (h * 33 + k.charCodeAt(i)) >>> 0; return "g" + h.toString(36); };
function askGroups(list) {   // -> list order kept: { it } per card, or one { g: { id, a, items, open, pend } } where the group's first card was
  const by = new Map(); list.forEach(it => { const a = grpAsk(it); if (a) { const k = grpId(a); if (!by.has(k)) by.set(k, []); by.get(k).push(it); } });
  const out = [], put = new Set();
  list.forEach(it => { const a = grpAsk(it), k = a && grpId(a), m = k && by.get(k);
    if (!m || m.length < GRP_MIN) return out.push({ it });
    if (put.has(k)) return; put.add(k);
    out.push({ g: { id: k, a: grpAsk(m[0]), items: m, open: GRP.open.has(k), pend: GRP.pending && GRP.pending.id === k ? GRP.pending.opt : null } }); });
  return out;
}
function grpHTML(g, cls = "") {   // the group row; the caller adds the member cards under it when g.open
  const zh = UI.lang !== "en", n = g.items.length, a = g.a, rec = recOf(a), by = agent(a.by || g.items[0].owner);
  const opts = rec ? [rec].concat(a.options.filter(o => o !== rec)) : a.options, last = g.items.reduce((t, i) => (i.activity || i.updated) > t ? (i.activity || i.updated) : t, "");
  const acts = g.pend
    ? `<div class="ri13-pend" role="status">${zh ? `4.5 秒后 ${n} 张都答「${esc(g.pend)}」` : `Answering all ${n} “${esc(g.pend)}” in 4.5 s`}</div>`
    : opts.map(o => `<button type="button" class="ri13-o${o === rec ? " rec" : ""}" data-ri13-all="${esc(g.id)}" data-ri13-opt="${esc(o)}">${zh ? `全部${esc(o)}` : `All: ${esc(o)}`}${o === rec && !REC_TXT.test(o) ? `<i class="rec-b">${zh ? "推荐" : "Rec."}</i>` : ""}</button>`).join("");
  return `<div class="ri13-grp${cls ? " " + cls : ""}${g.open ? " open" : ""}${g.pend ? " pend" : ""}" data-ri13-g="${esc(g.id)}"><div class="ri13-hd"><span class="ri13-n">${n}</span><div class="ri13-t"><b>${esc(a.q)}</b><small>${zh ? `${n} 张卡同一个问题 · ${esc(aname(by))} · ${agoH(last)}` : `Same question on ${n} cards · ${esc(aname(by))} · ${agoH(last)}`}</small></div></div>`
    + `<div class="ri13-acts">${acts}<button type="button" class="ri13-x" data-ri13-open="${esc(g.id)}" aria-expanded="${g.open}">${g.open ? (zh ? "收起 ‹" : "Fold ‹") : (zh ? "逐张看 ›" : "One by one ›")}</button></div></div>`;
}
const grpFind = id => askGroups(items().filter(onYouCard)).map(e => e.g).find(g => g && g.id === id);
function grpStart(id, opt) {
  const g = grpFind(id); if (!g || !g.a.options.includes(opt)) return;
  if (AR.pending) arCommit(); if (GRP.pending) grpCommit();
  GRP.pending = { id, opt, picks: g.items.map(it => ({ item: it.id, ask: grpAsk(it).id })) };
  const zh = UI.lang !== "en", n = GRP.pending.picks.length;
  arBar(zh ? `${n} 张都答「${esc(opt)}」` : `${n} cards: “${esc(opt)}”`, "data-ri13-undo");
  clearTimeout(GRP.timer); GRP.timer = setTimeout(() => grpCommit(), RV_HOLD);
  if (UI.page === "review") renderPage();
}
function grpCommit(keepalive) {
  const P = GRP.pending; if (!P) return;
  clearTimeout(GRP.timer); GRP.pending = null; arHide();
  const body = x => ({ kind: "answer", item: x.item, ask: x.ask, opt: P.opt });
  if (keepalive) { P.picks.forEach(x => { try { fetch("/api/action", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body(x)) }); } catch (e) { } }); return; }
  const zh = UI.lang !== "en";
  P.picks.reduce((q, x) => q.then(() => postAct("answer", body(x))), Promise.resolve())
    .then(() => toast(zh ? `已回答 ${P.picks.length} 张 · 都选了「${P.opt}」` : `${P.picks.length} cards answered “${P.opt}”`), e => toast(String(e.message || e), true))
    .then(() => poll(true)).catch(() => { });
}
function grpUndo() { if (!GRP.pending) return; clearTimeout(GRP.timer); GRP.pending = null; arHide(); if (UI.page === "review") renderPage(); }
// t-m-accept-btn: the detail dock's main button. Phones show the short label (the tail after it is hidden) and the open-question count as a badge;
// desktop keeps the full label and the line under it. Before, "Accept & close" + "1 question unanswered" wrapped and pushed out of a 390 px dock.
const okShort = (it, en = UI.lang === "en") => it && it.kind === "plan" ? (en ? "Approve & start" : "批准开工") :   /* t-oss-polish-1121 ④: the phone dock says 开工 too (a bare 批准 hid that nothing starts before it) */
   it && it.kind === "question" ? (en ? "Answer" : "回答") : (en ? "Accept" : "验收");
const okDockIn = (it, full, short) => { const l = askLeft(it), n = openAsks(it).length, tail = short && full.startsWith(short) ? full.slice(short.length) : "";
  return `<b><span class="ok-s">${esc(tail ? short : full)}</span>${tail ? `<span class="ok-x">${esc(tail)}</span>` : ""}</b>${n ? `<i class="ok-n" aria-hidden="true">${n}</i><small class="ok-ask">${l}</small>` : ""}`; };
const okAria = (it, full) => { const l = askLeft(it); return ` aria-label="${esc(full + (l ? (UI.lang === "en" ? ", " : "，") + l : ""))}"`; };
const okBtnIn = it => { const l = askLeft(it); return `<b>${okLabel(it)}</b>${l ? `<small class="ok-ask">${l}</small>` : ""}`; };   // label + the open-question line under it
function askChips(it, a, cls = "", tail) {   /* tail: extra html kept on one line with 「其他…」 (askRow tail mode) */
  const done = it.stage === "done", zh = UI.lang !== "en";
  const pend = arPick(it.id, a.id), rec = !a.answer && pend === undefined && recOf(a);   // t-ask-rec; r-improve-1125 P1: a held pick drops the filled 推荐 look (two filled chips read as two picks)
  const oth = a.other !== false && !done ? `<button type="button" class="ask-o ghost" data-ask-other="${esc(a.id)}" data-ask-item="${esc(it.id)}">${zh ? "其他…" : "Other…"}</button>` : "";
  return `<div class="ask-opts${cls}">${a.options.map(o => `<button type="button" class="ask-o${(pend !== undefined ? pend === o : !!a.answer && a.answer.opt === o) ? " on" : ""}${rec === o ? " rec" : ""}" data-ask-opt="${esc(o)}" data-ask="${esc(a.id)}" data-ask-item="${esc(it.id)}"${done ? " disabled" : ""}>${esc(o)}${rec === o && !REC_TXT.test(o) ? `<i class="rec-b">${zh ? "推荐" : "Rec."}</i>` : ""}</button>`).join("")}${tail == null ? oth : `<span class="ask-tail">${oth}${tail}</span>`}</div>`;
}
function askCard(it, a, n) {
  const zh = UI.lang !== "en", by = aname(agent(a.by || it.owner));
  const ans = a.answer ? `<div class="ask-a">${zh ? `你选了「${esc(a.answer.opt)}」· ${when(a.answer.t)} · 已转给${esc(by)}${it.stage !== "done" ? " · 点别的选项可以改选" : ""}` : `You chose “${esc(a.answer.opt)}” · ${when(a.answer.t)} · sent to ${esc(by)}`}</div>` : "";
  return `<div class="ask${a.answer ? " done" : ""}" data-askq="${esc(a.id)}"><div class="ask-q"><span class="n">${a.answer ? "✓" : n}</span><span>${esc(a.q)}</span></div>${askChips(it, a)}${ans}</div>`;
}
function askBlock(it) {
  const all = liveAsks(it); if (!all.length) return "";
  const n = openAsks(it).length, zh = UI.lang !== "en"; let i = 0;
  const arb = arButton(it);   // t-ask-rec
  const head = `<div class="sec-h ask-h${n ? " on" : ""}"><i></i>${zh ? `要你拿主意 · ${n ? `还剩 ${n} 个` : "都答了"}` : `Your call · ${n ? `${n} open` : "all answered"}`}${arb}</div>${arb ? `<div class="ask-recnote">${zh ? "带「推荐」的是提问人给的建议。点「全按推荐」一次答完，再单独改不同意的几题。" : "Marked options are the asker's recommendation. Use them all at once, then change any you disagree with."}</div>` : ""}`;
  const list = `<div class="ask-list">${all.map(a => askCard(it, a, a.answer ? 0 : ++i)).join("")}</div>`;
  if (n) return head + list;
  // t-ui-next 1: every question answered -> one summary row (tap to expand and change a pick); the open state survives poll re-renders
  const open = DW.askOpen.has(it.id), picks = all.map(a => a.answer.opt).join(" · ");
  return `${head}<button type="button" class="uin-asum${open ? " open" : ""}" data-uin-asks aria-expanded="${open}"><b>${zh ? `${all.length} 个问题都答了` : `${all.length} answered`}</b><span class="p">${esc(picks)}</span><span class="t">${open ? (zh ? "收起 ▴" : "Hide ▴") : (zh ? "展开 ▾" : "Show ▾")}</span></button>${open ? list : ""}`;
}
function askRow(it, dock, tail) {   /* tail (t-web-quest-cards-p2, desk lane cards; every phone list card since r-improve-1213 P3): 「其他…」 and 「还有 N 题 ›」 sit together at the end of the chip row */   // list cards: the first open question with its options, answerable in place (dock = the card's own question bar)
  const oa = openAsks(it); if (!oa.length) return "";
  const zh = UI.lang !== "en", a = oa[0], n = oa.length - 1;
  /* t-ri1114-a P4: list cards clamp the question to 2 lines (ri14-clamp) and 「+N」 is a button that opens the card at 「要你拿主意」 */
  /* r-improve-1129 P1: in the dock the rest used to be an inert 「+N」; now a 「还有 N 题 ›」 button in the title line that scrolls up to 「要你拿主意」 */
  const more = !n || dock ? "" : `<button type="button" class="ri14-more" data-askjump="${esc(it.id)}">${zh ? `还有 ${n} 题` : `${n} more`}<span aria-hidden="true">›</span></button>`;
  const dmore = n && dock ? `<button type="button" class="ri14-more ask-dmore" data-askjump="${esc(it.id)}">${zh ? `还有 ${n} 题 ›` : `${n} more ›`}</button>` : "";
  return `<div class="ask-row${dock ? "" : " ri14-clamp"}"><div class="ask-rt"><i></i><b>${zh ? `${oa.length} 个问题要你选` : `${oa.length} question${oa.length > 1 ? "s" : ""} for you`}</b>${dmore}<span><span class="ask-sep"> · </span>${esc(a.q)}</span></div>${tail ? askChips(it, a, " sm", more) : askChips(it, a, " sm") + more}</div>`;
}
/* t-ri1114-a P4: 「还有 N 题 ›」 on a list card opens the card scrolled to 「要你拿主意」 (same placing as seekItem) */
function askJump(id) {
  if (UI.item !== id) openItem(id);   /* r-improve-1129 P1: from the open card's own dock, don't reopen it (that rebuilt the bar and folded it) */
  let tries = 0, set = -1;
  const place = () => {
    const sc = $("#drawer .dw-scroll"), h = sc && UI.item === id ? $(".ask-h", sc) : null; if (!h) return false;
    DW.pin = false; DW.jumpT = 0;
    sc.scrollTop = set = Math.max(0, sc.scrollTop + h.getBoundingClientRect().top - sc.getBoundingClientRect().top - 12); jumpState(); return true;
  };
  const go = () => { if (UI.item !== id) return;
    if (place()) [400, 1200].forEach(ms => setTimeout(() => { const sc = $("#drawer .dw-scroll"); if (sc && UI.item === id && Math.abs(sc.scrollTop - set) < 2) place(); }, ms));
    else if (++tries < 20) setTimeout(go, 150); };
  go();
}
// t-m-ask-sheet: the dock's question bar is one line (● n 个问题 · question ⌄) until tapped. A question shown here for the first time opens it;
// after that it stays as the user left it while the card is open (ab._open lives on the bar, which is rebuilt each time a card opens).
const ASK_CV = `<svg class="ask-cv" viewBox="0 0 12 8" width="12" height="8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 1.75 6 6.25l4.5-4.5"/></svg>`;
function askFold(ab, it) {
  const a = openAsks(it)[0]; if (!a) return;
  const seen = LS.get("askSeen", []);
  if (!seen.includes(a.id)) { seen.push(a.id); LS.set("askSeen", seen.slice(-200)); ab._open = true; }
  const open = !!ab._open, rt = $(".ask-rt", ab);
  ab.classList.toggle("fold", !open);
  if (rt) { rt.setAttribute("role", "button"); rt.tabIndex = 0; rt.setAttribute("aria-expanded", String(open)); rt.insertAdjacentHTML("beforeend", ASK_CV); }
}
function askFoldWire(ab) {
  const tg = e => { const rt = e.target.closest(".ask-rt"); if (e.target.closest("[data-askjump]")) return;   /* r-improve-1129 P1: the 「还有 N 题」 button jumps, it doesn't fold */
    if (!rt || (e.type === "keydown" && e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault(); ab._open = ab.classList.contains("fold"); ab.classList.toggle("fold", !ab._open); rt.setAttribute("aria-expanded", String(ab._open)); };
  ab.addEventListener("click", tg); ab.addEventListener("keydown", tg);
}
const AG = { draw: null };
// approve / done while questions are open: a sheet lists them (answerable in place); 跳过 sends skip_asks so the server lets it through and logs what was skipped
function askGuard(id, k, proceed) {
  const it = ST.items.find(i => i.id === id);
  if (!openAsks(it).length) return proceed(false);
  const zh = UI.lang !== "en", verb = k === "approve" ? (zh ? okLabel(it, false) : okLabel(it, true).toLowerCase()) : (zh ? "完成" : "mark done");
  const draw = m => {
    const cur = ST.items.find(i => i.id === id) || it, oa = openAsks(cur); let i = 0;
    m.innerHTML = oa.length
      ? `<h2>${zh ? `还有 ${oa.length} 个问题没回答` : `${oa.length} question${oa.length > 1 ? "s" : ""} still open`}</h2><p class="ask-gp">${zh ? `${esc(aname(agent(cur.owner)))}在这张单子里问了你。可以现在点选；也可以跳过直接${verb}，跳过的问题会记在动态里，管家会转成后续单子。` : `Answer here, or skip and ${verb}: skipped questions are logged and the manager follows up.`}</p>
         <div class="ask-list">${oa.map(a => askCard(cur, a, ++i)).join("")}</div>
         <div class="foot"><button class="btn" data-ag-skip>${zh ? `跳过，直接${verb}` : `Skip, ${verb}`}</button><button class="btn primary" data-ag-first>${zh ? "先回答" : "Answer first"}</button></div>`
      : `<h2>${zh ? "问题都回答了" : "All answered"}</h2><p class="ask-gp">${zh ? `可以${verb}了。` : `Ready to ${verb}.`}</p>
         <div class="foot"><button class="btn" data-ag-x>${zh ? "取消" : "Cancel"}</button><button class="btn primary" data-ag-go>${zh ? verb : "Go"}</button></div>`;
    const q = sel => m.querySelector(sel);
    if (q("[data-ag-skip]")) q("[data-ag-skip]").onclick = () => { closeModal(); proceed(true); };
    if (q("[data-ag-first]")) q("[data-ag-first]").onclick = () => { closeModal(); if (UI.item === id) { const l = $("#drawer .ask-list"); if (l) l.scrollIntoView({ behavior: "smooth", block: "center" }); } else openItem(id); };
    if (q("[data-ag-go]")) q("[data-ag-go]").onclick = () => { closeModal(); proceed(false); };
    if (q("[data-ag-x]")) q("[data-ag-x]").onclick = closeModal;
  };
  openModal("", m => { m.classList.add("ask-guard"); AG.draw = () => draw(m); draw(m); });
}
const decisions = () => items().filter(onYou).filter(awaitsUser).sort(urgFirst(byAct));
function decHead(list, dec) {
  /* r-improve-1130 P1: the parts are the words on the cards below (onYouKind) and always add up to the total; an extension's kind counts as 待验收 */
  const zh = UI.lang !== "en", all = list.concat(dec), n = { question: 0, plan: 0, deliverable: 0 };
  all.forEach(i => { const k = onYouKind(i); n[k in n ? k : "deliverable"]++; });
  const parts = Object.keys(n).filter(k => n[k]).map(k => zh ? `${t(k)} ${n[k]}` : `${n[k]} ${{ question: "question", plan: "plan", deliverable: "to review" }[k]}${k !== "deliverable" && n[k] > 1 ? "s" : ""}`);
  return `<div class="dc-h">${zh ? "等你拍板" : "Waiting on you"}<small>${all.length}</small><span class="r">${parts.join(" · ")}</span></div>`;
}
function decRow(it) {
  const a = agent(it.owner), zh = UI.lang !== "en", plan = it.kind === "plan";
  const what = esc(t(onYouKind(it) || it.kind));   /* r-improve-1130 P1 */
  return `<div class="dc-row" data-item="${esc(it.id)}">${av(a, "", it.id)}<div class="dc-main"><div class="dc-t">${nrDot(it.id)}${window.Onboard ? Onboard.exT(it) : esc(it.title)}</div>
    <div class="dc-s">${what} · ${esc(aname(a))} · ${agoH(it.activity || it.updated)}${waitTag(it)}${openAsks(it).length ? ` · <b class="ask-n">${zh ? `${openAsks(it).length} 个问题要你选` : `${openAsks(it).length} to answer`}</b>` : ""}</div></div>
    <button class="dc-btn${plan ? "" : " g"}" data-rv-open="${esc(it.id)}">${plan ? (zh ? "看方案" : "Review") : (zh ? "去回答" : "Answer")}</button></div>`;
}
const DC_KIND = { plan: '<path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h4"/>', deliverable: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  question: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.4M12 16.8v.2"/>', task: '<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 12h6"/>' };
// t-now-always: 此刻 is its own block, shown under the review cards on the phone-like home whether or not anything waits on you;
// 今天交付 still only shows when nothing waits (todayBlock = 此刻 + 今天交付).
function todayBlock() { return nowBlock() + shipBlock(); }
function nowBlock() {
  const zh = UI.lang !== "en";
  const all = agents().filter(a => a.enabled !== false && a.status === "working"), ws = all.filter(a => !mgrOnline(a)), on = all.filter(mgrOnline);
  const now = ws.map(a => {
    const it = liveItem(a);
    return `<div class="dc-row${it ? "" : " plain"}"${it ? ` data-item="${esc(it.id)}"` : ""}>${av(a, "", it && it.id)}<div class="dc-main">
      <div class="dc-t">${esc(aname(a))}${it ? ` · ${esc(it.title)}` : ""}</div>
      <div class="dc-s">${esc(a.activity || (zh ? "工作中" : "Working"))}${a.since ? ` · <time class="wk-el" data-fmt="dc" data-since="${esc(a.since)}">${dcDur(a.since)}</time>` : ""}</div>
      <i class="dc-bar" aria-hidden="true"><u style="animation-delay:-${Date.now() % 2400}ms"></u></i></div></div>`;
  }).join("") + (ws.length ? "" : `<div class="dc-quiet">${zh ? "都在休息" : "Everyone is resting"}</div>`) + on.map(a => `<div class="dc-row plain dc-on">${av({ ...a, status: "online" })}<div class="dc-main"><div class="dc-t">${esc(aname(a))}</div><div class="dc-s">${MGR_ON()}</div></div></div>`).join("")
;   // t-now-always: nobody working = one faint line (above the manager's online row, as before), not an empty box
  return `<div class="dc-h">${zh ? "此刻" : "Right now"}<small>${ws.length ? (zh ? `${ws.length} 人在做` : `${ws.length} working`) : ""}</small></div>${now}`;
}
function shipBlock() {
  const zh = UI.lang !== "en", its = items(), today = dayKey(new Date());
  const done = its.filter(i => i.stage === "done" && i.closed && dayKey(new Date(i.closed)) === today).sort((x, y) => (y.closed || "").localeCompare(x.closed || ""));
  // t-home-nopic (option C): a card with an image keeps its cover; a card without one has no cover and is drawn compact (kind icon + label + time + small
  // avatar, then a 2-line title). Pairing walks the newest-first list: two CONSECUTIVE no-image cards share one column (upper = newer); a no-image card whose
  // neighbour has an image stays alone in its own column, top-aligned. So the reading order (column by column, top then bottom) is exactly the time order.
  const ship = [];
  done.forEach(it => {
    const img = (it.draft_attachments && it.draft_attachments.length ? it.draft_attachments : it.attachments || []).find(p => /^(uploads|work)\/.+\.(png|jpe?g|webp|gif)$/i.test(p));
    const a = agent(it.owner);
    if (img) return ship.push(`<div class="dc-sh" data-item="${esc(it.id)}"><div class="im" style="background-image:url('/api/thumb?p=${encodeURIComponent(img)}&w=320')"></div><b>${esc(it.title)}</b><span>${esc(aname(a))} · ${hm(it.closed)}</span></div>`);
    const k = DC_KIND[it.kind] ? it.kind : "task";
    const card = `<div class="dc-sh c" data-item="${esc(it.id)}"><div class="k" title="${esc(t("k_" + k))} · ${hm(it.closed)}"><svg viewBox="0 0 24 24" aria-hidden="true">${DC_KIND[k]}</svg><span class="kl">${esc(t("k_" + k))}</span><span class="kt">· ${hm(it.closed)}</span>${a ? `<i class="mav" style="background-image:url('${avatarUrl(a)}')" title="${esc(aname(a))}"></i>` : ""}</div><b>${esc(it.title)}</b></div>`;
    const last = ship[ship.length - 1];
    if (last && last.open) { last.push(card); last.open = false; } else { const col = [card]; col.open = true; ship.push(col); }
  });
  const shipHtml = ship.map(c => Array.isArray(c) ? `<div class="dc-col${c.length < 2 ? " one" : ""}">${c.join("")}</div>` : c).join("");
  return `<div class="dc-h">${zh ? "今天交付" : "Shipped today"}<small>${done.length}</small></div>${done.length ? `<div class="dc-ship">${shipHtml}</div>` : `<div class="dc-none">${zh ? "今天还没有交付。" : "Nothing shipped yet today."}</div>`}`;
}
const rvEase = "cubic-bezier(.32, .72, 0, 1)";   // = --m-ease-ios (WAAPI cannot read the CSS variable)
const rvReduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function rvCollapse(el, done) {   // card folds away: lift + fade, then the height closes so the cards below glide up
  if (!el || rvReduce()) { if (el) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).onfinish = done; else done(); return; }
  const h = el.offsetHeight, cs = getComputedStyle(el), mt = cs.marginTop, mb = cs.marginBottom;
  el.style.overflow = "hidden"; el.style.pointerEvents = "none";
  el.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-6px) scale(.96)", opacity: 0 }], { duration: 260, easing: rvEase, fill: "forwards" });
  el.animate([{ height: h + "px", marginTop: mt, marginBottom: mb }, { height: "0px", marginTop: "0px", marginBottom: "0px" }], { duration: 330, delay: 170, easing: rvEase, fill: "forwards" }).onfinish = done;
}
function rvExpand(el) {   // undo: the card opens back in place
  if (!el) return;
  if (rvReduce()) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 }); return; }
  const h = el.offsetHeight, cs = getComputedStyle(el);
  el.style.overflow = "hidden";
  const a = el.animate([{ height: "0px", marginTop: "0px", marginBottom: "0px", opacity: 0, transform: "scale(.96)" },
    { height: h + "px", marginTop: cs.marginTop, marginBottom: cs.marginBottom, opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(.2, .8, .2, 1)" });
  a.onfinish = () => { el.style.overflow = ""; };
}
function rvUndoBar() {
  let b = document.getElementById("rv-undo");
  if (!b) { b = document.createElement("div"); b.id = "rv-undo"; b.setAttribute("role", "status"); b.hidden = true; document.body.appendChild(b); }
  return b;
}
function rvHideBar() { const b = document.getElementById("rv-undo"); if (b && !b.hidden) { b.classList.remove("on"); clearTimeout(b._h); b._h = setTimeout(() => { b.hidden = true; }, 260); } }
function rvCommit(keepalive) {   // send the held approve; the same server action and payload as the detail page's 批准
  const id = RV.pending; if (!id) return;
  clearTimeout(RV.timer); RV.pending = null; rvHideBar();
  const it = ST.items.find(i => i.id === id), zh = UI.lang !== "en";
  if (!rvCanApprove(it)) { toast(zh ? `这张卡的状态已经变了，没有${okLabel(it, false)}` : "This card changed, nothing was sent", true); renderPage(); return; }
  if (keepalive) {   // page is going away: fire and forget so the approve still lands
    try { fetch("/api/action", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "approve", item: id, skip_asks: RV.skip === id || undefined }) }); } catch (e) { }
    return;
  }
  api("approve", { item: id, skip_asks: RV.skip === id || undefined }).then(() => {
    toast(okDone(it));
  }).catch(() => renderPage());   // failed: the card comes back (api() already showed the error)
}
function rvApprove(id, btn, asked) {
  const it = ST.items.find(i => i.id === id); if (!rvCanApprove(it)) return;
  if (!asked && openAsks(it).length) return askGuard(id, "approve", skip => { RV.skip = skip ? id : null; rvApprove(id, btn && btn.isConnected ? btn : null, true); });   // t-open-questions: asked before the 4.5 s hold starts
  rdaCommit();
  if (RV.pending) rvCommit();   // a second approve while one is held: send the first now
  RV.pending = id;
  const zh = UI.lang !== "en";
  if (window.FX && btn) { const r = btn.getBoundingClientRect(); FX.burst(r.left + r.width / 2, r.top + r.height / 2, { n: 18 }); }
  const card = btn && btn.closest(".rv-card");
  const pb = $("#pagebody"); if (pb) pb._hk = "";   // t-home-flicker: the card is collapsed in place, so the next render must rewrite
  rvCollapse(card, () => { if (RV.pending === id || !RV.pending) renderPage(); });
  const b = rvUndoBar();
  b.innerHTML = `<span class="rv-u-tx"><b>${okDone(it).split(" · ")[0]}</b>${esc(it.title)}</span><button type="button" data-rv-undo>${zh ? "撤销" : "Undo"}</button><i class="rv-u-bar" style="--hold:${RV_HOLD}ms"></i>`;
  clearTimeout(b._h); b.hidden = false; void b.offsetWidth; b.classList.add("on");
  clearTimeout(RV.timer); RV.timer = setTimeout(() => rvCommit(), RV_HOLD);
}
function rvUndo() {
  const id = RV.pending; if (!id) return;
  clearTimeout(RV.timer); RV.pending = null; rvHideBar();
  if (UI.page === "review") { renderPage(); rvExpand(document.querySelector(`#pagebody .rv-card[data-item="${CSS.escape(id)}"]`)); }
}

function wireReview() {
  addEventListener("pagehide", () => grpCommit(true));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") grpCommit(true); });
  document.addEventListener("click", e => {   // capture: a group button must not also open a card or a widget row
    const all = e.target.closest("[data-ri13-all]"), op = !all && e.target.closest("[data-ri13-open]"), un = !all && !op && e.target.closest("[data-ri13-undo]");
    if (!all && !op && !un) return;
    e.stopPropagation(); e.preventDefault();
    if (all) return grpStart(all.dataset.ri13All, all.dataset.ri13Opt);
    if (un) return grpUndo();
    const id = op.dataset.ri13Open; GRP.open.has(id) ? GRP.open.delete(id) : GRP.open.add(id); renderPage();
  }, true);
  document.addEventListener("click", e => {   // capture: a chip inside a card must not also open the card
    const ui = e.target.closest("#ar-in");   // t-undo-toast-pos: the in-place undo row lives inside cards; never let it open the card
    if (ui) { e.stopPropagation(); e.preventDefault(); if (e.target.closest("[data-ar-undo]")) arUndo(); return; }
    const o = e.target.closest("[data-ask-opt]"), x = !o && e.target.closest("[data-ask-other]");
    if (!o && !x) return;
    e.stopPropagation(); e.preventDefault();
    const el = o || x, id = el.dataset.askItem, it = ST.items.find(i => i.id === id); if (!it) return;
    const a = (it.asks || []).find(q => q.id === (o ? o.dataset.ask : x.dataset.askOther)); if (!a) return;
    const zh = UI.lang !== "en";
    if (o) {
      if (o.disabled) return;
      if (!o.closest("#modal .ask-guard")) { const p = arPick(id, a.id); if (p === o.dataset.askOpt || (p === undefined && a.answer && a.answer.opt === o.dataset.askOpt)) return; return pickStart(id, a.id, o.dataset.askOpt, o); }   // r-improve-1125 P1 (a hand pick during 全按推荐 joins that hold and wins over the recommendation)
      if (a.answer && a.answer.opt === o.dataset.askOpt) return;
      o.parentElement.querySelectorAll(".ask-o.on").forEach(b => b.classList.remove("on")); o.classList.add("on");   // instant; the poll then redraws from the stored answer
      api("answer", { item: id, ask: a.id, opt: o.dataset.askOpt })
        .then(() => { toast(zh ? `已回答 · 转给${aname(agent(a.by || it.owner))}` : `Answered · sent to ${aname(agent(a.by || it.owner))}`); if (AG.draw && !$("#modal").hidden && $("#modal .ask-guard")) AG.draw(); })
        .catch(() => o.classList.remove("on"));
      return;
    }
    if (!$("#modal").hidden) closeModal();   // 其他…: write it in the detail composer, addressed to whoever asked
    const fill = () => { const ta = $("#drawer .composer textarea"); if (!ta) return; ta.value = `@${aname(agent(a.by || it.owner))} ${zh ? `关于「${a.q}」：` : `re “${a.q}”: `}`; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); ta.dispatchEvent(new Event("input", { bubbles: true })); };
    if (UI.item !== id) { openItem(id); setTimeout(fill, 450); } else fill();
  }, true);
  document.addEventListener("click", e => {
    const ok = e.target.closest("[data-rv-ok]"); if (ok) { e.stopPropagation(); rvApprove(ok.dataset.rvOk, ok); return; }
    const op = e.target.closest("[data-rv-open]"); if (op) { e.stopPropagation(); openItem(op.dataset.rvOpen); return; }
    if (e.target.closest("[data-rv-undo]")) { e.stopPropagation(); rvUndo(); }
  });
  // leaving the app with an approve on hold still sends it (the user did tap 批准 and did not undo)
  addEventListener("pagehide", () => rvCommit(true));
  addEventListener("pagehide", () => arCommit(true));   // t-ask-rec: a held 全按推荐 still lands when the app goes away
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") arCommit(true); });
  document.addEventListener("click", e => {   // t-ask-rec
    const b = e.target.closest("[data-ask-allrec]"); if (b) { e.stopPropagation(); arStart(b.dataset.askAllrec); return; }
    if (e.target.closest("[data-ar-undo]")) { e.stopPropagation(); arUndo(); }
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") rvCommit(true); });
}

export { cardImg, catTag, reviewRow, RV, RV_HOLD, rvCanApprove, reviewCard, awaitsUser, waitSince, waitTag, snzWas, waitTag0, liveAsks, openAsks, isHire, isXfer, okLabel, okDone, askLeft, REC_TXT, recOf, optChips, MSEL, msendBtn, CHIP_RE, chipParens, optDone, AR, arPick, askWait, askWaitL, onYouKind, arButton, arCommit, arHide, arStart, arUndo, arBar, pickPaint, pickStart, GRP, GRP_MIN, grpAsk, grpId, askGroups, grpHTML, grpFind, grpStart, grpCommit, grpUndo, okShort, okDockIn, okAria, okBtnIn, askChips, askCard, askBlock, askRow, askJump, ASK_CV, askFold, askFoldWire, AG, askGuard, decisions, decHead, decRow, DC_KIND, todayBlock, nowBlock, shipBlock, rvEase, rvReduce, rvCollapse, rvExpand, rvUndoBar, rvHideBar, rvCommit, rvApprove, rvUndo, wireReview };
