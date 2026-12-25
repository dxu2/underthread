"""r-improve-1220 P2: /api/history?k=logs pages back to the oldest line. The default answer stays the newest 400."""
import json
import os
import unittest

from tests.api._server import FixtureServer

N = 950


def seed(root):
    p = os.path.join(root, "state.json")
    with open(p, encoding="utf-8") as f:
        st = json.load(f)
    st["logs"] = [{"t": f"2026-01-{1 + i // 100:02d}T{i % 100 // 5:02d}:{i % 5 * 10:02d}:00+00:00", "agent": "writer" if i % 2 else "scout", "item": "",
                   "text": "mail_read" if i % 10 == 0 else f"line {i}"} for i in range(N)]
    with open(p, "w", encoding="utf-8") as f:
        json.dump(st, f)


class LogsPaging(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = FixtureServer(prepare=seed)

    @classmethod
    def tearDownClass(cls):
        cls.s.stop()

    def get(self, more=""):
        return self.s.json("/api/history?k=logs" + more)

    def test_default_is_the_newest_400(self):
        full = self.get("&n=1000")["list"]
        j = self.get()
        self.assertEqual(len(j["list"]), 400)
        self.assertEqual(j["list"], full[-400:])
        self.assertEqual(j["start"], len(full) - 400)

    def test_walks_back_to_the_first_line(self):
        j = self.get()
        got, start, total = j["list"], j["start"], len(j["list"]) + j["start"]
        while start:
            j = self.get(f"&end={start}&n=300")
            self.assertTrue(j["list"])
            got, start = j["list"] + got, j["start"]
        self.assertEqual(len(got), total)
        self.assertEqual([l["text"] for l in got[1:10]], [f"line {i}" for i in range(1, 10)])
        self.assertEqual(self.get("&end=0")["list"], [])

    def test_count_leaves_mail_read_out_of_all_only(self):
        full = self.get("&n=1000")["list"]
        self.assertEqual(self.get()["count"], sum(1 for l in full if l["text"] != "mail_read"))
        who = [l for l in full if l["agent"] == "scout"]
        j = self.get("&agent=scout&n=50")
        self.assertEqual((j["count"], j["start"], len(j["list"])), (len(who), len(who) - 50, 50))
        self.assertTrue(any(l["text"] == "mail_read" for l in who))

    def test_limits(self):
        self.assertLessEqual(len(self.get("&n=99999")["list"]), 1000)
        self.assertEqual(len(self.get("&n=-5")["list"]), 1)
        self.assertEqual(self.get("&end=99999")["list"], self.get()["list"])


if __name__ == "__main__":
    unittest.main()
