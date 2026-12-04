"""t-notes: the 笔记 page. One markdown file per note in local/notes/<id>.md (your own layer: git ignores it, updates and the open-source
sync never touch it, and it is not in state.json). The first line `# Title` is the title; the rest is the body.

The page saves as you type (POST /api/notes, api/routes/notes.py). Deleting moves the file to local/notes/.trash/ (never a hard delete).
A save whose `base` (the mtime the page last saw) no longer matches the file, i.e. another device wrote it in between, first copies the
version on disk to .trash/<id>.conflict-<time>.md, so neither side's text is ever lost.
Agents read notes with `stateutil notes [--search q]` and `stateutil note <id>` (read only).
"""
import fcntl
import os
import re
import secrets
import time
from datetime import datetime

from core.paths import local_path

MAX = 1_000_000                     # bytes per note
ID = re.compile(r"^n\d{8}-\d{6}-[0-9a-f]{3,8}$|^[a-z0-9][a-z0-9_-]{0,63}$")
REL = "local/notes/"                # the path the md-comment layer keys a note's comments by (core/mdcomments.py)


def ndir():
    return local_path("notes")


def tdir():
    return os.path.join(ndir(), ".trash")


def check_id(nid):
    nid = str(nid or "").strip()
    if not ID.match(nid) or nid.startswith("."):
        raise ValueError("bad note id")
    return nid


def path_of(nid):
    return os.path.join(ndir(), check_id(nid) + ".md")


def new_id():
    return "n" + time.strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(2)[:3]


def split(text):
    """'# Title\\n\\nbody' -> ('Title', 'body'). A file without a `# ` first line has no title (the body is all of it)."""
    text = str(text or "").replace("\r\n", "\n")
    first, _, rest = text.partition("\n")
    if first.startswith("# ") or first.strip() == "#":   # exactly one blank line after the title is join()'s separator; more belong to the body
        return first[2:].strip(), rest[1:] if rest.startswith("\n") else rest
    return "", text


def join(title, body):
    title = re.sub(r"\s+", " ", str(title or "")).strip()
    body = str(body or "").replace("\r\n", "\n")
    return f"# {title}\n\n{body}" if body else f"# {title}\n"


_MARK = re.compile(r"^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s*)|[*_`~]+")


def first_line(body):
    for line in str(body or "").split("\n"):
        s = _MARK.sub("", line).strip()
        if s:
            return s[:140]
    return ""


def _mt(p):
    return os.stat(p).st_mtime_ns


def _iso(ns):
    return datetime.fromtimestamp(ns / 1e9).astimezone().isoformat(timespec="seconds")


def _row(nid, text, mt):
    title, body = split(text)
    return {"id": nid, "title": title, "first": first_line(body), "mtime": str(mt), "t": _iso(mt), "size": len(text.encode())}


def _read(p):
    with open(p, encoding="utf-8", errors="replace") as f:
        return f.read()


def list_notes(q=""):
    """Every note, newest change first. q filters on title and body (case-insensitive, all words must appear)."""
    d = ndir()
    try:
        names = os.listdir(d)
    except OSError:
        return []
    words = [w for w in str(q or "").lower().split() if w]
    out = []
    for n in names:
        if not n.endswith(".md") or n.startswith("."):
            continue
        nid = n[:-3]
        if not ID.match(nid):
            continue
        p = os.path.join(d, n)
        try:
            text, mt = _read(p), _mt(p)
        except OSError:
            continue
        if words:
            low = text.lower()
            if not all(w in low for w in words):
                continue
        out.append(_row(nid, text, mt))
    out.sort(key=lambda r: int(r["mtime"]), reverse=True)
    return out


def get(nid):
    p = path_of(nid)
    try:
        text, mt = _read(p), _mt(p)
    except FileNotFoundError:
        raise ValueError("no such note")
    title, body = split(text)
    r = _row(check_id(nid), text, mt)
    r.update(title=title, body=body, text=text, path=REL + r["id"] + ".md")
    return r


class _Lock:
    def __enter__(self):
        os.makedirs(ndir(), exist_ok=True)
        self.f = open(os.path.join(ndir(), ".lock"), "a+")
        fcntl.flock(self.f, fcntl.LOCK_EX)

    def __exit__(self, *a):
        fcntl.flock(self.f, fcntl.LOCK_UN)
        self.f.close()
        return False


def _stamp():
    return time.strftime("%Y%m%d-%H%M%S")


def _write(p, text):
    tmp = f"{p}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, p)


def save(nid, title, body, base=None):
    """Create (nid empty) or overwrite a note. Returns its row plus `conflict` (the path the other version was kept at, or "")."""
    text = join(title, body)
    if len(text.encode()) > MAX:
        raise ValueError("note too long (1 MB max)")
    with _Lock():
        if not nid:
            nid = new_id()
            while os.path.exists(path_of(nid)):
                nid = new_id()
        p, kept = path_of(nid), ""
        if os.path.exists(p):
            if base is not None and str(base) != str(_mt(p)):
                cur = _read(p)
                if cur != text:
                    os.makedirs(tdir(), exist_ok=True)
                    kept = os.path.join(tdir(), f"{nid}.conflict-{_stamp()}.md")
                    _write(kept, cur)
        elif base:
            raise ValueError("this note was deleted")   # a stale tab must not bring a trashed note back
        _write(p, text)
        r = _row(nid, text, _mt(p))
    r["conflict"] = os.path.relpath(kept, ndir()) if kept else ""
    return r


def delete(nid):
    """Move the note to local/notes/.trash/<id>-<time>.md. Returns that path relative to local/notes/."""
    with _Lock():
        p = path_of(nid)
        if not os.path.exists(p):
            raise ValueError("no such note")
        os.makedirs(tdir(), exist_ok=True)
        dst = os.path.join(tdir(), f"{check_id(nid)}-{_stamp()}.md")
        os.replace(p, dst)
    return os.path.relpath(dst, ndir())
