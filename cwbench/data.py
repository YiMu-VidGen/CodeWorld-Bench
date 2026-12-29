"""Minimal dataset interface. Only export allowlisted generator inputs."""

import hashlib
import json
import shutil
from pathlib import Path

EXAMPLES = ("SP-FB-01", "CAM-004", "UE50-046-A")
REPO = "YiMu-VidGen/CodeWorld-Bench"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "duplicate JSON keys")
    return obj


def load(file):
    return json.loads(Path(file).read_bytes(), object_pairs_hook=unique)


def save(file, obj):
    with Path(file).open("x", encoding="utf-8") as f:
        print(json.dumps(obj, ensure_ascii=False, allow_nan=False, indent=2), file=f)


def digest(path):
    with Path(path).open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


DATA_REVISION = "f25eaf6d9cb08114643fd12ee3c4357b5175961f"


INVENTORY = "evaluation/inventory.json"
MANIFEST_SHA256 = "3900293e73e98602c981cdba59c9b96e28e214235c60d988551765b46c3e5fb8"


def fetch(dest, examples=False, revision=DATA_REVISION):
    from huggingface_hub import snapshot_download

    snapshot_download(
        repo_id=REPO,
        repo_type="dataset",
        revision=revision,
        local_dir=dest,
        allow_patterns=[
            "metadata.json",
            "SHA256SUMS",
            "author_guides/*",
            "first_frames/*",
            "tasks/*",
            "coding_inputs/*",
            "evaluation/*",
        ]
        + (["examples/*"] if examples else []),
    )
    verify(dest, examples)


def _manifest(root):
    raw = (root / "SHA256SUMS").read_bytes()
    require(
        hashlib.sha256(raw).hexdigest()
        in {
            MANIFEST_SHA256,
            # Accept previously verified snapshots for offline replay.
            "f4c770d742fad8990f2b511e587b84b23d44215c7b98f20f8d1865312e6d1640",
            "958a84c43f9071d28ec1ed22da6cf085a94d8499eda126c1b6b5976ca4c99f6d",
            "b93301d198bb2958f92ac7f6fdc5af34bc4ba7929fba1c8b3825e43ac329eb52",
        },
        "Expected the pinned dataset release",
    )
    entries = (line.split("  ", 1) for line in raw.decode().splitlines())
    return {name: sha for sha, name in entries}


def inventory(root):
    """Read the event index without loading any videos or example outputs."""
    root = Path(root)
    checks = _manifest(root)
    require(INVENTORY in checks, "event index missing, run cwbench download in a new directory")
    require(digest(root / INVENTORY) == checks[INVENTORY], "changed inventory")
    return load(root / INVENTORY)


def verify(root, examples=False):
    root = Path(root)
    checks = _manifest(root)
    for name, sha in checks.items():
        if name == "metadata.json" or (examples and name.endswith("/example.json")):
            require(digest(root / name) == sha, "manifest mismatch " + name)
    meta = load(root / "metadata.json")
    require(
        len(meta["settings"]) == 49
        and len({r["scene"] for r in meta["settings"].values()}) == 48,
        "wrong dataset",
    )
    expected = dict(meta["sha256"])
    if INVENTORY in checks:
        expected[INVENTORY] = checks[INVENTORY]
    if examples:
        for name in EXAMPLES:
            rec = load(root / "examples" / name / "example.json")
            expected.update(
                {f"examples/{name}/{k}": v for k, v in rec["sha256"].items()}
            )
    for file, sha in expected.items():
        require(
            (root / file).resolve().is_relative_to(root.resolve()),
            "path outside dataset",
        )
        require(digest(root / file) == sha, f"wrong SHA-256 for {file}")
    print(f"Verified {len(expected)} payloads, manifest checksums and 49 settings")


class Setting:
    def __init__(self, root, name):
        self.root, self.name = Path(root), name
        self.meta = load(self.root / "metadata.json")
        require(name in self.meta["settings"], "unknown setting")
        self.row = self.meta["settings"][name]
        self.frames = self.row["clock"]["frames"]
        require(self.row["clock"]["fps"] == 24, "unexpected task clock")
        self.task = load(self.file("task"))
        self.opening = self.file("opening")

    def file(self, key):
        name = self.row.get(key, key)
        path = self.root / name
        require(
            path.resolve().is_relative_to(self.root.resolve())
            and digest(path) == self.meta["sha256"][name],
            f"unverified input {name}",
        )
        return path

    @property
    def criteria(self):
        return load(self.file("criteria"))


def export(case, arm, out, guide=None, template=None):
    """Write exactly one video request. Keep criteria and alternate conditions out."""
    require(arm in ("white", "texture", "direct"), "unknown rendering")
    require(arm != "direct" or guide is None, "Direct cannot have a guide")
    if template:
        require(template in case.task["prompts"], "unknown prompt template")
        if template.endswith(("_guided", "_direct")):
            require(
                template.endswith("_direct") == (arm == "direct"),
                "template/arm mismatch",
            )
        if template == "cosmos_temporal_caption":
            require(arm != "direct", "Cosmos requires a guide")
        if template.startswith("solar_"):
            require(
                (template, arm)
                in {("solar_gray", "white"), ("solar_texture", "texture")},
                "Solar template mismatch",
            )
        prompt = case.task["prompts"][template]
    else:
        prompt = case.task["video"]
        if arm != "direct":
            prompt += "\nFollow the guide's camera, object motion and event order."
    out = Path(out)
    out.mkdir(parents=True)
    (out / "prompt.txt").write_text(prompt, encoding="utf-8")
    shutil.copyfile(case.opening, out / "opening.png")
    if arm != "direct":
        shutil.copyfile(guide or case.file(arm), out / "guide.mp4")
    save(out / "clock.json", case.row["clock"])
