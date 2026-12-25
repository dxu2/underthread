"""t-notes: the 笔记 page (web/js/views/pages/notes.js). Notes are files in local/notes/ (core/notes.py), never state.json, so saving
does not bump the state revision or wake every open page's long poll.

GET  /api/notes?q=...          {notes: [{id, title, first, mtime, t, size}]}   newest change first; q filters on title + body
                               and adds {hit, n}: the matching line, how many matches
GET  /api/note?id=<id>         {id, title, body, text, mtime, t, path}
POST /api/notes {op: "save", id?, title, body, base?}   create (no id) or overwrite; base = the mtime the page last saw
                {op: "delete", id}                       move to local/notes/.trash/
Comments on a note go through the md-comment layer (api/routes/mdcomments.py) with path local/notes/<id>.md."""
from api.router import route
from core import notes as N


@route("GET", "/api/notes")
def _list(h, u, q):
    return h._send(200, {"notes": N.list_notes(q.get("q", [""])[0][:200])})


@route("GET", "/api/note")
def _get(h, u, q):
    try:
        return h._send(200, N.get(q.get("id", [""])[0]))
    except ValueError as e:
        return h._send(404, {"error": str(e)})


@route("POST", "/api/notes")
def _post(h, u, body):
    op = body.get("op")
    if op == "save":
        title, text = body.get("title"), body.get("body")
        if not isinstance(title, str) or not isinstance(text, str):
            raise ValueError("title and body must be text")
        return h._send(200, N.save(body.get("id") or None, title, text, body.get("base")))
    if op == "delete":
        return h._send(200, {"ok": True, "trash": N.delete(body.get("id"))})
    raise ValueError("unknown op")
