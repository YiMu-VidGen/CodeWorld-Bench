"""Offline checks for event scoring, inventory integrity and paired comparisons."""

import unittest
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import ClassVar
from unittest.mock import patch

from cwbench.compare import compare
from cwbench.data import digest, inventory, save
from cwbench.events import completion, completion_summary, synchronization
from cwbench.scoring import aggregate, fidelity


class Events(unittest.TestCase):
    def setUp(self):
        self.criteria = {
            "roles": {
                "C01": "camera",
                "C02": "camera",
                "F01": "primary",
                "R01": "primary",
                "R02": "primary",
                "R03": "primary",
                "H": "calibration",
            },
            "video_excluded": ["R03"],
        }
        self.criteria["construction"] = [
            {"id": k, "window": [0, 0] if k == "F01" else [0, 3]}
            for k in self.criteria["roles"]
        ]

    def test_sequence_scope(self):
        # The relay, two cameras, time-zero controls and calibration are out of scope.
        v = {k: "F" for k in self.criteria["roles"]}
        v.update(R01="P", R02="P")
        self.assertEqual(completion(self.criteria, v)["outcome"], "P")
        self.assertEqual(completion(self.criteria, v)["passes"], 2)
        self.assertEqual(completion(self.criteria, dict(v, R02="U"))["outcome"], "U")
        self.assertEqual(
            completion(self.criteria, dict(v, R01="F", R02="U"))["outcome"], "F"
        )
        with self.assertRaises(ValueError):
            completion(self.criteria, {"R01": "P"})

    def test_ineligible_and_unresolved(self):
        w = completion(self.criteria, {"R01": "PASS", "R02": "UNKNOWN"})
        self.assertIsNone(completion({"roles": {}, "construction": []}, {}))
        summary = completion_summary([{"completion": w}, {"completion": None}])
        self.assertEqual(summary["settings"], 1)
        self.assertEqual(summary["unresolved"], 1)
        self.assertEqual(summary["pass_rate"], 0)
        self.assertIsNone(completion_summary([{"completion": None}])["pass_rate"])
        self.assertIsNone(completion_summary([{}, {"completion": w}]))

    def test_timing_and_sync_have_different_denominators(self):
        counts = Counter(
            early=22, within=39, late=98, absent=7, unclear=10, excluded=46
        )
        self.assertEqual(fidelity(Counter(P=1), counts)["timing"], 25)
        sync = synchronization(counts)
        self.assertEqual(sync["guide_located"], 176)
        self.assertEqual(sync["both_located"], 159)
        self.assertAlmostEqual(sync["sync"], 100 * 39 / 159)
        self.assertIsNone(synchronization({"absent": 1, "unclear": 2})["sync"])

    def test_pooled_sync(self):
        def row(s, counts):
            return {
                "setting": s,
                "source": "agent",
                "arm": "white",
                "generator": "system",
                "task": dict.fromkeys(("score", "low", "high", "coverage"), 50),
                "fidelity": fidelity(Counter(P=1), counts),
                "quality": 80,
            }

        result = aggregate([row("a", Counter(within=1)), row("b", Counter(late=3))])
        self.assertEqual(result["synchronization"]["sync"], 25)
        self.assertIsNone(result["overall"])

    def test_modified_inventory(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "evaluation").mkdir()
            path = root / "evaluation/inventory.json"
            save(path, {"settings": {}})
            manifest = root / "SHA256SUMS"
            manifest.write_text(digest(path) + "  evaluation/inventory.json\n")
            with patch("cwbench.data.MANIFEST_SHA256", digest(manifest)):
                self.assertEqual(inventory(root), {"settings": {}})
                path.write_text("{}")
                with self.assertRaisesRegex(ValueError, "changed inventory"):
                    inventory(root)
                manifest.write_text(digest(path) + "  evaluation/inventory.json\n")
                with self.assertRaisesRegex(ValueError, "pinned dataset"):
                    inventory(root)


class Comparisons(unittest.TestCase):
    settings: ClassVar[dict] = {
        "a": {"scene": "door", "primary_events": ["first", "second"]},
        "b": {"scene": "door", "primary_events": ["first", "second"]},
        "c": {"scene": "pitch", "primary_events": []},
    }

    @staticmethod
    def row(s, points, source="none", generator="x", outcome="P"):
        agent = source != "none"
        return {
            "generator": generator,
            "source": source,
            "setting": s,
            "task": {"score": points},
            "arm": "white" if agent else "direct",
            "guide_sha256": "a" * 64 if agent else None,
            "completion": {"outcome": outcome} if s != "c" else None,
        }

    def setUp(self):
        r = self.row
        self.rows = [
            r("a", 40, outcome="U"),
            r("a", 80, "one"),
            r("a", 40, "two", outcome="U"),
            r("b", 20, outcome="F"),
            r("b", 60, "one"),
            r("c", 80),
            r("c", 50, "one"),
        ]

    def test_equal_settings_and_scene_resampling(self):
        out = compare(self.rows, self.settings)
        self.assertEqual(out["scenes"], 2)
        self.assertEqual(out["programs"], 4)
        self.assertAlmostEqual(out["mean"]["gain"], 10)
        # Sampling both door requests as one cluster caps the gain at (20 + 40) / 2.
        self.assertEqual(out["gain_ci95"], [-30, 30])
        self.assertEqual(out, compare(reversed(self.rows), self.settings))

    def test_all_event_rate(self):
        out = compare(self.rows, self.settings, all_events=True)
        self.assertEqual(out["settings"], 2)
        self.assertEqual(out["mean"]["direct"], 0)
        self.assertEqual(out["mean"]["guided"], 75)
        self.assertIsNone(out["gain_ci95"])
        with self.assertRaisesRegex(ValueError, "missing event"):
            compare(
                [dict(self.rows[0], completion=None), *self.rows[1:]],
                self.settings,
                all_events=True,
            )

    def test_panel_and_guide_identity(self):
        other = [dict(row, generator="y") for row in self.rows]
        self.assertEqual(compare(self.rows + other, self.settings)["mean"]["gain"], 10)
        for subset in (other[:-1], other[1:], other[:2] + other[3:]):
            with self.assertRaises(ValueError):
                compare(self.rows + subset, self.settings)
        other[-1]["guide_sha256"] = "b" * 64
        with self.assertRaisesRegex(ValueError, "guide mismatch"):
            compare(self.rows + other, self.settings)

    def test_invalid_submissions(self):
        for key, value in [
            ("arm", "texture"),
            ("source", "author"),
            ("guide_sha256", None),
            ("task", {"score": float("nan")}),
            ("setting", "unknown"),
        ]:
            row = dict(self.rows[-1], **{key: value})
            with self.assertRaises(ValueError):
                compare(self.rows[:-1] + [row], self.settings)
        for extra in (self.rows[:1], self.rows[-1:]):
            with self.assertRaises(ValueError):
                compare(self.rows + extra, self.settings)


if __name__ == "__main__":
    unittest.main()
