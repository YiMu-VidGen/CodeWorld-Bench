"""No network access or credentials required."""

import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from cwbench.data import load
from cwbench.reader import observe, parse


class ReaderTests(unittest.TestCase):
    def test_unknown_status_is_not_retried(self):
        key = {"packets": {"fixture": {"kind": "task"}}}
        with (
            TemporaryDirectory() as tmp,
            patch.dict(os.environ, {"YIBU_API_KEY": "fixture"}),
            patch("cwbench.reader.checked_key", return_value=key),
            patch("cwbench.reader.body", return_value={}),
            patch("cwbench.reader.http.client.HTTPSConnection") as connect,
        ):
            root = Path(tmp)
            (root / "answers").mkdir()
            conn = connect.return_value
            conn.getresponse.side_effect = TimeoutError
            with self.assertRaisesRegex(RuntimeError, "Unknown reader outcome"):
                observe(root, "fixture")
            conn.sock.settimeout.assert_called_once_with(840)
            result = load(root / "receipts/fixture.error.json")
            self.assertEqual(result["phase"], "headers")
            self.assertEqual(result["status"], "UNKNOWN")
            with self.assertRaisesRegex(ValueError, "Previous attempt"):
                observe(root, "fixture")
            conn.request.assert_called_once()

    def test_frames_must_be_in_segment(self):
        record = dict(
            applicable=True,
            comparison="same order",
            presence=1,
            order=1,
            timing=1,
            guide_observation="guide",
            film_observation="film",
            guide_frames=[1, 2],
            film_frames=[3, 4],
        )
        shown = {"guide": {1, 2}, "film": {3, 4}}
        self.assertEqual(parse("content", record, record, 5, 120, shown), "PP")
        for frames in ([3, 5], [], [3, 3]):
            with self.assertRaises(ValueError):
                parse(
                    "content", dict(record, film_frames=frames), record, 5, 120, shown
                )
