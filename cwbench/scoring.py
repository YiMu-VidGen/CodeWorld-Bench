"""Task is averaged across settings. Fidelity pools eligible checks and transitions."""

from collections import Counter
from statistics import mean

from .data import load, require
from .events import completion, completion_summary, synchronization
from .quality import score_quality


def task(case, votes):
    criteria = case.criteria
    require(
        set(votes) == {r["id"] for r in criteria["reader_items"]}, "wrong task roster"
    )
    require(all(v in ("P", "F", "U") for v in votes.values()), "bad Task verdict")
    w = {
        k: 1 if k == "C01" else 2 for k in votes if k not in criteria["video_excluded"]
    }
    total = sum(w.values())
    p, u = (sum(v for i, v in w.items() if votes[i] == k) for k in ("P", "U"))
    return dict(
        score=100 * (p + 0.5 * u) / total,
        low=100 * p / total,
        high=100 * (p + u) / total,
        coverage=100 * (total - u) / total,
    )


def collapse(parts):
    require(
        isinstance(parts, list)
        and parts
        and all(
            isinstance(v, str) and (v == "NN" or len(v) == 2 and set(v) <= set("PFU"))
            for v in parts
        ),
        "bad segment",
    )
    labels = {next(c for c in "FUPN" if c in v) for v in parts}
    return labels.pop() if len(labels) == 1 else "U"


def event(guide, film, fps, ticks):
    for frame, rate in ((guide, 24), (film, fps)):
        require(
            frame in ("A", "U")
            or (type(frame) is int and 0 <= frame and frame * 24 < ticks * rate),
            "invalid event frame",
        )
    if guide in ("A", "U"):
        return "excluded"
    if film == "A":
        return "absent"
    if film == "U":
        return "unclear"
    delta = film * (120 // fps) - guide * 5
    return "early" if delta < -10 else "late" if delta > 10 else "within"


def fidelity(c, t):
    n = sum(c[k] for k in "PFU")
    m = sum(t[k] for k in ("within", "early", "late", "absent", "unclear"))
    a = 100 * (c["P"] + c["U"] * 0.5) / n if n else None
    b = 100 * (t["within"] + t["unclear"] * 0.5) / m if m else None
    return dict(
        content=a,
        timing=b,
        score=(a + b) / 2 if n and m else None,
        content_counts=dict(c),
        timing_counts=dict(t),
    )


def score(case, arm, fps, answers, raw=None):
    require(
        arm in ("white", "texture", "direct") and fps in (24, 30), "invalid arm or rate"
    )
    required = {"task"} if arm == "direct" else {"task", "segments", "events"}
    require(set(answers) == required, "incomplete or unexpected measures")
    result = dict(
        setting=case.name,
        arm=arm,
        task=task(case, answers["task"]),
        completion=completion(case.criteria, answers["task"]),
        fidelity=None,
        quality=None,
    )
    if arm != "direct":
        parts = answers["segments"]
        expected = Counter(
            r["item"]
            for r in load(case.file("evaluation/content.json"))[f"{case.name}@{fps}"]
        )
        require(
            {k: len(v) for k, v in parts.items()} == dict(expected),
            "wrong segment roster",
        )
        c = Counter(collapse(v) for v in parts.values())
        events = answers["events"]
        require(
            set(events)
            == {
                r["id"]
                for r in load(case.file("evaluation/timing.json"))["registry"][
                    case.name
                ]
            },
            "wrong timing roster",
        )
        t = Counter(event(g, f, fps, case.frames) for g, f in events.values())
        result["fidelity"] = fidelity(c, t)
        result["synchronization"] = synchronization(t)
    if raw is not None:
        result["quality"] = score_quality(
            raw, load(case.file("evaluation/anchors.json"))
        )
    return result


def aggregate(results):
    require(
        results and len({r["setting"] for r in results}) == len(results),
        "empty or duplicate settings",
    )
    first = results[0]
    for k in ("generator", "source", "arm"):
        require(all(r[k] == first[k] for r in results), "compare a single " + k)
    report = {k: first[k] for k in ("generator", "source", "arm")}
    report.update(
        settings=len(results),
        completion=completion_summary(results),
        total=49,
        task={
            k: mean(r["task"][k] for r in results)
            for k in ("score", "low", "high", "coverage")
        },
        fidelity=None,
        quality=None,
        overall=None,
    )
    if first["arm"] != "direct":
        counts = [
            sum((Counter(r["fidelity"][k]) for r in results), Counter())
            for k in ("content_counts", "timing_counts")
        ]
        report["fidelity"] = fidelity(*counts)
        report["synchronization"] = synchronization(counts[1])
    if all(r["quality"] is not None for r in results):
        report["quality"] = mean(r["quality"] for r in results)
        if (
            first["source"] == "author"
            and first["arm"] == "white"
            and report["fidelity"]["score"] is not None
        ):
            report["overall"] = (
                0.7 * report["task"]["score"]
                + 0.2 * report["fidelity"]["score"]
                + 0.1 * report["quality"]
            )
    return report
