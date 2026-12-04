"""t-md-comment: comments pinned to a passage of an .md attachment (core/mdcomments.py keeps them; the .md is never written).

GET  /api/md-comments?p=work/<item>/x.md   {file, family, comments}
POST /api/action {kind: "md_comment", op, path, ...}
    add     {quote, prefix, suffix, block, text}   new comment
    reply   {cid, text}                            your reply under a comment
    resolve {cid} / reopen {cid}                   mark resolved / open again (no inbox entry)
Your new comment or reply is also a comment on the card the file belongs to (work/<item>/...): it lands in that card's thread
addressed to its owner and in the inbox as kind "comment" (with md = {path, cid, quote}), so the right role picks it up like any
card comment. A file under no card (uploads/, an unknown folder, a note on the 笔记 page) goes to the steward as inbox kind "md_comment"."""
import os
import re

from api.ctx import S
from api.router import route, action, ME
from core import mdcomments as MC


@route("GET", "/api/md-comments")
def _list(h, u, q):
    try:
        return h._send(200, MC.load(q.get("p", [""])[0]))
    except ValueError as e:
        return h._send(400, {"error": str(e)})


def _short(s, n=60):
    s = re.sub(r"\s+", " ", s or "").strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def _name(rel):
    """t-notes: a note is named by its title (「笔记「…」」), not by its file id."""
    if rel.startswith("local/notes/"):
        try:
            from core import notes as N
            t = N.get(os.path.basename(rel)[:-3]).get("title")
            return f"笔记「{_short(t, 30)}」" if t else "笔记"
        except ValueError:
            return "笔记"
    return os.path.basename(rel)


def card_of(st, rel):
    m = re.match(r"work/([^/]+)/", rel)
    return S.find_item(st, m.group(1)) if m else None


@action("md_comment")
def _md_comment(a):
    body, st = a.body, a.st
    op, path = body.get("op"), body.get("path")
    if op == "add":
        c = MC.add(path, ME, body.get("text"), body.get("quote"), body.get("prefix"), body.get("suffix"), body.get("block"))
        text, cid = c["text"], c["id"]
        head = f"💬 在 {_name(c['file'])} 评论「{_short(c['quote'])}」"
    elif op == "reply":
        c, r = MC.reply(path, body.get("cid"), ME, body.get("text"))
        text, cid = r["text"], c["id"]
        head = f"💬 回复 {_name(r['file'])} 上的评论「{_short(c['quote'])}」"
    elif op in ("resolve", "reopen"):
        MC.resolve(path, body.get("cid"), ME, op == "resolve")
        return
    else:
        raise ValueError(f"unknown md_comment op {op}")
    rel = MC.rel_path(path)
    md = {"path": rel, "cid": cid, "quote": _short(c["quote"], 200)}
    it = card_of(st, rel)
    if it:
        a.it = it
        to = it.get("owner")
        S.add_thread(it, ME, f"{head}：\n\n{text}", "msg", attachments=[rel], to=to)
        if it["stage"] in ("review", "done"):
            it["stage"] = "doing"
        a.inbox = {"kind": "comment", "item": it["id"], "to": to, "text": f"{head}：{text}", "attachments": [rel], "md": md}
    else:
        a.inbox = {"kind": "md_comment", "text": f"{head}：{text}", "attachments": [rel], "md": md}
