"""Schedules and routines (t-schedule-backend): firing due entries, the one-time import of config.json routines, the routines
view on the board, and the 定时 page / 常驻 card actions (schedule_*, routine_*). The 30 s timer is in api/loops.py."""
import datetime as dt

from api.ctx import S, CONFIG
from core import registry as REG
from api.router import action, ME


def schedules_fire(nowt=None):
    """t-schedule-backend (was t-routine-trigger routines_fire): every entry in state.schedules whose `next` has passed fires once,
    however many runs were missed while the server was down (the inbox entry says late_min). Imported config routines keep their
    routine_due inbox entry, meta.routines_fired and the dated routines_log. `next` moves on in the same lock as the inbox append,
    so a restart never fires twice. nowt: aware datetime (tests). Returns the fired schedule ids."""
    nowt = nowt or dt.datetime.now().astimezone()
    st0 = S.read()
    if not S.schedules_needs_tick(st0, nowt):
        if REG.jobs_pending(st0):
            REG.run_pending(S)
        return []   # nothing due: skip the write so meta.rev doesn't bump every tick
    fired = []
    with S.mutate() as st:
        for sc, e in S.schedules_due(st, nowt):
            if sc.get("routine"):
                log_routine_run(st["meta"], sc["routine"], e["date"])   # t-ri1104-p3: dated run history for the 常驻活动 7-day row
            fired.append(sc["id"])
            print(f"schedules: fired {sc['id']} ({e['kind']}, late {e.get('late_min', 0)} min)")
    REG.run_pending(S)   # t-oss-struct S8: extension jobs that just fired (or were fired from the CLI) run after the lock
    return fired


routines_fire = schedules_fire   # old name


def jobs_import():
    """t-oss-struct S8: every registered extension job gets its schedule entry once (core/registry.py jobs_import)."""
    if not REG.JOBS or all(j in (S.read()["meta"].get("jobs_imported") or []) for j in REG.JOBS):
        return []
    with S.mutate() as st:
        added = REG.jobs_import(st)
    if added:
        print("schedules: added extension jobs", added)
    return added


def schedules_import():
    """t-schedule-backend: config.json routines -> state.schedules, once per routine id (see stateutil.schedules_import_routines)."""
    st0 = S.read()
    have = set((st0["meta"].get("schedules_imported") or []))
    if all(not isinstance(r, dict) or not r.get("id") or r["id"] in have for r in CONFIG.get("routines") or []):
        return []
    with S.mutate() as st:
        added = S.schedules_import_routines(st, CONFIG.get("routines") or [])
    print("schedules: imported config routines", added, "(config.json routines are only read for this one-time import now)")
    return added


ROUTINES_LOG_KEEP = 30   # t-ri1104-p3: dates kept per routine in meta.routines_log


def log_routine_run(meta, rid, day):
    """t-ri1104-p3: meta.routines_log[id] = sorted dates the routine fired (last ROUTINES_LOG_KEEP)."""
    lg = meta.setdefault("routines_log", {}).setdefault(rid, [])
    if day not in lg:
        lg.append(day)
        lg.sort()
        del lg[:-ROUTINES_LOG_KEEP]


def routine_item(r):
    """The card a routine belongs to: config "item", else "r-" + id (daily-check -> r-daily-check)."""
    return r.get("item") or "r-" + r["id"]


def routines_view(meta, nowt=None, items=None, scheds=None):
    """t-routine-close: schedule + paused + next run for the dashboard (read-only; computed, never stored).
    t-schedule-backend: built from the imported routine entries in state.schedules (same fields as before, so app.js is unchanged).
    t-ri1104-p3: + runs = the last 14 logged dates, each with the run card made that day."""
    log = meta.get("routines_log") or {}
    out = []
    for sc in scheds or []:
        if not sc.get("routine") or sc.get("deleted"):
            continue
        rid = sc["routine"]
        p = sc.get("paused")
        out.append({"id": rid, "item": (sc.get("task") or {}).get("item") or "r-" + rid, "time": sc["rule"].get("at"), "label": sc.get("title", ""),
                    "paused": (p or {}).get("at") if isinstance(p, dict) else p, "disabled": not sc.get("enabled") and not p,
                    "last": (meta.get("routines_fired") or {}).get(rid) or None, "next": sc.get("next") if sc.get("enabled") else None,
                    "schedule": sc["id"], "runs": _routine_runs((sc.get("task") or {}).get("item") or "r-" + rid, log.get(rid) or [], items or [])})
    return out


def _routine_runs(parent, dates, items):
    kids = [i for i in items if isinstance(i, dict) and i.get("id") != parent and parent in (i.get("tags") or [])]
    out = []
    for d in dates[-14:]:
        k = next((i for i in kids if str(i.get("created", ""))[:10] == d), None)
        out.append({"date": d, "item": k["id"] if k else None, "stage": k.get("stage") if k else None})
    return out


