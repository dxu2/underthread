"""r-improve-1213 P5: pausing a standing card stops its own 定时 entries, and turning it back on restores exactly those."""
import unittest

from tests.api._server import FixtureServer


class PauseWith(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = FixtureServer()
        cls.s.su("upsert-item", "--id", "t-stand", "--title", "Standing", "--who", "scout", "--owner", "scout", "--category", "ongoing", "--kind", "task", "--stage", "doing")
        cls.s.su("upsert-item", "--id", "t-other", "--title", "Other", "--who", "scout", "--owner", "scout", "--category", "ongoing", "--kind", "task", "--stage", "doing")
        for title, item, rule in (("morning", "t-stand", "daily 08:00"), ("evening", "t-stand", "daily 20:00"), ("own off", "t-stand", "daily 12:00"),
                                  ("once", "t-stand", "once 2099-01-01 10:00"), ("elsewhere", "t-other", "daily 09:00")):
            cls.s.su("schedule", "add", "--title", title, "--kind", "task", "--rule", rule, "--text", "x", "--agent", "scout", "--item", item)

    @classmethod
    def tearDownClass(cls):
        cls.s.stop()

    def on(self):
        return {s["title"]: s["enabled"] for s in self.s.json("/api/state")["schedules"] if s["title"] in ("morning", "evening", "own off", "once", "elsewhere")}

    def sid(self, title):
        return next(s["id"] for s in self.s.json("/api/state")["schedules"] if s["title"] == title)

    def last(self):
        return next(i for i in self.s.json("/api/state")["items"] if i["id"] == "t-stand")["thread"][-1]["text"]

    def test_pause_and_resume(self):
        ok = lambda body: self.assertEqual(self.s.action(body)[0], 200)
        ok({"kind": "schedule_pause", "schedule": self.sid("own off")})
        ok({"kind": "routine_pause", "item": "t-stand"})
        self.assertEqual(self.on(), {"morning": False, "evening": False, "own off": False, "once": False, "elsewhere": True})
        self.assertIn("一起停了 3 个定时：morning、evening、once", self.last())
        self.assertTrue(next(i for i in self.s.json("/api/state")["items"] if i["id"] == "t-stand")["paused"])
        # switched on and off again by hand on the 定时 page: from then on it is the user's own setting
        ok({"kind": "schedule_resume", "schedule": self.sid("evening")})
        ok({"kind": "schedule_pause", "schedule": self.sid("evening")})
        ok({"kind": "routine_resume", "item": "t-stand"})
        self.assertEqual(self.on(), {"morning": True, "evening": False, "own off": False, "once": True, "elsewhere": True})
        self.assertIn("2 个定时也恢复了：morning、once", self.last())
        st = self.s.json("/api/state")
        self.assertTrue(all(s.get("next") for s in st["schedules"] if s["enabled"]))
        self.assertNotIn("paused", next(i for i in st["items"] if i["id"] == "t-stand"))

    def test_one_time_entry_that_went_by(self):
        from api.routes import schedules as R
        sc = {"id": "s-1", "title": "gone", "enabled": True, "task": {"item": "t-x"}, "rule": {"type": "once", "at": "2020-01-01T10:00"}, "tz": "UTC", "next": None}
        st, it = {"schedules": [sc]}, {"id": "t-x"}
        self.assertEqual(R._pause_with(st, it, True), (["gone"], []))
        self.assertEqual(R._pause_with(st, it, False), ([], ["gone"]))
        self.assertEqual((sc["enabled"], "with" in sc["paused"]), (False, False))


if __name__ == "__main__":
    unittest.main()
