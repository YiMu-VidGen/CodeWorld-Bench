"""Secondary measures from CodeWorld-Bench, §4 and Appendices A, E and O."""

from collections import Counter

from .data import require


def completion(criteria, votes):
    """All non-opening primary events must pass. A confirmed failure dominates."""
    excluded = set(criteria.get("video_excluded", ()))
    items = [
        row["id"]
        for row in criteria["construction"]
        if criteria["roles"][row["id"]] == "primary"
        and row["id"] not in excluded
        and row.get("window") != [0, 0]
    ]
    if not items:
        return None
    labels = {"P": "P", "F": "F", "U": "U", "PASS": "P", "FAIL": "F", "UNKNOWN": "U"}
    require(
        all(votes.get(i) in labels for i in items), "missing or invalid primary event"
    )
    counts = Counter(labels[votes[i]] for i in items)
    return {
        "outcome": "F" if counts["F"] else "U" if counts["U"] else "P",
        "passes": counts["P"],
        "failures": counts["F"],
        "unresolved": counts["U"],
    }


def completion_summary(rows):
    """Equal setting weights. Old saved scores lack the event-level evidence."""
    if not all("completion" in r for r in rows):
        return None
    events = [r["completion"] for r in rows if r["completion"] is not None]
    outcomes = Counter(r["outcome"] for r in events)
    return {
        "settings": len(events),
        "all_pass": outcomes["P"],
        "any_fail": outcomes["F"],
        "unresolved": outcomes["U"],
        "pass_rate": 100 * outcomes["P"] / len(events) if events else None,
        "events": {
            k: sum(r[k] for r in events) for k in ("passes", "failures", "unresolved")
        },
    }


def synchronization(counts):
    """Sync is conditional on both timestamps being observed, unlike Timing."""
    within = counts.get("within", 0)
    both = within + counts.get("early", 0) + counts.get("late", 0)
    guide = both + counts.get("absent", 0) + counts.get("unclear", 0)
    return {
        "guide_located": guide,
        "both_located": both,
        "sync": 100 * within / both if both else None,
    }
