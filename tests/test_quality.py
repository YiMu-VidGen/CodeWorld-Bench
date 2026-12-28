"""Offline checks. These synthetic values are the calibration medians."""

import math
import unittest
from copy import deepcopy

from cwbench.quality import KEYS, score_quality

ANCHORS = {
    "key": list(KEYS),
    "median": [
        72.31273905436197,
        -0.028491662815213203,
        0.034942422062158585,
        35.1203,
        5.61895,
        0.19318950000000001,
    ],
    "iqr": [
        9.401721831730441,
        0.021922665182501078,
        0.014450191054493189,
        12.838875000000005,
        1.2119749999999998,
        0.47495374999999995,
    ],
    "weights": [0.4, 0.2, 0.2, 1 / 15, 1 / 15, 1 / 15],
    "sign": [1, 1, 1, -1, -1, -1],
}


class QualityTests(unittest.TestCase):
    def setUp(self):
        self.raw = dict(zip(KEYS, ANCHORS["median"]))

    def test_median_and_units(self):
        self.assertAlmostEqual(score_quality(self.raw, ANCHORS), self.raw["musiq"])
        for i, key in enumerate(KEYS):
            with self.subTest(key=key):
                changed = {**self.raw, key: self.raw[key] + ANCHORS["iqr"][i]}
                gain = (1 if i == 0 else math.tanh(1)) * ANCHORS["sign"][i]
                expected = (
                    self.raw["musiq"] + gain * ANCHORS["iqr"][0] * ANCHORS["weights"][i]
                )
                self.assertAlmostEqual(score_quality(changed, ANCHORS), expected)

    def test_reject_loss_of_calibration(self):
        altered = deepcopy(ANCHORS)
        altered["weights"][0] = 1
        with self.assertRaises(ValueError):
            score_quality(self.raw, altered)

    def test_reject_bad_readings(self):
        for value in (None, True, math.nan, math.inf, "1"):
            with self.assertRaises(ValueError):
                score_quality({**self.raw, "residual": value}, ANCHORS)
        with self.assertRaises(ValueError):
            score_quality({}, ANCHORS)


class NativeClockTests(unittest.TestCase):
    def probe(self, pts, ticks, rate=30):
        import json
        from unittest.mock import patch

        from cwbench.quality import _probe

        packet = {
            "streams": [
                {
                    "avg_frame_rate": f"{rate}/1",
                    "time_base": f"1/{rate}",
                    "width": 1280,
                    "height": 720,
                }
            ],
            "frames": [{"best_effort_timestamp": t} for t in pts],
        }
        with patch(
            "cwbench.quality.subprocess.check_output", return_value=json.dumps(packet)
        ):
            return _probe("test.mp4", ticks)

    def test_end_is_exclusive(self):
        self.assertEqual(self.probe(range(200), 120)["pts"], list(range(150)))
        self.assertEqual(self.probe(range(200), 121)["pts"], list(range(152)))

    def test_incomplete_and_shifted(self):
        for pts in (range(149), range(1, 151), [0] * 150):
            with self.assertRaises(ValueError):
                self.probe(pts, 120)
        with self.assertRaises(ValueError):
            self.probe(range(200), 120, rate=25)