def _pause_with(st, it, on):
    """r-improve-1213 P5: a standing card's own 定时 entries stop and start with it. Each one stopped here is marked paused.with = the card, and only
    those come back: one that was off before, or that was switched on the 定时 page since, is left as it is. -> (titles done, titles that could not come back)."""
    done, late = [], []
    for sc in st.get("schedules") or []:
        if sc.get("deleted") or sc.get("routine") or (sc.get("task") or {}).get("item") != it["id"]:
            continue
        name = sc.get("title") or sc["id"]
        if on and sc.get("enabled"):
            S.schedule_pause(st, sc, True, by=ME)
            sc["paused"]["with"] = it["id"]
            done.append(name)
        elif not on and not sc.get("enabled") and isinstance(sc.get("paused"), dict) and sc["paused"].get("with") == it["id"]:
            try:
                S.schedule_pause(st, sc, False, by=ME)
                done.append(name)
            except ValueError:   # a one-time entry whose time went by while paused
                sc["paused"].pop("with")
                late.append(name)
    return done, late


@action("routine_pause", "routine_resume")
def _routine_pause(a):   # t-routine-close
    k, body, st, it = a.kind, a.body, a.st, a.it
    r = next((x for x in CONFIG.get("routines") or [] if isinstance(x, dict) and x.get("id") == body.get("routine")), None)
    if not r and it is not None and not body.get("routine"):
        # t-routine-detect: a standing card with no server timer (按需常驻, e.g. t-oss-sync): paused by item. Same test as app.js routineOf:
        # ongoing, in doing, not a child card (no tag naming another card). The manager skips a card with it["paused"].
        child = any(t != it["id"] and S.find_item(st, t, restore=False) for t in it.get("tags") or [])
        if it.get("category") != "ongoing" or it.get("stage") != "doing" or child:
            raise ValueError(f"not a standing card {it['id']}")
        if k == "routine_pause":
            it["paused"] = {"at": S.now(), "by": ME}
            names, _ = _pause_with(st, it, True)
            msg = "暂停常驻 · 管家不再做这张卡" + (f"；一起停了 {len(names)} 个定时：" + "、".join(names) if names else "")
        else:
            it.pop("paused", None)
            names, late = _pause_with(st, it, False)
            msg = "恢复常驻 · 管家照常做这张卡" + (f"；{len(names)} 个定时也恢复了：" + "、".join(names) if names else "") + ("；没恢复（时间已过）：" + "、".join(late) if late else "")
        S.add_thread(it, ME, msg, "event")
        a.inbox = {"kind": k, "routine": None, "item": it["id"]}
    else:
        rid = body.get("routine")
        sc = next((x for x in st.get("schedules") or [] if x.get("routine") == rid and not x.get("deleted")), None)
        if not sc:
            raise ValueError(f"no routine {rid}")
        it = a.it = it or S.find_item(st, (sc.get("task") or {}).get("item") or "r-" + rid)
        S.schedule_pause(st, sc, k == "routine_pause", by=ME)   # t-schedule-backend: resuming never starts a missed same-day run
        st["meta"].setdefault("routines_paused", {}).pop(rid, None)
        msg = "停止常驻任务 · 定时器已停，不会再开新的子卡" if k == "routine_pause" else f"恢复常驻任务 · 每天 {sc['rule'].get('at')}"
        if it is not None:
            S.add_thread(it, ME, msg, "event")
        a.inbox = {"kind": k, "routine": rid, "item": it["id"] if it else None}


@action("schedule_pause", "schedule_resume", "schedule_rm", "schedule_fire")
def _schedule(a):   # t-schedule-backend: the 定时 page
    k, body, st = a.kind, a.body, a.st
    sc = S.schedule_find(st, body.get("schedule") or "")
    if not sc:
        raise ValueError(f"no schedule {body.get('schedule')}")
    if k == "schedule_rm":
        sc.update(deleted=S.now(), enabled=False)
    elif k == "schedule_fire":
        t0 = dt.datetime.now().astimezone()
        sc.setdefault("runs", []).append({"for": t0.isoformat(timespec="seconds"), "at": t0.isoformat(timespec="seconds"), "late": 0, "manual": True})
        sc["last"] = t0.isoformat(timespec="seconds")
        S.schedule_emit(st, sc, sc["last"], 0, manual=True)
    else:
        S.schedule_pause(st, sc, k == "schedule_pause", by=ME)
    if sc.get("routine") and k in ("schedule_pause", "schedule_resume"):
        st["meta"].setdefault("routines_paused", {}).pop(sc["routine"], None)
    a.inbox = {"kind": k, "schedule": sc["id"], "title": sc.get("title"), "item": (sc.get("task") or {}).get("item")}
    if k == "schedule_fire" and sc.get("kind") == "job":   # t-oss-struct S8: 立即运行 on an extension job runs it right after the lock
        a.inbox = None
        a.later = ("job", lambda: REG.run_pending(S))
