# Unified Three.js animation runtime

The scene author delivers `scene/animation.js` and local modules/assets. This host supplies WebGL rendering, playback, absolute-time seeking, screenshots and optional derived video. See [CONTRACT.md](CONTRACT.md) and [generic_prompt.txt](generic_prompt.txt). The host never adds lights, changes camera design or repairs a candidate.

Node >=18 is sufficient to serve or assemble the portable public package. From this directory:

```sh
node cli.mjs serve --scene /absolute/path/to/scene --port 8891
node cli.mjs capture --scene /absolute/path/to/scene --out /absolute/path/to/new-capture
node cli.mjs capture --scene /absolute/path/to/scene --out /absolute/path/to/new-video --video --fps 24
node cli.mjs bundle --out /absolute/path/to/new-runtime-package
```

Open the URL printed by `serve`. Play/Pause, Replay and the timeline all use the same host API used by capture. `--module subdirectory/animation.js` selects another entry within the scene root. All outputs require a new directory; existing directories are preserved.

`capture` reuses installed Playwright/Chromium (package resolution, `--playwright /absolute/path/to/index.mjs`, or this repository's existing `harness/verifier/node_modules/playwright`). Video additionally needs existing ffmpeg/ffprobe on PATH, overridable with `--ffmpeg` and `--ffprobe`. It installs/downloads nothing. Chromium is launched with the current local validated `--use-angle=metal`; another OS/backend requires separate environment validation. Capture records actual GPU/browser/profile and source SHA256 manifests.

A portable bundle contains `runtime/` with unchanged r180 vendor, this contract/prompt/readme, and Node CLI/server/capture/provenance utilities. It contains no scene, fixture, reference, hidden test or node_modules. For the canonical generic prompt, put the entire bundle in `PROJECT/runtime_tool/`, the author's submission in `PROJECT/scene/`, and capture outputs in new sibling directories such as `PROJECT/check_001/`. From PROJECT run `node runtime_tool/cli.mjs serve --scene ./scene --port 0` or `node runtime_tool/cli.mjs capture --scene ./scene --out ./check_001`. Do not flatten the tool bundle into PROJECT if captures will also be written within PROJECT: capture outputs must be outside both the public tool root and scene root. To capture in an independent project, point `--playwright` to a trusted preinstalled Playwright if package resolution is unavailable; preserve its Chromium installation. Bundle manifests freeze all included bytes. Scene-specific input/reference packages may include this public runtime without including the synthetic development fixtures in `tests/`.

Capture exports the host-owned WebGL drawing buffer after each awaited seek/render, with preserveDrawingBuffer true, and validates exact 1280×720 PNG dimensions independently of player CSS. Captures contain first/middle/final PNG and actual scene graph samples, backward/repeated state-and-pixel comparisons, runtime/profile/browser evidence and source hashes. `--video` additionally captures every `i/fps` frame for `i < ceil(duration*fps)`, writes trajectory and H.264 MP4, probes dimensions/frame count, and fully decodes it. The exact endpoint is captured separately. Nonintegral duration×fps rounds video duration up to a frame. Each capture seek (including snapshot) has a Node-side 30,000 ms deadline; `--seek-timeout-ms N` changes that per-sample limit. A seek that never resolves fails within that deadline, writes `failure.json`, preserves completed images/frames, and closes the browser and local server. This does not change module seek or interactive-player semantics. A failure writes `failure.json` and preserves existing frames. Capture is technical evidence, not scene quality or task semantic acceptance.

The loopback server exposes only the selected scene and public runtime roots and rejects outside symlinks. Capture blocks off-origin network requests; a restrictive local-resource policy also applies to preview. These measures do not provide an OS sandbox for untrusted code. Snapshot checks cover graph transforms, selected material properties and camera matrices; texture contents, arbitrary uniforms, hidden simulation state and physical correctness need additional task review.

Development-only local test (synthetic fixture, never a model/three-scene result):

```sh
node tests/selftest.mjs --out /absolute/path/to/new-selftest
```
