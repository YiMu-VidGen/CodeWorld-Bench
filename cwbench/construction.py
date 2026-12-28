"""Score construction verdicts without accessing video-generation results."""

import argparse
import json
from pathlib import Path
from statistics import mean

from .data import Setting, digest, load
from .events import completion, completion_summary

LOOK = ("sceneFidelity", "sceneDetail", "sceneAesthetics")
VERDICTS = ("PASS", "FAIL", "UNKNOWN", "N/A")


def _axis(values, roles, masked, axis):
    required = {key for key, role in roles.items() if role != "calibration"}
    if not isinstance(values, dict) or not required <= values.keys() <= roles.keys():
        raise ValueError(
            f"{axis} must include all camera and primary items and no unknown IDs"
        )
    if any(x not in VERDICTS for x in values.values()):
        raise ValueError(f"{axis} verdicts must be one of {VERDICTS}")
    if axis == "W" and any(values[k] == "N/A" for k in required):
        raise ValueError("Unresolved program evidence is UNKNOWN")
    applied = {k: "UNKNOWN" if k in masked else values[k] for k in sorted(required)}
    n = sum(v != "N/A" for v in applied.values())
    if not n:
        raise ValueError(f"{axis} has no applicable items")
    passed = sum(v == "PASS" for v in applied.values())
    unknown = sum(v == "UNKNOWN" for v in applied.values())
    return {
        "score": 100 * (passed + unknown / 2) / n,
        "low": 100 * passed / n,
        "high": 100 * (passed + unknown) / n,
        "coverage": 100 * (n - unknown) / n,
        "applicable": n,
        "items": applied,
    }


def score(data, setting, answers):
    """Compute one setting. The same unresolved bounds apply across W and P."""
    criteria = Setting(data, setting).criteria
    if not isinstance(answers, dict) or answers.get("setting", setting) != setting:
        raise ValueError(
            "Construction answers must correspond to the requested setting"
        )
    roles = criteria["roles"]
    mask = criteria["projection_mask"]
    w = _axis(answers.get("W"), roles, [], "W")
    p = _axis(answers.get("P"), roles, mask, "P")
    ratings = answers.get("appearance")
    if (
        not isinstance(ratings, dict)
        or ratings.keys() != set(LOOK)
        or any(type(x) is not int or not 1 <= x <= 10 for x in ratings.values())
    ):
        raise ValueError(f"Provide one integer rating (1–10) for each of {LOOK}")
    look = 100 * (mean(ratings.values()) - 1) / 9
    overall = {
        k: 0.5 * w[k] + 0.3 * p[k] + 0.2 * look for k in ("score", "low", "high")
    }
    return {
        "setting": setting,
        "W": w,
        "P": p,
        "appearance": look,
        "overall": overall,
        "projection_mask": mask,
        "completion": completion(criteria, w["items"]),
    }


def aggregate(results):
    """Pool settings of a single configuration with equal weight."""
    rows = list(results)
    if not rows or len({r["setting"] for r in rows}) != len(rows):
        raise ValueError("Expected results for one or more distinct settings")
    out = {"settings": len(rows), "appearance": mean(r["appearance"] for r in rows)}
    out["completion"] = completion_summary(rows)
    for axis in ("W", "P", "overall"):
        fields = ["score", "low", "high"]
        if axis != "overall":
            fields.append("coverage")
        out[axis] = {key: mean(r[axis][key] for r in rows) for key in fields}
    return out


def review_evidence(root, answers, data, setting):
    """Check the packet's identity and binding before using new decisions."""
    if answers.get("review_sha256") != digest(root / "review.json"):
        raise ValueError("Answers belong to another review packet")
    review = load(root / "review.json")
    case = Setting(data, setting)
    metadata, row = case.meta, case.row
    expected = {"opening.png": row["opening"], "task.txt": row["coding"] + "/task.txt"}
    if (
        review["criteria_sha256"] != metadata["sha256"][row["criteria"]]
        or review["clock"] != row["clock"]
        or review["setting"] != setting
    ):
        raise ValueError("Mismatched criteria, setting or clock")
    for name, src in expected.items():
        if review["files"][name] != metadata["sha256"][src]:
            raise ValueError("Unexpected request or opening")
    required = {*expected, "white.mp4", "texture.mp4", "trajectory.json.gz"}
    if review["files"].keys() != required:
        raise ValueError("Incomplete evidence packet")
    for name, expected_sha in review["files"].items():
        if digest(root / name) != expected_sha:
            raise ValueError(f"Changed evidence: {name}")
    for axis in ("W", "P"):
        reasons = answers.get("notes", {}).get(axis, {})
        for item, r in answers.get(axis, {}).items():
            if r == "N/A" and not str(reasons.get(item) or "").strip():
                raise ValueError(
                    f"Explain the unavailable channel in notes.{axis}.{item}"
                )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    parser.add_argument("setting")
    parser.add_argument("answers", type=Path)
    parser.add_argument(
        "--review",
        type=Path,
        help="Directory with the original review.json and evidence",
    )
    args = parser.parse_args()
    answers = load(args.answers)
    if args.review or "review_sha256" in answers:
        review_evidence(
            args.review or args.answers.parent, answers, args.data, args.setting
        )
    print(json.dumps(score(args.data, args.setting, answers), indent=2))


if __name__ == "__main__":
    main()
