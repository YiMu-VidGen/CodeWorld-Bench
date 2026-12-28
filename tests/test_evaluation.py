import unittest
from collections import Counter
from types import SimpleNamespace

from cwbench.data import unique
from cwbench.evidence import sample
from cwbench.reader import parse
from cwbench.scoring import aggregate, collapse, event, fidelity, task


class EvaluationTests(unittest.TestCase):
    def test_opening_and_exclusion(self):
        case = SimpleNamespace(
            criteria=dict(
                reader_items=[{"id": v} for v in ("C01", "R01", "R03")],
                video_excluded=["R03"],
            )
        )
        s = task(case, {"C01": "U", "R01": "P", "R03": "F"})
        self.assertAlmostEqual(s["score"], 100 * 2.5 / 3)
        self.assertAlmostEqual(s["coverage"], 100 * 2 / 3)
        self.assertEqual(s["high"], 100)
        with self.assertRaises(ValueError):
            task(case, {"C01": "P", "R01": "P"})

    def test_content(self):
        self.assertEqual(collapse(["FP", "PU"]), "U")
        self.assertEqual(collapse(["UF", "FF"]), "F")
        self.assertEqual(collapse(["NN"]), "N")
        with self.assertRaises(ValueError):
            collapse(["PN"])

    def test_clock(self):
        self.assertEqual(event(10, 15, 30, 120), "within")
        self.assertEqual(event(10, 16, 30, 120), "late")
        self.assertEqual(event(10, 7, 24, 120), "early")
        self.assertEqual(event("A", 1, 24, 120), "excluded")
        self.assertEqual(event(6, "U", 24, 120), "unclear")
        with self.assertRaises(ValueError):
            event(6, 150, 30, 120)

    def test_window(self):
        case = SimpleNamespace(frames=144)
        t = [round(i / 30, 6) for i in range(211)]
        self.assertEqual(sample(case, t, 30)["indices"][-1], 179)
        with self.assertRaises(ValueError):
            sample(case, t[:179], 30)
        with self.assertRaises(ValueError):
            sample(case, t[1:], 30)

    def test_empty_and_incomplete(self):
        with self.assertRaises(ValueError):
            unique([("C01", "P"), ("C01", "F")])
        with self.assertRaises(ValueError):
            parse("task", {}, {"R01": {}}, 5, 120)
        with self.assertRaises(ValueError):
            aggregate([])

    def test_pooled(self):
        def make(name, content, timing):
            return dict(
                setting=name,
                task=dict.fromkeys(("score", "low", "high", "coverage"), 80),
                source="author",
                generator="one",
                arm="white",
                quality=60,
                fidelity=fidelity(Counter(content), Counter(timing)),
            )

        a = make("a", "PPP", ["within"])
        b = make("b", "F", ["absent", "late", "early"])
        ab = aggregate([a, b])
        self.assertEqual(ab["fidelity"]["score"], 50)
        self.assertEqual(ab["overall"], 72)
        self.assertIsNone(aggregate([dict(a, source="agent")])["overall"])
        with self.assertRaises(ValueError):
            aggregate([a, a])
        with self.assertRaises(ValueError):
            aggregate([a, dict(b, generator="two")])
