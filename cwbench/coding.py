"""Prepare a builder workspace, replay trusted submissions and expose observed state."""

import argparse
import gzip
import json
import math
import os
import shlex
import shutil
import subprocess
import tempfile
from fractions import Fraction
from pathlib import Path

from .construction import LOOK, VERDICTS
from .data import Setting, digest, load, save

RUNTIME = Path(__file__).resolve().parent / "runtime"
TOOL = RUNTIME / "runtime_tool"


def _browser():
    return Path(os.environ.get("CWB_BROWSER_ROOT", ".browser")).resolve()


def _bundle():
    manifest = TOOL / "bundle_manifest.json"
    files = [manifest]
    for entry in load(manifest)["files"]:
        file = TOOL / entry["path"]
        if digest(file) != entry["sha256"]:
            raise ValueError(f"Frozen runtime changed: {entry['path']}")
        files.append(file)
    return files


def prepare(data, setting, out):
    """Write one public task. The builder only gets this folder."""
    case = Setting(data, setting)
    row = case.row
    root = row["coding"]
    out = Path(out)
    out.mkdir(parents=True, exist_ok=False)
    project = out / "project"
    project.mkdir()
    for name in (
        "task.txt",
        "PROXY_CONTRACT.md",
        "delivery_requirements.txt",
        "entities.json",
    ):
        src = root + "/" + name
        if name == "entities.json" and src not in case.meta["sha256"]:
            continue
        shutil.copyfile(case.file(src), project / name)
    shutil.copyfile(case.opening, project / "reference-1.png")
    for file in _bundle():
        target = project / "runtime_tool" / file.relative_to(TOOL)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(file, target)
    prompt = case.file(root + "/prompt.txt").read_text(encoding="utf-8")
    (out / "prompt.txt").write_text(
        prompt.replace("<BROWSER_RUNTIME>", shlex.quote(str(_browser()))),
        encoding="utf-8",
    )
    return {"setting": setting, "prompt": str(out / "prompt.txt"), "cwd": str(project)}


def _verify_video(path, frames):
    fields = "stream=width,height,time_base,r_frame_rate:frame=best_effort_timestamp"
    report = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_streams",
                "-show_frames",
                "-show_entries",
                fields,
                "-of",
                "json",
                str(path),
            ]
        )
    )
    (stream,) = report["streams"]
    unit = Fraction(stream["time_base"])
    times = [int(f["best_effort_timestamp"]) * unit for f in report["frames"]]
    if (stream["width"], stream["height"], stream["r_frame_rate"]) != (
        1280,
        720,
        "24/1",
    ):
        raise ValueError(f"Unexpected format in {path.name}")
    if times != [Fraction(f, 24) for f in range(frames)]:
        raise ValueError(f"Unexpected presentation times in {path.name}")
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-i",
            str(path),
            "-map",
            "0:v:0",
            "-f",
            "null",
            "-",
        ],
        check=True,
    )


def _review(case, out):
    """Exclude logs, system identifiers, source, other submissions and prior decisions."""
    row, criteria = case.row, case.criteria
    shutil.copyfile(case.opening, out / "opening.png")
    shutil.copyfile(case.file(row["coding"] + "/task.txt"), out / "task.txt")
    ids = [key for key, role in criteria["roles"].items() if role != "calibration"]
    files = [
        "task.txt",
        "opening.png",
        "trajectory.json.gz",
        "white.mp4",
        "texture.mp4",
    ]
    review = {
        "setting": case.name,
        "clock": row["clock"],
        "files": {n: digest(out / n) for n in files},
        "criteria_sha256": case.meta["sha256"][row["criteria"]],
        "items": [x for x in criteria["construction"] if x["id"] in ids],
        "verdicts": VERDICTS,
        "W": "Check world predicates on actual trajectory states, camera and geometry.",
        "P": "Check projection predicates on white.mp4, within the indicated windows.",
        "appearance": "Rate opening match, detail and aesthetics on the textured replay, 1 to 10.",
        "unknown": "Use UNKNOWN if evidence is insufficient, including untested command branches.",
        "inapplicable": "Use N/A for a missing projection channel only. Explain it in notes.P.",
        "timing": "Frame i has time i/24 seconds. Review all relevant frames, including the lead-in.",
    }
    save(out / "review.json", review)
    save(
        out / "answers-template.json",
        {
            "setting": case.name,
            "review_sha256": digest(out / "review.json"),
            "W": dict.fromkeys(ids),
            "P": dict.fromkeys(ids),
            "appearance": dict.fromkeys(LOOK),
            "notes": {"W": {}, "P": {}},
        },
    )


def _source(scene):
    if scene.is_symlink() or not (scene / "animation.js").is_file():
        raise ValueError("Scene must be a directory containing animation.js")
    sources = {}
    for path in sorted(scene.rglob("*")):
        if path.is_symlink() or not (path.is_file() or path.is_dir()):
            raise ValueError("Use regular scene files and directories only")
        if path.is_file():
            sources[path.relative_to(scene).as_posix()] = digest(path)
    return sources


