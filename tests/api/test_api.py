"""HTTP contract of server.py on the fixture board: what the page and the scripts rely on.
Golden snapshots of whole responses come with the server split (plan step S6); these are the stable basics."""
import json
import os
import time
import unittest

from tests.api._server import FixtureServer


class Api(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = FixtureServer()

    @classmethod
    def tearDownClass(cls):
        cls.s.stop()

    def test_health_reports_loops_off(self):
        h = self.s.json("/api/health")
        self.assertFalse(h["server"]["loops"])

    def test_state_has_the_fixture_board(self):
        st = self.s.json("/api/state")
        ids = {i["id"] for i in st["items"]}
        self.assertTrue({"fx-1", "fx-7", "q-demo-plan"} <= ids, ids)
        for k in ("meta", "agents", "chat", "dms", "mail", "schedules"):
            self.assertIn(k, st)

    def test_slim_state_leaves_out_done_drafts(self):
        st = self.s.json("/api/state?slim=1")
        done = [i for i in st["items"] if i["stage"] == "done"]
        self.assertTrue(done)
        self.assertTrue(all(i.get("slim") for i in done), done)

    def test_slim2_cuts_threads_versions_and_old_reports(self):
        """r-improve-1203 P4: what a poll leaves out, and that everything the lists read from it is still there."""
        iid = "t-slim2"
        up = ("upsert-item", "--id", iid, "--who", "scout", "--owner", "scout")
        self.s.su(*up, "--title", "Long card", "--category", "side", "--kind", "plan", "--stage", "review", "--draft", "first draft", "--label", "v1")
        os.makedirs(os.path.join(self.s.root, "work", iid), exist_ok=True)
        with open(os.path.join(self.s.root, "work", iid, "a.md"), "w") as f:
            f.write("a")
        self.s.su("reply", iid, "scout", "early, with a file", "--attach", f"work/{iid}/a.md")
        self.s.su(*up, "--stage", "review", "--draft", "second draft", "--label", "v2")
        self.s.su("reply", iid, "scout", "the last thing said")
        for i in range(30):
            self.s.su("upsert-item", "--id", iid, "--who", "scout", "--stage", "doing" if i % 2 else "waiting")
        full = next(i for i in self.s.json("/api/state")["items"] if i["id"] == iid)
        one = next(i for i in self.s.json("/api/state?slim=1")["items"] if i["id"] == iid)
        two = next(i for i in self.s.json("/api/state?slim=2")["items"] if i["id"] == iid)
        self.assertEqual(one, full)   # a page from before this change still gets whole cards
        th, cut = full["thread"], two["thread"]
        self.assertEqual((two["slim"], two["thread_n"], two["thread_m"]), (1, len(th), sum(e["kind"] != "event" for e in th)))
        self.assertEqual(cut[-20:], th[-20:])
        self.assertLessEqual(len(cut), 24)
        self.assertEqual([e for e in th if e["kind"] != "event"][-1], [e for e in cut if e["kind"] != "event"][-1])
        sub = [e["id"] for e in th if e["text"].startswith("提交审核")]
        self.assertTrue(sub)
        self.assertTrue({sub[0], sub[-1]} <= {e["id"] for e in cut})
        self.assertEqual([x[:2] for x in two["tf"]], [[f"work/{iid}/a.md", "scout"]])
        self.assertEqual((two["versions_n"], "versions" in two, two["draft"]), (len(full["versions"]), False, "second draft"))
        self.assertEqual(self.s.json("/api/item?id=" + iid)["thread"], th)

    def test_slim2_reports(self):
        for d in range(1, 6):
            with open(os.path.join(self.s.root, "rep.md"), "w") as f:
                f.write(f"# 日报 2026-01-0{d}\n\nbody {d}")
            self.s.su("report", "--file", "rep.md", "--date", f"2026-01-0{d}")
        full, two = self.s.json("/api/state")["reports"], self.s.json("/api/state?slim=2")["reports"]
        self.assertEqual(two[-3:], full[-3:])
        old = two[-4]
        self.assertEqual((old["slim"], old["body"]), (1, full[-4]["body"].split("\n")[0]))
        self.assertEqual(self.s.json("/api/history?k=report&id=" + old["id"])["report"], full[-4])
        self.assertEqual(self.s.get("/api/history?k=report&id=nope")[0], 400)

    def test_archive_counts_per_owner(self):
        """r-improve-1212 P1: the role cards add archived done cards; a card that is live again is not counted twice."""
        p = os.path.join(self.s.root, "archive.json")
        self.assertFalse(os.path.exists(p))
        live = next(i["id"] for i in self.s.json("/api/state")["items"])
        rows = [{"id": "a-1", "owner": "scout", "stage": "done", "rejects": 0}, {"id": "a-2", "owner": "scout", "stage": "done", "rejects": 2},
                {"id": "a-3", "owner": "smith", "stage": "done"}, {"id": live, "owner": "smith", "stage": "done"}, {"id": "a-4", "owner": "smith", "stage": "doing"}]
        with open(p, "w") as f:
            json.dump({"items": rows}, f)
        try:
            for q in ("", "?slim=1", "?slim=2"):
                self.assertEqual(self.s.json("/api/state" + q)["meta"]["archive"]["by"], {"scout": [2, 1], "smith": [1, 1]})
        finally:
            os.remove(p)

    def test_item_endpoint_returns_full_card(self):
        it = self.s.json("/api/item?id=fx-4")
        it = it.get("item", it)
        self.assertEqual(it["id"], "fx-4")
        self.assertTrue(it.get("draft"))

    def test_unknown_host_is_refused(self):
        c, _ = self.s.req("/api/state", headers={"Host": "evil.example"})
        self.assertEqual(c, 421)

    def test_browser_post_needs_the_header(self):
        o = f"http://127.0.0.1:{self.s.port}"
        c, _ = self.s.req("/api/action", "POST", {"kind": "comment", "item": "fx-1", "text": "x"}, {"Content-Type": "application/json", "Origin": o})
        self.assertEqual(c, 403)

    def test_comment_reaches_card_and_inbox(self):
        c, _ = self.s.action({"kind": "comment", "item": "fx-5", "text": "api test comment"})
        self.assertEqual(c, 200)
        it = self.s.json("/api/item?id=fx-5")
        it = it.get("item", it)
        self.assertTrue(any(e.get("text") == "api test comment" for e in it["thread"]))
        self.assertTrue(any(e.get("item") == "fx-5" and e.get("kind") == "comment" for e in self.s.inbox()))

    def test_update_page_on_a_copy_without_git(self):
        v = self.s.json("/api/update")
        self.assertFalse(v["git"])
        self.assertEqual([b["code"] for b in v["blockers"]], ["zip"])
        self.assertIsNone(v["rollback"])
        o = f"http://127.0.0.1:{self.s.port}"
        hd = {"Content-Type": "application/json", "Origin": o, "X-Underthread": "1"}
        c, _ = self.s.req("/api/update", "POST", {"op": "nuke"}, hd)
        self.assertEqual(c, 400)
        c, b = self.s.req("/api/update", "POST", {"op": "apply"}, hd)
        self.assertEqual(c, 409, b)
        self.assertEqual(json.loads(b)["blockers"][0]["code"], "zip")

    def test_stateutil_write_shows_up_with_a_higher_rev(self):
        rev = self.s.json("/api/state")["meta"]["rev"]
        self.s.su("say-mgr", "api test line")
        t0 = time.time()
        while time.time() - t0 < 5:
            st = self.s.json("/api/state")
            if st["meta"]["rev"] > rev:
                break
            time.sleep(0.2)
        self.assertGreater(st["meta"]["rev"], rev)
        self.assertTrue(any(m.get("text") == "api test line" for m in st["chat"]))


if __name__ == "__main__":
    unittest.main()


def _as_old_install(root):
    """Strip the schema stamp: the copy now looks like an install from before S3."""
    p = os.path.join(root, "state.json")
    with open(p, encoding="utf-8") as f:
        st = json.load(f)
    st["meta"].pop("schema", None)
    st["meta"].pop("migrations", None)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False, indent=1)


class UpgradeOnStart(unittest.TestCase):
    """t-oss-struct E1: an older install upgrades with zero manual steps; the server start migrates and keeps a backup."""

    @classmethod
    def setUpClass(cls):
        cls.s = FixtureServer(prepare=_as_old_install)

    @classmethod
    def tearDownClass(cls):
        cls.s.stop()

    def test_state_is_current_after_start(self):
        h = self.s.json("/api/health")["schema"]
        self.assertEqual(h["state"], h["code"])
        self.assertEqual(h["ahead"], [])
        st = self.s.json("/api/state")
        self.assertEqual(st["meta"]["schema"], st["meta"]["schema_code"])
        self.assertTrue({"fx-1", "fx-7"} <= {i["id"] for i in st["items"]})

    def test_backup_of_the_old_file(self):
        d = os.path.join(self.s.root, ".backups", "migrate")
        self.assertEqual(len([f for f in os.listdir(d) if f.startswith("state.json-s0-")]), 1)

    def test_config_show(self):
        out = self.s.su("config", "show", "--json")
        rows = {r["key"]: r for r in json.loads(out)}
        self.assertEqual(rows["port"]["from"], "default")
        self.assertEqual(rows["owner.display_name"]["from"], "yours")
