import * as THREE from './vendor/three.module.js';
import { RENDER_PROFILE as config } from './config.js';
import { validateAnimation, readSnapshot } from './contract.js';

const $ = id => document.getElementById(id);
let animation, renderer, disposed = false, epoch = 0, raf = 0, queue = Promise.resolve();
const api = window.__THREE_SCENE_RUNTIME__ = {
  ready: false, error: null, config, animation: null, renderer: null, time: 0, playing: false,
  seek, play, pause, replay, snapshot: () => ({ time: api.time, ...readSnapshot(animation) }), dispose,
};
function ui() {
  $('play').textContent = api.playing ? 'Pause' : 'Play';
  $('timeline').value = String(api.time);
  $('time').textContent = `${api.time.toFixed(3)} / ${Number.isFinite(animation?.duration) ? animation.duration.toFixed(3) : '—'} s`;
}
function fail(error) {
  pause(); api.ready = false; api.error = error?.stack || String(error);
  $('status').textContent = 'Scene failed'; $('error').hidden = false; $('error').textContent = api.error;
  for (const id of ['play', 'replay', 'timeline']) $(id).disabled = true;
  console.error(api.error);
}
function apply(t) {
  const operation = queue.then(async () => {
    if (disposed) throw Error('Runtime disposed');
    const requested = Math.max(0, Math.min(animation.duration, t));
    await animation.seek(requested);
    validateAnimation(animation, THREE);
    animation.camera.updateProjectionMatrix(); animation.scene.updateMatrixWorld(true); animation.camera.updateMatrixWorld(true);
    renderer.render(animation.scene, animation.camera);
    api.time = requested; ui(); return requested;
  });
  queue = operation.catch(() => {});
  return operation.catch(error => { fail(error); throw error; });
}
async function seek(t) {
  pause();
  if (!Number.isFinite(t)) throw Error('Runtime seek requires finite seconds');
  if (!animation || !renderer || api.error) throw Error(api.error || 'Runtime is not ready');
  return apply(t);
}
function pause() { api.playing = false; epoch++; cancelAnimationFrame(raf); ui(); }
async function play() {
  if (!api.ready || api.error || disposed || api.playing) return;
  const token = ++epoch; api.playing = true; ui();
  await queue;
  if (!api.playing || token !== epoch || api.error || disposed) return;
  const startTime = api.time >= animation.duration ? 0 : api.time;
  const started = performance.now();
  const tick = async now => {
    if (!api.playing || token !== epoch) return;
    const t = Math.min(animation.duration, startTime + Math.max(0, now - started) / 1000);
    try { await apply(t); } catch { return; }
    if (!api.playing || token !== epoch) return;
    if (t >= animation.duration) pause(); else raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}
async function replay() { await seek(0); play(); }
async function dispose() {
  if (disposed) return; pause(); await queue; disposed = true; api.ready = false;
  try { await animation?.dispose?.(); } finally { renderer?.dispose(); renderer?.domElement.remove(); }
}
$('play').onclick = () => api.playing ? pause() : play();
$('replay').onclick = () => { replay().catch(fail); };
$('timeline').oninput = () => { seek(Number($('timeline').value)).catch(fail); };
try {
  if (THREE.REVISION !== config.threeRevision) throw Error(`Frozen Three.js revision mismatch: ${THREE.REVISION}`);
  const url = new URL(new URLSearchParams(location.search).get('module') || '/scene/animation.js', location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith('/scene/')) throw Error('Animation module must be local under /scene/');
  const module = await import(url.href);
  if (typeof module.createAnimation !== 'function') throw Error('Animation contract: export createAnimation({ THREE, aspect })');
  animation = await module.createAnimation({ THREE, aspect: config.width / config.height });
  validateAnimation(animation, THREE); api.animation = animation;
  renderer = new THREE.WebGLRenderer({ antialias: config.antialias, alpha: config.alpha, preserveDrawingBuffer: config.preserveDrawingBuffer });
  renderer.setPixelRatio(config.pixelRatio); renderer.setSize(config.width, config.height, false);
  renderer.outputColorSpace = THREE[config.outputColorSpace]; renderer.toneMapping = THREE[config.toneMapping];
  renderer.toneMappingExposure = config.toneMappingExposure; renderer.shadowMap.enabled = config.shadows;
  renderer.shadowMap.type = THREE[config.shadowMapType]; renderer.autoClear = config.autoClear;
  renderer.domElement.setAttribute('data-scene-runtime-canvas', 'true'); $('stage').append(renderer.domElement); api.renderer = renderer;
  await apply(0); api.ready = true; $('status').textContent = `Three r${THREE.REVISION} · ${config.width} × ${config.height}`;
  $('timeline').max = String(animation.duration);
  for (const id of ['play', 'replay', 'timeline']) $(id).disabled = false;
  ui();
} catch (error) { fail(error); }
