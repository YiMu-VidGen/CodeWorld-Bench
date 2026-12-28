"""Isolated native, TensorFlow and PyTorch workers for cwbench.quality."""

import ast
import hashlib
import io
import json
import math
import random
import re
import statistics
import subprocess
import sys
from contextlib import redirect_stdout
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

import numpy as np

BRISQUE = {
    "brisque_model_live.yml": "4c44c7eec9e5139830c0bb0e4a044c9cd351ba5bbc9e3798beca3243e2782ff4",
    "brisque_range_live.yml": "a18427f4f7ad087524bd0d63389649a3899b51ca6d44a4d5f8d8171f1f914a9c",
}
MUSIQ = {
    "saved_model.pb": "d273b8cfaf9dd601fc3988468e7a42091c4dc3af7077e082a31d9fbff868157a",
    "variables/variables.data-00000-of-00001": "39943618e43e40617b9816f3e319cac2300f258fac632be96ca5de096d661aa3",
    "variables/variables.index": "1a6371f6096ad26dd6ae262deeb1395e2aa31357835a5455dec7b6d6385e9578",
}
DOVER_COMMIT = "f1ddc96215bc7fbcf8f315c65d47905f339c3419"
DOVER_WEIGHT = "7997cac660573daf54bd489cfc4d5d067ebd8bb32e68015e6ca155ae64972b9e"


def verify(path, expected):
    with path.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != expected:
            raise ValueError(f"Unexpected checkpoint digest for {path.name}")


def central_frames(times, duration):
    bins = math.ceil(duration)
    centers = (np.arange(bins) + 0.5) * duration / bins
    return np.abs(times[:, None] - centers).argmin(axis=0).tolist()


def decode(video, ids, width, height, scale=False):
    pixels = "rgb24" if scale else "bgr24"
    filters = "select=" + "+".join(f"eq(n\\,{i})" for i in ids)
    if scale:
        filters += f",scale={width}:{height}:flags=area"
    raw = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-threads",
            "2",
            "-i",
            video,
            "-map",
            "0:v:0",
            "-filter_threads",
            "1",
            "-vf",
            filters,
            "-fps_mode",
            "passthrough",
            "-frames:v",
            str(len(ids)),
            "-pix_fmt",
            pixels,
            "-f",
            "rawvideo",
            "-",
        ]
    )
    return np.frombuffer(raw, dtype=np.uint8).reshape(len(ids), height, width, 3)


def pair_error(a, b):
    import cv2

    def flow(x, y):
        return cv2.calcOpticalFlowFarneback(x, y, None, 0.5, 4, 19, 4, 7, 1.5, 0)

    gray_a, gray_b = [cv2.cvtColor(im, cv2.COLOR_RGB2GRAY) for im in (a, b)]
    fw, bw = flow(gray_a, gray_b), flow(gray_b, gray_a)
    h, w = gray_a.shape
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    x, y = xx + fw[:, :, 0], yy + fw[:, :, 1]
    back = cv2.remap(bw, x, y, cv2.INTER_LINEAR)
    cycle = ((fw + back) ** 2).sum(axis=2)
    visible = (
        (x >= 0)
        & (y >= 0)
        & (x < w - 1)
        & (y < h - 1)
        & (cycle <= 0.5 + 0.01 * ((fw**2 + back**2).sum(axis=2)))
    )
    if visible.mean() < 0.5:
        return None
    warped = cv2.remap(b.astype(np.float32), x, y, cv2.INTER_LINEAR)
    error = ((warped - a) ** 2).mean(axis=2) / (255.0**2)
    return round(float(1000 * error[visible].mean()), 6)


def native(request, video, clock):
    import cv2

    cv2.setNumThreads(1)
    weights = Path(request["brisque_dir"])
    for name, checksum in BRISQUE.items():
        verify(weights / name, checksum)
    duration = clock["ticks"] / 24
    times = np.asarray(clock["pts"]) * float(Fraction(clock["time_base"]))
    ids = central_frames(times, duration)
    model = cv2.quality.QualityBRISQUE_create(*(str(weights / f) for f in BRISQUE))
    frames = decode(video, ids, clock["width"], clock["height"])
    values = [round(float(model.compute(frame)[0]), 5) for frame in frames]

    graph = (
        f"setpts=PTS-STARTPTS,trim=end={duration},"
        r"select=isnan(prev_selected_t)+gte(t-prev_selected_t\,0.2499),"
        "blurdetect,metadata=print"
    )
    log = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-nostats",
            "-threads",
            "2",
            "-i",
            video,
            "-an",
            "-vf",
            graph,
            "-f",
            "null",
            "-",
        ],
        text=True,
        capture_output=True,
        check=True,
    ).stderr
    readings = [float(m) for m in re.findall(r"lavfi\.blur=(\S+)", log)]
    valid = [v for v in readings if math.isfinite(v)]
    if not valid:
        raise ValueError("No valid blur observations")

    midpoints = (times[:-1] + times[1:]) / 2
    pairs = [
        int(np.argmin(abs(midpoints - (k + 0.5) * duration / 16))) for k in range(16)
    ]
    if len(set(pairs)) != 16:
        raise ValueError("Insufficient unique adjacent frame pairs")
    wanted = sorted(set(pairs) | {k + 1 for k in pairs})
    images = dict(zip(wanted, decode(video, wanted, 320, 180, scale=True), strict=True))
    errors = [pair_error(images[k], images[k + 1]) for k in pairs]
    good = [v for v in errors if v is not None]
    if len(good) < 12 or any(
        all(v is None for v in errors[k : k + 4]) for k in range(0, 16, 4)
    ):
        raise ValueError("Insufficient motion coverage for a residual score")
    return dict(
        brisque=round(float(np.mean(values)), 4),
        blur=round(statistics.mean(valid), 4),
        residual=round(float(np.mean(good)), 6),
    )