def render(data, setting, scene, out, controls=None):
    """Read trusted scenes only. Playwright's loopback boundary is not an OS sandbox."""
    case = Setting(data, setting)
    row = case.row
    frames = row["clock"]["frames"]
    if row["clock"]["fps"] != 24 or not 0 < frames <= 360:
        raise ValueError("Expected a public 24 fps setting of up to 15 seconds")
    _bundle()
    browser = _browser()
    driver = browser / "node_modules/playwright/index.mjs"
    if not driver.is_file():
        raise FileNotFoundError(
            f"Install Playwright under {browser} as described in docs/coding.md"
        )
    for binary in ("node", "ffmpeg", "ffprobe"):
        if not shutil.which(binary):
            raise FileNotFoundError(f"Missing executable: {binary}")
    scene, out = Path(scene), Path(out).resolve()
    if out.is_relative_to(scene.resolve()) or out.is_relative_to(RUNTIME):
        raise ValueError("Place render outputs outside the runtime and scene")
    sources = _source(scene)
    out.mkdir(parents=True, exist_ok=False)
    env = {
        k: os.environ[k]
        for k in ("PATH", "HOME", "TMPDIR", "TEMP", "SystemRoot")
        if k in os.environ
    }
    env["PLAYWRIGHT_BROWSERS_PATH"] = str(browser / "browsers")
    args = [
        "node",
        str(RUNTIME / "guides.mjs"),
        str(scene.resolve()),
        str(out),
        str(frames),
        str(driver),
    ]
    if controls is not None:
        controls = Path(controls)
        _validate_controls(load(controls), frames)
        args.append(str(controls.resolve()))
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(args, cwd=tmp, env=env, check=True, timeout=1800)
    info = load(out / "replay.json")
    if not info["exactSeek"]:
        raise ValueError("Backward/repeated seeks changed the replay. See replay.json.")
    if sources != _source(scene):
        raise ValueError("Source changed during capture")
    for name in ("white.mp4", "texture.mp4"):
        _verify_video(out / name, frames)
    save(
        out / "receipt.json",
        {
            "setting": setting,
            "source_sha256": sources,
            "replay_sha256": digest(out / "replay.json"),
            "tool_sha256": digest(RUNTIME / "guides.mjs"),
            "runtime_sha256": digest(TOOL / "bundle_manifest.json"),
        },
    )
    _review(case, out)
    return {
        "setting": setting,
        "frames": frames,
        "nodes": info["nodes"],
        "exact_seek": True,
        "output": str(out),
        "review_sha256": digest(out / "review.json"),
    }


def _validate_controls(c, frames):
    if not isinstance(c, dict) or not isinstance(c.get("events"), list):
        raise ValueError("Supply a JSON object with an events array")
    for item in c["events"]:
        t = item.get("time") if isinstance(item, dict) else None
        if (
            type(t) not in (int, float)
            or not math.isfinite(t)
            or not 0 <= t < frames / 24
        ):
            raise ValueError("An event needs a finite time in the contracted window")


def inspect_frame(trace, frame, entity=None):
    """Expand the complete camera and node states from sparse deltas at one frame."""
    with gzip.open(trace, "rt", encoding="utf-8") as file:
        record = json.load(file)
    if not 0 <= frame < len(record["samples"]):
        raise ValueError("Frame outside the recorded window")
    states = {}
    for sample in record["samples"][: frame + 1]:
        states.update(sample["changed"])
    nodes = {}
    for i in sample["present"]:
        node = record["manifest"][i]
        if entity is None or entity in node["roles"]:
            nodes[str(i)] = {**node, **states[str(i)]}
    if not nodes:
        raise ValueError(f"No such entity at frame {frame}: {entity!r}")
    return {
        "frame": frame,
        "time": sample["t"],
        "camera": sample["camera"],
        "nodes": nodes,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="command", required=True)
    for name in ("prepare", "render"):
        sub = subs.add_parser(name)
        sub.add_argument("data", type=Path)
        sub.add_argument("setting")
        if name == "render":
            sub.add_argument(
                "scene", type=Path, help="Trusted directory containing animation.js"
            )
            sub.add_argument(
                "--controls", type=Path, help="Optional command replay JSON"
            )
        sub.add_argument("out", type=Path, help="New output directory")
    sub = subs.add_parser("inspect")
    sub.add_argument("trace", type=Path)
    sub.add_argument("frame", type=int)
    sub.add_argument("--entity")
    args = vars(parser.parse_args())
    fn = {"prepare": prepare, "render": render, "inspect": inspect_frame}[
        args.pop("command")
    ]
    print(json.dumps(fn(**args), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
