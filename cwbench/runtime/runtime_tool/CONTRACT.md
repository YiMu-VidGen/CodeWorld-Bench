# Editable Three.js animation module contract v1

Submit `scene/animation.js` plus any relative modules/assets it uses. Do not submit an HTML page, renderer, player, screenshot or video as the editable scene deliverable. The public runtime and vendor files are supplied tools and must remain byte-identical.

```js
export async function createAnimation({ THREE, aspect }) {
  // Build your real Three.js scene, lights, materials and camera here.
  return { scene, camera, duration, seek, entities, dispose }; // dispose optional
}
```

- Use 1 world unit = 1 meter and Y-up unless the task explicitly specifies another convention.
- `THREE` is the supplied frozen r180 namespace. Use it for all Three objects; do not import another version. `aspect` is 1280 / 720.
- `scene` is an actual `THREE.Scene`; `camera` is an actual `THREE.PerspectiveCamera` by default; use an orthographic camera only when the task explicitly requests it. It may be independent or belong to the scene through parents. Set its projection for the given aspect. Camera motion, lighting and all materials are your design responsibility.
- `duration` is a finite positive number of seconds. `seek(t)` may be synchronous or async. It must set the full state at absolute time `t`, including objects, materials, articulation, camera, lights, and any shader time. The runtime clamps `t` to `[0,duration]`. Calls can repeat or run backward; each requested time must produce the same state and pixels, independent of call order. No incremental physics, wall clock, unseeded randomness or previous-frame dependency.
- `entities` is a plain object mapping stable semantic IDs to real `THREE.Object3D` objects reachable under `scene`. Task-specific required IDs are defined by each task. Descendants may be registered. No metadata-only proxies or detached placeholder objects.
- `dispose()` is optional and may release scene-owned GPU resources. Host calls it during teardown.
- Await all required assets before returning. Assets and imports must be local, inside the submitted scene directory. Relative asset URLs should use `new URL('./asset.ext', import.meta.url)`. No external network resources, repository lookups, hidden test/GT reads or runtime modifications.
- Do not create a renderer, canvas, DOM controls, event loop, requestAnimationFrame, timers, browser globals, or your own video/recording. Do not call render. The supplied host owns rendering, time, playback, screenshots and recording. Do not overwrite host globals. No postprocessing requiring a separate renderer pipeline in contract v1.
- Keep the returned `scene`, `camera` and `entities` identities stable. Update camera projection after changing projection parameters. Host updates camera projection and world matrices and renders the returned objects after every seek.

## Shared render profile

Three revision 180; 1280×720 drawing buffer and screenshot; pixel ratio 1; antialias true; alpha false; preserveDrawingBuffer true (exact canvas-buffer capture after host render); sRGB output; ACESFilmicToneMapping; exposure 1; shadows enabled with PCFSoftShadowMap; autoClear true. Renderer clear color defaults to black, but a scene background takes precedence. Scene lights and shadow-casting objects come exclusively from the module. The host does not repair, add fill light, change the viewpoint, or fit the camera. Browser/GPU/version and profile are recorded with every capture; exact pixels across different GPU backends are not promised.

## Host API (for the same local preview and capture)

`window.__THREE_SCENE_RUNTIME__` exposes `{ ready, error, config, animation, renderer, time, playing, seek(t), play(), pause(), replay(), snapshot(), dispose() }`. Wait for `ready === true`, or `error !== null`. `seek` pauses playback and resolves after module seek and host render. `snapshot` reads actual scene graph transforms/materials and camera matrices; it is runtime evidence, not model-supplied state. Playback errors stop the player and appear both in the UI and `error`.

The default entry URL is `/runtime/index.html?module=/scene/animation.js`. Module URLs are restricted to the same-origin `/scene/` mount. The CLI serves only the public runtime and the selected scene root, never the repository root. This loopback boundary and capture network blocking do not constitute an OS sandbox for untrusted model code.
