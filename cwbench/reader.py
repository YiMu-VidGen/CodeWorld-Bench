"""Run independent, stateless visual readings or validate externally supplied answers."""

import base64
import hashlib
import http.client
import json
import math
import os
import secrets
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .data import digest, load, require, save, unique
from .evidence import checked_key
from .scoring import score

HOST = "yibuapi.com"
PATH = "/v1/chat/completions"
MODEL = "gpt-6.2-astra"


def obj(properties):
    return dict(
        type="object",
        properties=properties,
        required=list(properties),
        additionalProperties=False,
    )


def schema(kind, template):
    string = dict(type="string")
    if kind == "task":
        row = obj(
            dict(
                verdict=dict(type="string", enum=["P", "F", "U"]),
                time=dict(type=["number", "null"]),
                reason=string,
            )
        )
    elif kind == "timing":
        row = obj(
            dict(
                status=dict(type="string", enum=["found", "absent", "unclear"]),
                frame=dict(type="integer"),
                before=dict(type="integer"),
                evidence=string,
            )
        )
    else:
        point = dict(type="number", enum=[0, 0.5, 1])
        frames = dict(type="array", items=dict(type="integer"))
        return obj(
            dict(
                applicable=dict(type="boolean"),
                presence=point,
                order=point,
                timing=point,
                guide_observation=string,
                film_observation=string,
                guide_frames=frames,
                film_frames=frames,
                comparison=string,
                uncertainty=string,
            )
        )
    return obj({k: row for k in template})


def parse(kind, data, template, duration, n, shown=None):
    require(
        isinstance(data, dict) and data.keys() == template.keys(), "unexpected fields"
    )

    def text(v):
        return isinstance(v, str) and bool(v.strip())

    if kind == "task":
        for k, v in data.items():
            require(
                v.keys() == template[k].keys()
                and v["verdict"] in ("P", "F", "U")
                and text(v["reason"]),
                "invalid task observation",
            )
            t = v["time"]
            require(
                t is None or type(t) in (float, int) and 0 <= t <= duration + 0.0005,
                "invalid evidence time",
            )
        return {k: v["verdict"] for k, v in data.items()}
    if kind == "content":
        require(
            type(data["applicable"]) is bool and text(data["comparison"]),
            "missing visual comparison",
        )
        for key in ("presence", "order", "timing"):
            require(
                type(data[key]) in (float, int) and data[key] in (0, 0.5, 1),
                "invalid agreement",
            )
        for label, limit in (("film", n), ("guide", round(duration * 24))):
            require(
                text(data[label + "_observation"])
                and isinstance(data[label + "_frames"], list)
                and all(
                    type(i) is int and 0 <= i < limit for i in data[label + "_frames"]
                ),
                "invalid frame evidence",
            )
            if shown is not None:
                ids = set(data[label + "_frames"])
                require(ids <= shown[label], "frame outside presented segment")
                if data["applicable"]:
                    require(
                        len(ids) >= min(2, len(shown[label])),
                        "insufficient evidence frames",
                    )
        if not data["applicable"]:
            require(
                all(data[k] == 0 for k in ("presence", "order", "timing"))
                and text(data["uncertainty"]),
                "inapplicable needs a reason",
            )
            return "NN"
        return "".join(
            {0: "F", 0.5: "U", 1: "P"}[data[k]] for k in ("presence", "order")
        )
    out = {}
    for k, v in data.items():
        require(
            v.keys() == template[k].keys()
            and text(v["evidence"])
            and type(v["frame"]) is int
            and type(v["before"]) is int,
            "invalid event observation",
        )
        if v["status"] == "found":
            require(
                0 <= v["frame"] < n and v["before"] == v["frame"] - 1,
                "invalid transition",
            )
            out[k] = v["frame"]
        else:
            require(
                v["status"] in ("absent", "unclear")
                and v["before"] == v["frame"] == -1,
                "invalid event",
            )
            out[k] = "A" if v["status"] == "absent" else "U"
    return out


def body(folder, kind):
    r = load(folder / "request.json")
    template = load(folder / "answer-template.json")
    content = [dict(type="text", text=r["text"])]
    for name in r["images"]:
        require(
            Path(name).name == name and name.endswith(".jpg"), "invalid packet path"
        )
        image = base64.b64encode((folder / name).read_bytes()).decode()
        content.append(
            dict(
                type="image_url",
                image_url=dict(url="data:image/jpeg;base64," + image, detail="high"),
            )
        )
    return dict(
        model=MODEL,
        temperature=0,
        reasoning_effort="low",
        max_tokens=3000,
        messages=[
            dict(role="system", content=r["system"]),
            dict(role="user", content=content),
        ],
        response_format=dict(
            type="json_schema",
            json_schema=dict(
                strict=True, name="reading", schema=schema(kind, template)
            ),
        ),
    )


