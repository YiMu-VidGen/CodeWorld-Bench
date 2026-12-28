"""CodeWorld-Bench command line."""

import argparse
import json
from pathlib import Path

from . import construction
from .compare import DEFAULT_SEED, compare
from .data import (
    EXAMPLES,
    Setting,
    digest,
    export,
    fetch,
    inventory,
    load,
    require,
    save,
    verify,
)
from .evidence import evidence
from .reader import observe, report
from .scoring import aggregate


def example(data, out):
    verify(data, True)
    out.mkdir(parents=True)
    scores = []
    for name in EXAMPLES:
        case = Setting(data, name)
        src = data / "examples" / name
        sample = load(src / "example.json")
        dest = out / name
        seal = evidence(
            case,
            src / "film.mp4",
            dest,
            sample["generator"],
            sample["arm"],
            src / "white.mp4",
            sample["source"],
            src / "prompt.txt",
        )
        video = report(
            case, dest, seal, load(src / "quality.json"), load(src / "votes.json")
        )
        build = construction.score(data, name, load(src / "construction.json"))
        actual = {"construction": build, "video": video}
        # The original examples predate completion and Sync. Keep the archived
        # scores immutable and check every original field, including both hashes.
        baseline = {
            "construction": {k: v for k, v in build.items() if k != "completion"},
            "video": {
                k: v
                for k, v in video.items()
                if k not in ("completion", "synchronization")
            },
        }
        require(baseline == load(src / "results.json"), "unexpected score for " + name)
        save(dest / "replayed.json", actual)
        scores.append(video)
        print(name, "key", seal, flush=True)
    result = aggregate(scores)
    save(out / "summary.json", result)
    return result


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for cmd in (
        "inventory",
        "compare",
        "download",
        "verify",
        "export",
        "prepare",
        "score",
        "example",
        "judge",
        "aggregate",
    ):
        p = sub.add_parser(cmd)
        if cmd not in ("judge", "aggregate"):
            p.add_argument("data", type=Path)
        if cmd in ("download", "verify"):
            p.add_argument("--examples", action="store_true")
        if cmd in ("export", "prepare"):
            p.add_argument("setting")
            p.add_argument("arm", choices=["direct", "white", "texture"])
            p.add_argument("--guide", type=Path)
        if cmd == "export":
            p.add_argument("--template")
        if cmd == "prepare":
            p.add_argument("film", type=Path)
            p.add_argument("--generator", required=True)
            p.add_argument("--source", help="Agent name when supplying --guide")
            p.add_argument("--prompt", type=Path)
        if cmd in ("prepare", "example", "export"):
            p.add_argument("out", type=Path)
        if cmd in ("score", "judge"):
            p.add_argument("run", type=Path)
            p.add_argument("seal", help="SHA-256 printed at preparation")
        if cmd == "score":
            p.add_argument("--quality", type=Path)
        if cmd == "judge":
            p.add_argument("--jobs", type=int, default=1, choices=range(1, 9))
            p.add_argument("--only", choices=["task", "content", "timing"])
        if cmd == "inventory":
            p.add_argument("--setting")
        if cmd == "compare":
            p.add_argument("--seed", type=int, default=DEFAULT_SEED)
            p.add_argument("--all-events", action="store_true")
        if cmd in ("aggregate", "compare"):
            p.add_argument("files", type=Path, nargs="+")
    a = ap.parse_args()
    if a.cmd == "download":
        return fetch(a.data, a.examples)
    if a.cmd == "verify":
        return verify(a.data, a.examples)
    if a.cmd == "export":
        return export(Setting(a.data, a.setting), a.arm, a.out, a.guide, a.template)
    if a.cmd == "judge":
        return observe(a.run, a.seal, a.only, a.jobs)
    if a.cmd == "prepare":
        print(
            evidence(
                Setting(a.data, a.setting),
                a.film,
                a.out,
                a.generator,
                a.arm,
                a.guide,
                a.source,
                a.prompt,
            )
        )
        return
    if a.cmd == "inventory":
        result = inventory(a.data)
        if a.setting is not None:
            require(a.setting in result["settings"], "unknown setting")
            result = result["settings"][a.setting]
    elif a.cmd == "compare":
        result = compare(
            (load(f) for f in a.files),
            inventory(a.data)["settings"],
            all_events=a.all_events,
            seed=a.seed,
        )
    elif a.cmd == "example":
        result = example(a.data, a.out)
    elif a.cmd == "aggregate":
        result = aggregate([load(f) for f in a.files])
    else:
        require(digest(a.run / "key.json") == a.seal, "changed key")
        case = Setting(a.data, load(a.run / "key.json")["setting"])
        result = report(case, a.run, a.seal, load(a.quality) if a.quality else None)
    print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
