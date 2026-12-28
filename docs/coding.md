# Construction track

A builder receives one request, its opening and the supplied Three.js tool. A separate evaluator replays the submitted scene and checks what happened in the program (W), what was visible in the untextured guide (P) and the appearance of the rendered scene. Scores for final generated videos use separate inputs and criteria.

## Install and try a scene

Run the commands at the repository root. Set `DATA` to the local dataset directory downloaded **with examples**. Install Python 3.11+, Node.js 20+, npm, FFmpeg with libx264, and ffprobe. Keep the browser installation outside submissions.

```sh
export DATA="$PWD/data"
export CWB_BROWSER_ROOT="$PWD/.browser"
npm install --ignore-scripts --no-audit --no-fund --prefix "$CWB_BROWSER_ROOT" playwright@1.62.1
PLAYWRIGHT_BROWSERS_PATH="$CWB_BROWSER_ROOT/browsers" \
  "$CWB_BROWSER_ROOT/node_modules/.bin/playwright" install chromium --only-shell

python -m cwbench.coding prepare "$DATA" SP-FB-01 work/builder
python -m cwbench.coding render "$DATA" SP-FB-01 \
  "$DATA/examples/SP-FB-01/scene" work/replay
python -m cwbench.coding inspect work/replay/trajectory.json.gz 48 --entity ball
python -m cwbench.construction "$DATA" SP-FB-01 \
  "$DATA/examples/SP-FB-01/construction.json"
```

The first two commands require fresh output directories. The last command recomputes the published example from its stored decisions, independently of the local replay. For the other examples use `CAM-004` and `UE50-046-A`, choose fresh outputs and omit the football-specific entity selector. The original sample media need not be byte-identical on other graphics backends. The tested setup used macOS, Node 24, Chromium 151 and Metal. Linux uses SwiftShader and requires Chromium's system libraries.

## Submit a new scene

1. Give the builder only `work/builder/prompt.txt` and `work/builder/project/`. Use the latter as the working directory. The prompt references the local browser path. For another machine, prepare on that machine or set `CWB_BROWSER_ROOT` to its browser installation. The [runtime contract](../cwbench/runtime/runtime_tool/CONTRACT.md) defines `createAnimation`, absolute seeking and the entity registry.
2. Record the builder configuration, budget and attempt number. Keep the original submission. Pass a clean directory containing `animation.js` and its local dependencies to `render` in place of the example scene. Never use a runtime supplied by the candidate.
3. Use an isolated environment without credentials or unrelated mounts for untrusted submissions. The loopback server, local asset policy and browser request filters provide no OS-level isolation. The evaluator launches Node, Chromium and FFmpeg locally. No model service runs here.

## Review evidence independently

`render` captures both guides at 1280 × 720 and 24 fps from each seek. The untextured pass (`white`) removes most surface texture and retains semantic signals such as illuminated indicators. The renderer restores the original materials after capture. The tool checks backward and repeated seeks at the first, middle and last frames, verifies every presentation time, and decodes both videos. A failed replay leaves partial output for diagnosis. Exclude failed runs from semantic scoring and report their count separately.

For a new submission, give an independent W/P reviewer a randomly named folder containing only `review.json`, `answers-template.json` and the five files listed in `review.json.files`. Check for identifying labels or overlays before claiming blinding. Keep candidate identity, source, receipts, other runs, downstream video and past decisions out of that folder. Record the review digest printed by the evaluator separately. Collect W/P and the separate appearance ratings in one returned template. Preserve the supplied digest and setting.

- **W**. Use the task, opening and the `world` predicate for each item. Inspect the trajectory at the specified times, including frames before and after transitions. Confirm object identity, transforms, contact geometry and camera movement from observable state. Entity labels are hints. Require evidence from real geometry.
- **P**. Apply the `proxy` predicate to the actual untextured guide at the specified times. Review visibility at the original camera. An occluded action cannot be inferred just because it occurred in W.
- **Appearance**. Have a separate reader compare the textured replay with the opening. As in Appendix C, show three consecutive frames every half second (0–2, 12–14, … at 24 Hz). Withhold the task, source, program and W/P decisions from this reader. Rate scene match (`sceneFidelity`), geometric and material detail (`sceneDetail`) and visual appeal (`sceneAesthetics`) separately on integer scales from 1 to 10.
- **Decisions**. Use `PASS` for demonstrated compliance, `FAIL` for demonstrated contradiction and `UNKNOWN` for insufficient evidence. Use `N/A` only for an inapplicable projection channel. Explain it under `notes.P` keyed by item ID. Record supporting frames, entities and reasons under `notes.W` and `notes.P`. Report reviewer method, model settings if applicable and deviations from the reference protocol.

The compressed trajectory contains a node manifest and a sample for each frame. Frame `i` is at `i/24` seconds. Each sample records camera and projection matrices, present node IDs, and changed node states. The `inspect` command restores sparse updates. Matrices use Three.js column-major order. World translations are elements 12–14. Local bounding boxes alone cannot establish exact skinned contacts. Ordinary replay cannot prove behavior under different commands. Some fast contacts in the report required a validated 480 Hz replay. Use `UNKNOWN` where the standard 24 Hz evidence is insufficient.

For command-driven tasks the optional `--controls controls.json` argument accepts a JSON object with an `events` array following the task's public command format. Each event needs a time in seconds. Use `{"events":[]}` for an empty command history. The optional `plateMotor` array uses frame indices for the plate task. Each replay uses the same source with a fresh output directory. Review each required intervention together with the default evidence, retain its digest and report the tested commands. Private intervention suites, sub-frame checks and hidden reference states are outside this package. Mark dependent items unresolved when those observations are missing.

## Score a returned packet

```sh
python -m cwbench.construction "$DATA" SP-FB-01 answers.json --review work/replay
```

Compare the original review digest with the returned digest. The command verifies the packet binding, criterion identity, file hashes and decision coverage. These checks cannot establish the accuracy or independence of an external reader. Keep the review directory intact.

W and P use equal weights for camera and primary items. Calibration items are excluded. Seven predefined projection checks are uniformly unresolved. The midpoint awards 100, 0 and 50 for pass, fail and unresolved. The bounds give unresolved observations zero or full credit. Coverage is the percentage of applicable checks resolved. Appearance maps the mean rating to `100 × (mean − 1) / 9`. Construction combines 50% W, 30% P and 20% appearance. To summarize a configuration, pass the per-setting results to `cwbench.construction.aggregate`. This weights each observed setting equally. Disclose partial coverage and any retries.

The `completion` field checks whether all primary events after the opening passed in W. It is separate from the weighted score. A setting without eligible events has a null result. [See the event definitions and exclusions](protocol.md#settings-and-events).
