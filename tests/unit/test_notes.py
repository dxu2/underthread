"""t-notes: core/notes.py (one file per note in local/notes/, title line, search, conflict copy, delete = move to .trash/),
the md-comment path rule for notes and the read-only stateutil commands. Runs on a throwaway copy (see _core.py)."""
import argparse
import importlib
import io
import json
import os
import unittest
from contextlib import redirect_stdout

from tests.unit._core import Core


class Notes(unittest.TestCase):
    def setUp(self):
        self._env = os.environ.get("UNDERTHREAD_LOCAL")
        os.environ.pop("UNDERTHREAD_LOCAL", None)
        self.c = Core().__enter__()
        self.N = importlib.import_module("core.notes")
        self.ndir = os.path.join(self.c.dir, "local", "notes")
        self.assertEqual(os.path.realpath(self.N.ndir()), os.path.realpath(self.ndir))

    def tearDown(self):
        self.c.__exit__(None, None, None)
        if self._env is not None:
            os.environ["UNDERTHREAD_LOCAL"] = self._env

    def test_save_list_get(self):
        N = self.N
        a = N.save(None, "  拍摄  清单 ", "## 器材\n\n- **电池**充好\n")
        with open(os.path.join(self.ndir, a["id"] + ".md"), encoding="utf-8") as f:
            self.assertEqual(f.read(), "# 拍摄 清单\n\n## 器材\n\n- **电池**充好\n")
        self.assertEqual((a["title"], a["first"], a["conflict"]), ("拍摄 清单", "器材", ""))
        b = N.save(None, "选题", "可以拍的：早睡")
        os.utime(os.path.join(self.ndir, a["id"] + ".md"), ns=(1, 1))
        self.assertEqual([r["id"] for r in N.list_notes()], [b["id"], a["id"]])   # newest change first
        self.assertEqual([r["id"] for r in N.list_notes("早睡 选题")], [b["id"]])   # every word, title + body
        self.assertEqual(N.list_notes("没有这个"), [])
        g = N.get(b["id"])
        self.assertEqual((g["title"], g["body"], g["path"]), ("选题", "可以拍的：早睡", f"local/notes/{b['id']}.md"))
        self.assertEqual(N.split("no title line\nmore"), ("", "no title line\nmore"))
        for body in ("", "x", "\n\nx\n", "- [ ] a\n- [x] b\n\n", "\n"):   # the editor's text comes back exactly
            self.assertEqual(N.split(N.join("T", body)), ("T", body), repr(body))
        for bad in ("../state", ".trash", "a/b", "", "x" * 80):
            with self.assertRaises(ValueError, msg=bad):
                N.path_of(bad)

    def test_search_says_where(self):
        N = self.N
        a = N.save(None, "阳台", "先买土。\n\n- 花盆两个，底下要有洞，再买一把小铲子和一袋营养土\n- 浇水：隔天一次\n\n营养土\n")
        r = N.list_notes("营养土")[0]
        self.assertEqual((r["hit"], r["n"], r["first"]), ("…小铲子和一袋营养土", 2, "先买土。"))
        self.assertEqual(N.list_notes("浇水 隔天")[0]["hit"], "浇水：隔天一次")   # the line with the most of the words, its marker not shown
        t = N.list_notes("阳台")[0]
        self.assertEqual((t["hit"], t["n"]), ("", 1))   # only in the title: the row shows its first line as before
        N.save(a["id"], "阳台", "Seeds and SOIL, then more soil_mix (a+b)\n**x**", base=a["mtime"])
        r = N.list_notes("soil")[0]
        self.assertEqual((r["hit"], r["n"]), ("Seeds and SOIL, then more soilmix (a+b)", 2))
        self.assertEqual(N.list_notes("a+b")[0]["n"], 1)   # a word is text, not a pattern
        self.assertEqual(N.list_notes("**")[0]["hit"], "**x**")
        self.assertNotIn("hit", N.list_notes()[0])

    def test_conflict_and_delete(self):
        N = self.N
        a = N.save(None, "t", "one")
        os.utime(os.path.join(self.ndir, a["id"] + ".md"), ns=(5, 5))   # another device wrote it since
        r = N.save(a["id"], "t", "two", base=a["mtime"])
        self.assertTrue(r["conflict"].startswith(".trash/" + a["id"] + ".conflict-"))
        with open(os.path.join(self.ndir, r["conflict"]), encoding="utf-8") as f:
            self.assertEqual(f.read(), "# t\n\none")
        self.assertEqual(N.save(a["id"], "t", "three", base=r["mtime"])["conflict"], "")
        moved = N.delete(a["id"])
        self.assertTrue(moved.startswith(".trash/") and os.path.exists(os.path.join(self.ndir, moved)))
        self.assertEqual(N.list_notes(), [])
        with self.assertRaises(ValueError):
            N.save(a["id"], "t", "stale tab", base=r["mtime"])   # a stale tab must not bring it back
        with self.assertRaises(ValueError):
            N.delete(a["id"])

    def test_md_comment_path_and_stateutil(self):
        N, S = self.N, self.c.stateutil
        M = importlib.import_module("core.mdcomments")
        a = N.save(None, "清单", "开场先说结论。")
        rel = f"local/notes/{a['id']}.md"
        self.assertEqual(M.rel_path(rel), rel)
        self.assertEqual(os.path.realpath(M.abs_path(rel)), os.path.realpath(os.path.join(self.ndir, a["id"] + ".md")))
        out = io.StringIO()
        with redirect_stdout(out):
            S.cmd_notes(argparse.Namespace(search="结论", json=True))
        self.assertEqual([r["id"] for r in json.loads(out.getvalue())], [a["id"]])
        out = io.StringIO()
        with redirect_stdout(out):
            S.cmd_note(argparse.Namespace(id=a["id"], json=False))
        self.assertEqual(out.getvalue(), "# 清单\n\n开场先说结论。\n")


if __name__ == "__main__":
    unittest.main()
