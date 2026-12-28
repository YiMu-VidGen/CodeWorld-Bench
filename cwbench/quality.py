"""Score six native-video measurements with frozen CodeWorld-Bench coefficients."""

import argparse
import hashlib
import json
import math
import os
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

KEYS = ("musiq", "technical", "aesthetic", "brisque", "blur", "residual")
# Digest of the numerical calibration only. Whitespace and provenance can change.
CALIBRATION = "a16d268bd089450cee1e70728ba5e150b52a6ba5f3600a4e81d9a6f37ee47194"


def _check_calibration(anchors):
    fields = ("key", "median", "iqr", "sign", "weights")
    if not isinstance(anchors, dict) or any(k not in anchors for k in fields):
        raise ValueError("Incomplete quality calibration")
    values = json.dumps(
        {k: anchors[k] for k in fields}, sort_keys=True, separators=(",", ":")
    )
    if hashlib.sha256(values.encode()).hexdigest() != CALIBRATION:
        raise ValueError("Use the original evaluation/anchors.json from the dataset")


def score_quality(raw, anchors):
    """Return Q for one film. Supply both DOVER++ heads on their native scale."""
    _check_calibration(anchors)
    if not isinstance(raw, dict):
        raise ValueError("Expected a dictionary of six raw metrics")
    values = [raw.get(key) for key in KEYS]
    if not all(type(x) in (int, float) and math.isfinite(x) for x in values):
        raise ValueError(f"Missing or non-finite measurement. Required fields: {KEYS}")
    med, iqr = anchors["median"], anchors["iqr"]
    scaled = [values[0]]
    for j in range(1, len(values)):
        delta = anchors["sign"][j] * (values[j] - med[j]) / iqr[j]
        scaled.append(med[0] + iqr[0] * math.tanh(delta))
    return math.fsum(x * w for x, w in zip(scaled, anchors["weights"]))


def _digest(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _probe(video, ticks):
    if ticks <= 0:
        raise ValueError("Expected a positive contract duration in 24 Hz ticks")
    data = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height,time_base,avg_frame_rate:frame=best_effort_timestamp",
                "-of",
                "json",
                str(video),
            ]
        )
    )
    (stream,) = data["streams"]
    fps = Fraction(stream["avg_frame_rate"])
    if fps not in (24, 30):
        raise ValueError("Expected a 24 or 30 fps video")
    width, height = stream["width"], stream["height"]
    if abs(width / height - 16 / 9) > 0.035:
        raise ValueError("Expected a landscape video near 16:9")
    count = (ticks * int(fps) + 23) // 24
    pts = [int(f["best_effort_timestamp"]) for f in data["frames"][:count]]
    unit = Fraction(stream["time_base"])
    if len(pts) != count or any(
        abs(t * unit - i / fps) >= Fraction(1, 10000) for i, t in enumerate(pts)
    ):
        raise ValueError("Incomplete, shifted or irregular presentation timestamps")
    return dict(
        width=width,
        height=height,
        fps=int(fps),
        pts=pts,
        time_base=stream["time_base"],
        ticks=ticks,
    )


def measure(args):
    """Run the three dependency stacks in separate interpreters."""
    video = args.video.resolve(strict=True)
    before = _digest(video)
    clock = _probe(video, args.ticks)
    request = dict(
        video=str(video), setting=args.setting, clock=clock, device=args.device
    )
    for key in ("brisque_dir", "musiq_model", "dover_repo", "dover_checkpoint"):
        request[key] = str(getattr(args, key).resolve(strict=True))
    worker = Path(__file__).with_name("quality_worker.py")
    env = dict(
        os.environ,
        HF_HUB_OFFLINE="1",
        PYTORCH_ENABLE_MPS_FALLBACK="1",
        OMP_NUM_THREADS="1",
        TF_NUM_INTRAOP_THREADS="3",
        TF_NUM_INTEROP_THREADS="1",
        TF_CPP_MIN_LOG_LEVEL="2",
        GIT_OPTIONAL_LOCKS="0",
    )
    raw = {}
    for name in ("native", "musiq", "dover"):
        command = [getattr(args, name + "_python"), "-I", "-B", str(worker), name]
        result = subprocess.run(
            command,
            input=json.dumps(request),
            text=True,
            stdout=subprocess.PIPE,
            env=env,
            check=True,
        )
        raw.update(json.loads(result.stdout))
    if _digest(video) != before:
        raise ValueError("Input changed during measurement")
    return dict(
        setting=args.setting,
        film_sha256=before,
        ticks=args.ticks,
        fps=clock["fps"],
        raw=raw,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    score = sub.add_parser("score", help="Recompute Q from six recorded measurements")
    score.add_argument("--input", type=Path, required=True)
    full = sub.add_parser(
        "measure", help="Measure a native video using local checkpoints"
    )
    for p in (score, full):
        p.add_argument("--anchors", type=Path, required=True)
    full.add_argument(
        "--setting", required=True, help="Exact ID used for seeded sampling"
    )
    full.add_argument(
        "--ticks", type=int, required=True, help="Contract frames at 24 Hz"
    )
    full.add_argument("--device", choices=("mps", "cpu", "cuda"), default="cpu")
    for key in (
        "video",
        "brisque-dir",
        "musiq-model",
        "dover-repo",
        "dover-checkpoint",
    ):
        full.add_argument("--" + key, type=Path, required=True)
    for name in ("native", "musiq", "dover"):
        full.add_argument("--" + name + "-python", default=sys.executable)
    args = parser.parse_args()
    anchors = json.loads(args.anchors.read_bytes())
    _check_calibration(anchors)
    if args.action == "measure":
        result = measure(args)
    else:
        data = json.loads(args.input.read_bytes())
        if not isinstance(data, dict):
            parser.error("Expected a single JSON object")
        result = {"raw": data.get("raw", data)}
        for key in ("setting", "film_sha256", "ticks", "fps"):
            if key in data:
                result[key] = data[key]
    result["Q"] = score_quality(result["raw"], anchors)
    print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
