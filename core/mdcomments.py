"""t-md-comment: comments pinned to a passage of a markdown file shown in the dashboard viewer.

The .md file itself is never written. Comments live in md_comments/ (project root, git-ignored, your own data like feeds.json),
one JSON file per *family*: the files in one folder whose names differ only by a version suffix (script.md, script-v4.2.md,
script_v5.md) share their comments, so a comment written on v4.2 still shows on v4.3. Anchoring is done by the viewer on the
rendered text (quote + a little context before / after); here we only keep the records and, for `stateutil md-comments`, find
the line in the raw file where a quote now sits.

Record: {id, file, quote, prefix, suffix, block, who, t, text, replies: [{id, who, t, text}], resolved, resolved_by, resolved_at}
"""
import fcntl
import hashlib
import json
import os
import re
import uuid

from core.paths import ROOT
from core.store import now

DIR = os.path.join(ROOT, "md_comments")
LOCK = os.path.join(DIR, ".lock")
ROOTS = ("work/", "uploads/", "local/notes/")   # files the board serves as attachments, and the 笔记 page's notes (t-notes)
VER = re.compile(r"(?i)[-_ .]v\d+(?:\.\d+)*[a-z]?$")
MAX_TEXT, MAX_QUOTE, MAX_CTX = 4000, 600, 80


def rel_path(p):
    """'/work/x/a.md', 'work/x/a.md' or an absolute path inside the project -> 'work/x/a.md'. Raises ValueError otherwise."""
    from urllib.parse import unquote
    p = unquote(str(p or "").strip()).split("?")[0].split("#")[0]
    if os.path.isabs(p) and os.path.realpath(p).startswith(os.path.realpath(ROOT) + os.sep):
        p = os.path.relpath(os.path.realpath(p), os.path.realpath(ROOT))
    n = re.sub(r"/{2,}", "/", p.lstrip("/"))
    if "\x00" in n or any(x in ("..", ".", "") for x in n.split("/")) or not n.startswith(ROOTS) or not n.lower().endswith(".md"):
        raise ValueError("not a dashboard md file")
    return n


def abs_path(rel):
    """Where a rel_path() file is on disk: local/... follows the local layer (UNDERTHREAD_LOCAL may move it, docs/local.md)."""
    if rel.startswith("local/"):
        from core.paths import local_path
        return local_path(*rel.split("/")[1:])
    return os.path.join(ROOT, rel)


def family(rel):
    d, f = os.path.split(rel)
    stem = f[:-3]
    return f"{d}/{VER.sub('', stem) or stem}"


def version_of(rel):
    m = VER.search(os.path.basename(rel)[:-3])
    return m.group(0).lstrip("-_ .") if m else ""


def _store(fam):
    slug = re.sub(r"[^\w.㐀-鿿-]+", "__", fam).strip("_")[:90]
    return os.path.join(DIR, f"{slug}-{hashlib.sha1(fam.encode()).hexdigest()[:8]}.json")


def _read(fam):
    try:
        with open(_store(fam), encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) and isinstance(d.get("comments"), list) else {"family": fam, "comments": []}
    except (OSError, ValueError):
        return {"family": fam, "comments": []}


def load(path):
    rel = rel_path(path)
    d = _read(family(rel))
    return {"file": rel, "family": family(rel), "comments": d["comments"]}


class _Locked:
    def __init__(self, rel):
        self.rel, self.fam = rel, family(rel)

    def __enter__(self):
        os.makedirs(DIR, exist_ok=True)
        self.lf = open(LOCK, "a+")
        fcntl.flock(self.lf, fcntl.LOCK_EX)
        self.d = _read(self.fam)
        self.d["family"] = self.fam
        return self.d

    def __exit__(self, et, ev, tb):
        try:
            if et is None:
                p = _store(self.fam)
                tmp = f"{p}.{os.getpid()}.tmp"
                with open(tmp, "w", encoding="utf-8") as f:
                    json.dump(self.d, f, ensure_ascii=False, indent=1)
                os.replace(tmp, p)
        finally:
            fcntl.flock(self.lf, fcntl.LOCK_UN)
            self.lf.close()
        return False


def _clip(s, n):
    return str(s or "").replace("\r", "")[:n]


def _find(d, cid):
    for c in d["comments"]:
        if c.get("id") == cid:
            return c
    raise ValueError(f"no comment {cid}")


def add(path, who, text, quote, prefix="", suffix="", block=False):
    rel = rel_path(path)
    text, quote = _clip(text, MAX_TEXT).strip(), _clip(quote, MAX_QUOTE).strip()
    if not text or not quote:
        raise ValueError("comment needs text and a quoted passage")
    c = {"id": "c" + uuid.uuid4().hex[:7], "file": rel, "quote": quote, "prefix": _clip(prefix, MAX_CTX), "suffix": _clip(suffix, MAX_CTX),
         "block": bool(block), "who": who, "t": now(), "text": text, "replies": [], "resolved": False}
    with _Locked(rel) as d:
        d["comments"].append(c)
    return c


def reply(path, cid, who, text):
    rel = rel_path(path)
    text = _clip(text, MAX_TEXT).strip()
    if not text:
        raise ValueError("empty reply")
    r = {"id": "r" + uuid.uuid4().hex[:7], "who": who, "t": now(), "text": text, "file": rel}
    with _Locked(rel) as d:
        c = _find(d, cid)
        c.setdefault("replies", []).append(r)
    return c, r


def resolve(path, cid, who, on=True):
    rel = rel_path(path)
    with _Locked(rel) as d:
        c = _find(d, cid)
        c["resolved"] = bool(on)
        if on:
            c["resolved_by"], c["resolved_at"] = who, now()
        else:
            c.pop("resolved_by", None)
            c.pop("resolved_at", None)
    return c


# ---- where a quote sits in the raw markdown (for agents; the viewer anchors on the rendered text itself) ----
_MD = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")   # links / images -> their text
_MARK = re.compile(r"[\s*_`#>|~\\]+|^\s*(?:[-+]|\d+[.)])\s+")


def _norm(s):
    return _MARK.sub("", _MD.sub(r"\1", s))


def locate(src, quote):
    """1-based line where the quote starts in the raw markdown, or None. Whitespace and markdown marks are ignored, so a quote
    selected across bold text, a table cell border or a soft line break still matches."""
    q = _norm(quote)
    if not q:
        return None
    flat, owner = [], []
    for i, line in enumerate(src.replace("\r", "").split("\n"), 1):
        n = _norm(line)
        flat.append(n)
        owner.extend([i] * len(n))
    k = "".join(flat).find(q)
    return owner[k] if k >= 0 else None
