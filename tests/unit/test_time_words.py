"""r-improve-1208 P3: how a moment reads (web/js/core/i18n.js when / ago): 「N 小时前」 within a day, then 「昨天 20:59」, then 「12/6 13:30」.
Run in Node with a fixed clock in a zone that changes its clocks: around midnight, a new year, and both clock changes."""
import json
import os
import re
import shutil
import subprocess
import unittest

from tests.unit._core import ROOT

RUN = r"""
const RealDate = Date; let NOW = 0;
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
globalThis.Date = FakeDate;
const W = { zh: { just: "刚刚", ago_m: "{n} 分钟前", ago_h: "{n} 小时前", today_w: "今天", yesterday: "昨天" }, en: { just: "just now", ago_m: "{n}m ago", ago_h: "{n}h ago", today_w: "Today", yesterday: "Yesterday" } };
let LANG = "zh"; const t = (k, v) => W[LANG][k].replace("{n}", v ? v.n : ""), esc = String;
%s
const out = JSON.parse(process.argv[1]).map(([now, iso, lang]) => { LANG = lang || "zh"; NOW = +new RealDate(now); return [ago(iso), when(iso), dayOff(-1), dayOff(1)]; });
console.log(JSON.stringify(out));
"""


@unittest.skipUnless(shutil.which("node"), "node not installed")
class TimeWords(unittest.TestCase):
    def read(self, *cases):
        with open(os.path.join(ROOT, "web/js/core/i18n.js"), encoding="utf-8") as f:
            src = f.read()
        part = re.search(r"^const D = iso.*?(?=^const whoName)", src, re.M | re.S).group(0)
        r = subprocess.run(["node", "-e", RUN % part, json.dumps(cases)], capture_output=True, text=True, env={**os.environ, "TZ": "America/New_York"})
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_within_a_day_and_past_it(self):
        n = "2026-12-24T12:00:00-05:00"
        r = [x[0] for x in self.read((n, "2026-12-24T11:59:50-05:00"), (n, "2026-12-24T11:48:00-05:00"), (n, "2026-12-23T20:59:00-05:00"), (n, "2026-12-23T12:31:00-05:00"),
                                     (n, "2026-12-23T12:29:00-05:00"), (n, "2026-12-22T14:00:00-05:00"), (n, "2026-12-06T13:30:00-05:00"), (n, "2026-12-22T14:00:00-05:00", "en"), (n, "2026-12-23T09:05:00-05:00", "en"))]
        self.assertEqual(r, ["刚刚", "12 分钟前", "15 小时前", "23 小时前", "昨天 12:29", "12/22 14:00", "12/6 13:30", "12/22 14:00", "Yesterday 09:05"])

    def test_midnight(self):
        r = self.read(("2026-12-24T00:01:00-05:00", "2026-12-23T23:58:00-05:00"), ("2026-12-24T00:01:00-05:00", "2026-12-22T23:58:00-05:00"), ("2026-12-23T23:59:00-05:00", "2026-12-22T00:01:00-05:00"))
        self.assertEqual([x[:2] for x in r], [["3 分钟前", "昨天 23:58"], ["12/22 23:58", "12/22 23:58"], ["昨天 00:01", "昨天 00:01"]])

    def test_new_year(self):
        r = self.read(("2027-01-01T09:00:00-05:00", "2026-12-31T08:00:00-05:00"), ("2027-01-02T09:00:00-05:00", "2026-12-30T20:59:00-05:00"), ("2027-01-02T09:00:00-05:00", "2025-12-30T20:59:00-05:00"),
                      ("2026-12-24T09:00:00-05:00", "2026-01-03T20:59:00-05:00"))
        self.assertEqual([x[0] for x in r], ["昨天 08:00", "12/30 20:59", "2025/12/30", "1/3 20:59"])

    def test_clock_changes(self):
        # 2026-03-08 has 23 hours, 2026-11-01 has 25
        r = self.read(("2026-03-09T00:30:00-04:00", "2026-03-08T00:10:00-05:00"), ("2026-03-09T00:30:00-04:00", "2026-03-07T23:40:00-05:00"),
                      ("2026-11-01T23:30:00-05:00", "2026-10-31T12:00:00-04:00"), ("2026-11-01T23:50:00-05:00", "2026-11-01T00:05:00-04:00"))
        self.assertEqual([x[0] for x in r], ["23 小时前", "3/7 23:40", "昨天 12:00", "今天 00:05"])
        self.assertEqual(r[0][1], "昨天 00:10")
        self.assertEqual([x[2:] for x in r], [["2026-03-08", "2026-03-10"]] * 2 + [["2026-10-31", "2026-11-02"]] * 2)


if __name__ == "__main__":
    unittest.main()
