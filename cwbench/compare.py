"""Paired Task gains. All observations must belong to one matched panel."""

from collections import defaultdict
from statistics import mean
from string import hexdigits

from .data import require

DEFAULT_SEED = 20261213


def _interval(groups, seed, draws):
    """Resample scenes, retaining the multiplicity of settings in each draw."""
    require(type(draws) is int and draws > 0, "expected positive bootstrap draws")
    if len(groups) < 2:
        return None
    import numpy as np

    # Reference bootstrap. One multinomial count for each distinct scene,
    # shared by both access requests and all paired systems in the draw.
    clusters = np.array([(sum(groups[k]), len(groups[k])) for k in sorted(groups)])
    size = len(clusters)
    counts = np.random.default_rng(seed).multinomial(
        size, np.full(size, 1 / size), draws
    )
    totals, weights = (counts @ clusters).T
    return np.quantile(totals / weights, [0.025, 0.975]).tolist()


def compare(rows, settings, *, all_events=False, seed=DEFAULT_SEED, draws=10_000):
    """Compare exactly one agent rendering with Direct for each generator.

    A source identifies one program per setting. Require the same
    sources and guide hashes across generators, even when the available agents
    vary by setting. A partial panel is disclosed, never filled with zeros.
    """
    require(type(seed) is int and seed >= 0, "expected a nonnegative seed")
    direct, guided = {}, defaultdict(dict)
    generators, cases, arms = set(), set(), set()
    guides = {}
    eligible = (
        {s for s, spec in settings.items() if spec.get("primary_events")}
        if all_events
        else set(settings)
    )
    for row in rows:
        s, g = row["setting"], row["generator"]
        arm, source = row["arm"], row["source"]
        require(s in settings and isinstance(g, str) and g.strip(), "invalid row")
        if s not in eligible:
            continue
        if all_events:
            completion = row.get("completion") or {}
            outcome = completion.get("outcome")
            require(outcome in ("P", "F", "U"), "missing event assessment")
            value = 100 if outcome == "P" else 0
        else:
            value = row["task"]["score"]
        require(type(value) in (int, float) and 0 <= value <= 100, "invalid Task")
        key = (g, s)
        if arm == "direct":
            require(source == "none" and not row["guide_sha256"], "invalid Direct")
            require(key not in direct, "duplicate Direct")
            direct[key] = value
        else:
            require(arm in ("white", "texture"), "invalid rendering")
            require(
                isinstance(source, str)
                and source.strip() not in ("", "none", "author"),
                "expected an agent guide",
            )
            require(source not in guided[key], "duplicate agent")
            sha = row["guide_sha256"]
            require(
                isinstance(sha, str) and len(sha) == 64 and set(sha) <= set(hexdigits),
                "invalid guide hash",
            )
            require(guides.setdefault((s, source), sha) == sha, "guide mismatch")
            guided[key][source] = value
            arms.add(arm)
        generators.add(g)
        cases.add(s)
    require(len(arms) == 1, "supply one agent rendering and its Direct baselines")
    generators = sorted(generators)
    cases = sorted(cases)
    require(
        direct.keys() == guided.keys() and len(direct) == len(cases) * len(generators),
        "unpaired settings or missing generator",
    )
    for s in cases:
        expected = guided[generators[0], s].keys()
        require(
            all(guided[g, s].keys() == expected for g in generators), "agent mismatch"
        )

    # Pair within generator and setting before averaging generators.
    by_generator = {}
    by_scene = defaultdict(list)
    for g in generators:
        d = mean(direct[g, s] for s in cases)
        a = mean(mean(guided[g, s].values()) for s in cases)
        by_generator[g] = {"direct": d, "guided": a, "gain": a - d}
    for s in cases:
        value = mean(mean(guided[g, s].values()) - direct[g, s] for g in generators)
        by_scene[settings[s]["scene"]].append(value)
    return {
        "metric": "all_event_pass_rate" if all_events else "task",
        "arm": arms.pop(),
        "settings": len(cases),
        "total_settings": len(eligible),
        "scenes": len(by_scene),
        "programs": len(guides),
        "by_generator": by_generator,
        "mean": {
            k: mean(row[k] for row in by_generator.values())
            for k in ("direct", "guided", "gain")
        },
        "gain_ci95": _interval(by_scene, seed, draws),
        "scene_bootstrap": {"seed": seed, "draws": draws}
        if len(by_scene) > 1
        else None,
    }