def musiq(request, video, clock):
    import tensorflow as tf
    from PIL import Image

    model = Path(request["musiq_model"])
    for name, checksum in MUSIQ.items():
        verify(model / name, checksum)
    predict = tf.saved_model.load(str(model)).signatures["serving_default"]
    times = np.arange(len(clock["pts"])) * (1.0 / clock["fps"])
    ids = central_frames(times, clock["ticks"] / 24)
    height = round(512 * clock["height"] / clock["width"])
    values = []
    for image in decode(video, ids, 512, height, scale=True):
        with io.BytesIO() as stream:
            Image.fromarray(image).save(stream, format="PNG", compress_level=1)
            (prediction,) = predict(tf.constant(stream.getvalue())).values()
        values.append(float(prediction.numpy().item()))
    return {"musiq": statistics.mean(values)}


def dover(request, video, clock):
    import av
    import torch
    import torchvision
    import yaml

    repo, checkpoint = Path(request["dover_repo"]), Path(request["dover_checkpoint"])

    def git(*args):
        return subprocess.check_output(
            ["git", "-C", str(repo), *args], text=True
        ).strip()

    verify(checkpoint, DOVER_WEIGHT)
    if git("rev-parse", "HEAD") != DOVER_COMMIT or git(
        "status", "--porcelain", "-uall"
    ):
        raise ValueError(f"Expected a clean DOVER checkout at {DOVER_COMMIT}")
    torch.set_num_threads(2)
    torch.set_num_interop_threads(1)
    sys.path.insert(0, str(repo / "dover"))
    from models import evaluator

    # Load the official sampling functions without importing optional decoders.
    source = repo / "dover/datasets/dover_datasets.py"
    tree = ast.parse(source.read_text())
    tree.body = [
        node
        for node in tree.body
        if isinstance(node, (ast.FunctionDef, ast.ClassDef))
        and (node.name.startswith("get_") or node.name == "UnifiedFrameSampler")
    ]
    scope = dict(
        np=np, torch=torch, torchvision=torchvision, random=random, lru_cache=lru_cache
    )
    exec(compile(tree, str(source), "exec"), scope)
    sampler = scope["UnifiedFrameSampler"]
    config = yaml.safe_load((repo / "dover.yml").read_text())
    spec = config["data"]["val-l1080p"]["args"]["sample_types"]
    if list(spec) != ["technical", "aesthetic"]:
        raise ValueError("Unexpected DOVER++ branch order")
    # The full checkpoint supplies every parameter. Suppress the ImageNet fetch.
    constructor = evaluator.convnext_3d_tiny
    evaluator.convnext_3d_tiny = lambda pretrained: constructor(pretrained=False)
    model = evaluator.DOVER(**config["model"]["args"])
    with torch.serialization.safe_globals(
        [
            (np._core.multiarray.scalar, "numpy.core.multiarray.scalar"),
            np.dtype,
            np.dtypes.Float64DType,
            np.dtypes.Float32DType,
        ]
    ):
        state = torch.load(checkpoint, map_location="cpu", weights_only=True)[
            "state_dict"
        ]
    model.load_state_dict(state, strict=True)
    del state
    model.eval().to(request["device"])

    seed = int(
        hashlib.sha256(("cw-r08-dover-v1/" + request["setting"]).encode()).hexdigest()[
            :8
        ],
        16,
    )
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    count = len(clock["pts"])
    ids = {}
    for name, cfg in spec.items():
        if "t_frag" in cfg:
            select = sampler(
                cfg["clip_len"] // cfg["t_frag"],
                cfg["t_frag"],
                cfg["frame_interval"],
                cfg["num_clips"],
            )
        else:
            select = sampler(cfg["clip_len"], cfg["num_clips"], cfg["frame_interval"])
        ids[name] = select(count, False).tolist()

    wanted = set(ids["technical"] + ids["aesthetic"])
    images = {}
    with av.open(video) as container:
        container.streams.video[0].thread_count = 2
        for i, frame in enumerate(container.decode(video=0)):
            if abs(frame.pts * frame.time_base - Fraction(i, clock["fps"])) >= Fraction(
                1, 10000
            ):
                raise ValueError("Unexpected PyAV timestamp")
            if i in wanted:
                images[i] = torch.from_numpy(frame.to_ndarray(format="rgb24"))
            if i + 1 == count:
                break
    if images.keys() != wanted:
        raise ValueError("Incomplete DOVER++ sample")
    mean = torch.FloatTensor([123.675, 116.28, 103.53])
    std = torch.FloatTensor([58.395, 57.12, 57.375])
    views = {}
    for name, cfg in spec.items():
        clip = torch.stack([images[i] for i in ids[name]], 0).permute(3, 0, 1, 2)
        v = scope["get_single_view"](clip, name, **cfg)
        views[name] = (
            ((v.permute(1, 2, 3, 0) - mean) / std)
            .permute(3, 0, 1, 2)
            .reshape(v.shape[0], cfg["num_clips"], -1, *v.shape[2:])
            .transpose(0, 1)
            .contiguous()
            .to(request["device"])
        )
    with torch.inference_mode():
        return {
            key: value.mean().item()
            for key, value in zip(views, model(views), strict=True)
        }


if __name__ == "__main__":
    payload = json.load(sys.stdin)
    branch = {"native": native, "musiq": musiq, "dover": dover}[sys.argv[1]]
    with redirect_stdout(sys.stderr):
        result = branch(payload, payload["video"], payload["clock"])
    print(json.dumps(result, allow_nan=False))
