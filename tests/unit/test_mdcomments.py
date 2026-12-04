"""t-md-comment: core/mdcomments.py (store per file family, path rules, locate in the raw markdown) and the stateutil commands.
Runs on a throwaway copy (see _core.py)."""
import argparse
import importlib
import io
import json
import os
import unittest
from contextlib import redirect_stdout

from tests.unit._core import Core


class MdComments(unittest.TestCase):
    def setUp(self):
        self.c = Core().__enter__()
        self.M = importlib.import_module("core.mdcomments")
        os.makedirs(os.path.join(self.c.dir, "work", "t-x"))
        with open(os.path.join(self.c.dir, "work", "t-x", "script-v4.2.md"), "w", encoding="utf-8") as f:
            f.write("# 标题\n\n| 时间 | 台词 |\n|---|---|\n| 3:57 | **关键**不是软件 |\n\n- 第二条\n  接着写\n")

    def tearDown(self):
        self.c.__exit__(None, None, None)

    def test_paths(self):
        M = self.M
        self.assertEqual(M.rel_path("/work/t-x/a%20b.md"), "work/t-x/a b.md")
        self.assertEqual(M.rel_path(os.path.join(self.c.dir, "work/t-x/a.md")), "work/t-x/a.md")
        for bad in ("work/../state.json", "roles/smith.md", "work/t-x/a.txt", "/etc/passwd", "work//../x.md", ""):
            with self.assertRaises(ValueError, msg=bad):
                M.rel_path(bad)

    def test_family_shares_versions(self):
        M = self.M
        self.assertEqual(M.family("work/t-x/script-v4.2.md"), M.family("work/t-x/script-v4.3.md"))
        self.assertEqual(M.family("work/t-x/script_v5.md"), "work/t-x/script")
        self.assertNotEqual(M.family("work/t-x/script.md"), M.family("work/t-y/script.md"))
        self.assertEqual(M.version_of("work/t-x/script-v4.2.md"), "v4.2")
        c = M.add("work/t-x/script-v4.2.md", "me", "太平", "关键不是软件", "3:57", "")
        d = M.load("work/t-x/script-v4.3.md")
        self.assertEqual([x["id"] for x in d["comments"]], [c["id"]])
        self.assertEqual(d["comments"][0]["file"], "work/t-x/script-v4.2.md")

    def test_reply_resolve_and_errors(self):
        M = self.M
        c = M.add("work/t-x/script-v4.2.md", "me", "a", "关键")
        M.reply("work/t-x/script-v4.2.md", c["id"], "writer", "好")
        M.resolve("work/t-x/script-v4.2.md", c["id"], "me")
        x = M.load("work/t-x/script-v4.2.md")["comments"][0]
        self.assertTrue(x["resolved"])
        self.assertEqual(x["replies"][0]["who"], "writer")
        M.resolve("work/t-x/script-v4.2.md", c["id"], "me", False)
        self.assertNotIn("resolved_by", M.load("work/t-x/script-v4.2.md")["comments"][0])
        with self.assertRaises(ValueError):
            M.add("work/t-x/script-v4.2.md", "me", "  ", "关键")
        with self.assertRaises(ValueError):
            M.reply("work/t-x/script-v4.2.md", "cnope", "me", "x")

    def test_locate_ignores_marks(self):
        with open(os.path.join(self.c.dir, "work", "t-x", "script-v4.2.md"), encoding="utf-8") as f:
            src = f.read()
        self.assertEqual(self.M.locate(src, "关键不是软件"), 5)
        self.assertEqual(self.M.locate(src, "3:57 关键不是"), 5)
        self.assertEqual(self.M.locate(src, "第二条 接着写"), 7)
        self.assertIsNone(self.M.locate(src, "早就删掉了"))

    def test_stateutil_list_and_reply(self):
        S = self.c.stateutil
        with S.mutate() as st:
            S.upsert_item(st, {"id": "t-x", "title": "x", "owner": "writer"}, who="manager")
        c = self.M.add("work/t-x/script-v4.2.md", "me", "太平了", "关键不是软件")
        gone = self.M.add("work/t-x/script-v4.2.md", "me", "旧", "已经删掉的一句")
        out = io.StringIO()
        with redirect_stdout(out):
            S.cmd_md_comments(argparse.Namespace(path="work/t-x/script-v4.2.md", all=False, json=True))
        rows = {r["id"]: r for r in json.loads(out.getvalue())["comments"]}
        self.assertEqual(rows[c["id"]]["line"], 5)
        self.assertIsNone(rows[gone["id"]]["line"])
        with redirect_stdout(io.StringIO()):
            S.cmd_md_comment_reply(argparse.Namespace(path="work/t-x/script-v4.2.md", cid=c["id"], agent="writer", text="改成反问", resolve=True))
        x = self.M.load("work/t-x/script-v4.2.md")["comments"][0]
        self.assertTrue(x["resolved"])
        self.assertEqual(x["replies"][0]["text"], "改成反问")
        it = S.find_item(S.read(), "t-x")
        self.assertIn("改成反问", it["thread"][-1]["text"])
        self.assertEqual(it["thread"][-1]["who"], "writer")


if __name__ == "__main__":
    unittest.main()
