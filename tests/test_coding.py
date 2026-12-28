"""Offline tests for isolated task preparation, sparse trajectories and W/P scoring."""

import gzip
import hashlib
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from cwbench.coding import _review, inspect_frame, prepare
from cwbench.construction import LOOK, aggregate, review_evidence, score
from cwbench.data import Setting, load, save


class ConstructionTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.data = self.root / "data"
        case = self.data / "coding"
        case.mkdir(parents=True)
        (case / "task.txt").write_text("a synthetic request")
        (case / "prompt.txt").write_text("use <BROWSER_RUNTIME>/browsers")
        (case / "PROXY_CONTRACT.md").write_text("contract")
        (case / "delivery_requirements.txt").write_text("deliver")
        (self.data / "opening.png").write_bytes(b"placeholder")
        save(self.data / "task.json", {"task": "a synthetic request"})
        save(
            self.data / "criteria.json",
            {
                "roles": {"C01": "camera", "R01": "primary", "R02": "calibration"},
                "construction": [{"id": k} for k in ("C01", "R01", "R02")],
                "projection_mask": ["R01"],
            },
        )
        hashes = {
            p.relative_to(self.data).as_posix(): hashlib.sha256(
                p.read_bytes()
            ).hexdigest()
            for p in self.data.rglob("*")
            if p.is_file()
        }
        row = {
            "clock": {"frames": 24, "fps": 24},
            "opening": "opening.png",
            "coding": "coding",
            "task": "task.json",
            "criteria": "criteria.json",
        }
        save(
            self.data / "metadata.json", {"settings": {"trial": row}, "sha256": hashes}
        )
        self.answers = {
            "W": {"C01": "PASS", "R01": "FAIL", "R02": "FAIL"},
            "P": {"C01": "PASS", "R01": "PASS"},
            "appearance": dict.fromkeys(LOOK, 10),
        }

    def test_prepare(self):
        out = self.root / "builder"
        prepare(self.data, "trial", out)
        self.assertNotIn("<BROWSER_RUNTIME>", (out / "prompt.txt").read_text())
        self.assertFalse(list(out.rglob("criteria.json")))
        self.assertTrue(
            (out / "project/runtime_tool/runtime/vendor/LICENSE.txt").is_file()
        )
        with self.assertRaises(FileExistsError):
            prepare(self.data, "trial", out)
        (self.data / "coding/task.txt").write_text("changed")
        with self.assertRaises(ValueError):
            prepare(self.data, "trial", self.root / "other")

    def test_masked_scores(self):
        result = score(self.data, "trial", self.answers)
        self.assertEqual(result["W"]["score"], 50)
        self.assertEqual(result["P"]["score"], 75)
        self.assertEqual(result["P"]["coverage"], 50)
        self.assertEqual(
            aggregate([result])["overall"], {"low": 60, "score": 67.5, "high": 75}
        )
        with self.assertRaises(ValueError):
            aggregate([result, result])

    def test_invalid(self):
        self.answers["appearance"][LOOK[0]] = True
        with self.assertRaises(ValueError):
            score(self.data, "trial", self.answers)
        self.answers["appearance"][LOOK[0]] = 1
        del self.answers["W"]["C01"]
        with self.assertRaises(ValueError):
            score(self.data, "trial", self.answers)

    def test_binding(self):
        out = self.root / "review"
        out.mkdir()
        for filename in ("trajectory.json.gz", "white.mp4", "texture.mp4"):
            (out / filename).write_bytes(b"placeholder")
        _review(Setting(self.data, "trial"), out)
        answer = load(out / "answers-template.json")
        answer.update(self.answers)
        review_evidence(out, answer, self.data, "trial")
        (out / "white.mp4").write_bytes(b"changed")
        with self.assertRaises(ValueError):
            review_evidence(out, answer, self.data, "trial")

    def test_sparse_trace(self):
        trace = self.root / "trace.gz"
        samples = [
            {"present": [0], "changed": {"0": {"visible": True}}},
            {"present": [0], "changed": {}, "camera": {}, "t": 1 / 24},
        ]
        with gzip.open(trace, "wt") as file:
            json.dump(
                {"manifest": [{"id": 0, "roles": ["ball"]}], "samples": samples}, file
            )
        self.assertTrue(inspect_frame(trace, 1, "ball")["nodes"]["0"]["visible"])
        with self.assertRaises(ValueError):
            inspect_frame(trace, 1, "missing")


if __name__ == "__main__":
    unittest.main()