def observe(root, seal, only=None, workers=1):
    """One call per unattempted packet. A failed attempt is never silently resubmitted."""
    key = checked_key(root, seal)
    token = os.environ["YIBU_API_KEY"]
    logs = root / "receipts"
    logs.mkdir(exist_ok=True)
    jobs = list(key["packets"].items())
    secrets.SystemRandom().shuffle(jobs)

    def send(job):
        code, rec = job
        kind = rec["kind"]
        target = root / "answers" / (code + ".json")
        if (only and kind != only) or target.exists():
            return
        if (logs / (code + ".intent.json")).exists():
            return code
        data = json.dumps(
            body(root / "blind" / code, kind), ensure_ascii=False
        ).encode()
        attempt = dict(
            provider="Yibu",
            endpoint="https://" + HOST + PATH,
            auth_source="YIBU_API_KEY",
            requested_model=MODEL,
            temperature=0,
            kind=kind,
            request_sha256=hashlib.sha256(data).hexdigest(),
            started=time.time(),
        )
        save(logs / (code + ".intent.json"), attempt)
        con = http.client.HTTPSConnection(HOST, timeout=210)
        # Large visual submissions can take longer to evaluate than to upload.
        phase = "upload"
        request_id = None
        try:
            con.request(
                "POST",
                PATH,
                data,
                {
                    "Authorization": "Bearer " + token,
                    "Content-Type": "application/json",
                },
            )
            phase = "headers"
            con.sock.settimeout(840)
            response = con.getresponse()
            request_id = (
                response.getheader("x-request-id")
                or response.getheader("x-oneapi-request-id")
                or response.getheader("x-new-api-request-id")
            )
            phase = "body"
            raw = response.read()
        except (OSError, http.client.HTTPException) as exc:
            save(
                logs / (code + ".error.json"),
                dict(
                    status="UNKNOWN",
                    phase=phase,
                    error=type(exc).__name__,
                    server_request_id=request_id,
                    finished=time.time(),
                ),
            )
            raise RuntimeError(
                f"Unknown reader outcome for {code}. Review the receipt before any new attempt."
            ) from exc
        finally:
            con.close()
        if response.status != 200:
            save(
                logs / (code + ".error.json"),
                dict(
                    status=response.status,
                    server_request_id=request_id,
                    response_sha256=hashlib.sha256(raw).hexdigest(),
                ),
            )
            raise RuntimeError(
                f"Reader returned HTTP {response.status}. Inspect local receipts before another attempt."
            )
        payload = json.loads(raw)
        attempt.update(
            status=response.status,
            server_request_id=request_id,
            returned_model=payload.get("model"),
            response_id=payload.get("id"),
            usage=payload.get("usage"),
            finished=time.time(),
            response_sha256=hashlib.sha256(raw).hexdigest(),
        )
        save(logs / (code + ".response.json"), attempt)
        require(attempt["returned_model"] == MODEL, "unexpected reader model")
        result = payload["choices"][0]["message"]["content"]
        (logs / (code + ".reading.txt")).write_text(result, encoding="utf8")
        answer = json.loads(result, object_pairs_hook=unique)
        save(target, answer)
        print(code, kind, attempt["returned_model"], flush=True)

    require(1 <= workers <= 8, "use between 1 and 8 workers")
    with ThreadPoolExecutor(max_workers=workers) as pool:
        pending = [code for code in pool.map(send, jobs) if code]
    require(
        not pending,
        "Previous attempt without an answer. Check receipts for: " + ", ".join(pending),
    )


def collect(case, root, key):
    fps = key["schedule"]["fps"]
    count = math.ceil(case.frames * fps / 24)
    windows = (
        {
            (r["item"], r["part"]): {
                side: {i for group in r[k] for i in group}
                for side, k in (("film", "strips"), ("guide", "guide"))
            }
            for r in load(case.file("evaluation/content.json"))[f"{case.name}@{fps}"]
        }
        if key["arm"] != "direct"
        else {}
    )
    segments = defaultdict(dict)
    timing = {}
    answers = {}
    require(
        {p.name for p in (root / "answers").iterdir()}
        == {t + ".json" for t in key["packets"]},
        "unexpected or missing answers",
    )
    for code, rec in key["packets"].items():
        kind = rec["kind"]
        t = load(root / "blind" / code / "answer-template.json")
        v = parse(
            kind,
            load(root / "answers" / (code + ".json")),
            t,
            case.frames / 24,
            case.frames if rec.get("stream") == "guide" else count,
            windows[rec["item"], rec["part"]] if kind == "content" else None,
        )
        if kind == "task":
            answers["task"] = v
        elif kind == "content":
            segments[rec["item"]][rec["part"]] = v
        else:
            timing[rec["stream"]] = v
    if key["arm"] != "direct":
        answers["segments"] = {
            k: [v[i] for i in range(1, len(v) + 1)] for k, v in segments.items()
        }
        answers["events"] = {
            k: [v, timing["film"][k]] for k, v in timing["guide"].items()
        }
    return answers


def report(case, root, seal, quality=None, recorded=None):
    key = checked_key(root, seal)
    require(
        key["setting"] == case.name
        and key["metadata_sha256"] == digest(case.root / "metadata.json"),
        "dataset changed",
    )
    fps = key["schedule"]["fps"]
    if quality is not None:
        require(
            (
                quality["setting"],
                quality["ticks"],
                quality["fps"],
                quality["film_sha256"],
            )
            == (case.name, case.frames, fps, key["film_sha256"]),
            "wrong quality measurement",
        )
    votes = recorded if recorded is not None else collect(case, root, key)
    res = score(
        case, key["arm"], fps, votes, quality["raw"] if quality is not None else None
    )
    res.update(
        {k: key[k] for k in ("source", "generator", "film_sha256", "guide_sha256")}
    )
    return res
