import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { startServer, TOOL_ROOT } from './server.mjs';
import { manifest, sha256 } from './provenance.mjs';

export async function loadPlaywright(specifier) {
  if (specifier) return import(pathToFileURL(path.resolve(specifier)).href);
  try { return await import('playwright'); }
  catch { return import(pathToFileURL(path.resolve(TOOL_ROOT, '../verifier/node_modules/playwright/index.mjs')).href); }
}
export const DEFAULT_SEEK_TIMEOUT_MS = 30000;
// Node-side deadline: browser timers cannot release an unresolved module seek.
async function boundedSeek(operation, milliseconds, t) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(`Capture seek timed out after ${milliseconds}ms at t=${t}s`)), milliseconds);
      }),
    ]);
  } finally { clearTimeout(timer); }
}
export async function capture(options) {
  const seekTimeoutMs = Number(options['seek-timeout-ms'] ?? DEFAULT_SEEK_TIMEOUT_MS);
  if (!Number.isInteger(seekTimeoutMs) || seekTimeoutMs < 1 || seekTimeoutMs > 2147483647) throw Error('--seek-timeout-ms must be an integer in 1..2147483647');
  const scene = await fs.realpath(path.resolve(options.scene)), out = path.resolve(options.out);
  if (out === scene || out.startsWith(scene + path.sep)) throw Error('Capture output must be outside submitted scene root');
  if (out === TOOL_ROOT || out.startsWith(TOOL_ROOT + path.sep)) throw Error('Capture output must be outside the public tool root');
  await fs.mkdir(out); // Never overwrite a prior receipt.
  const write = (file, value) => fs.writeFile(path.join(out, file), JSON.stringify(value, null, 2) + '\n');
  const started = new Date().toISOString(), errors = [], httpFailures = [], denied = [];
  let browser, host;
  try {
    await write('scene_manifest.json', { root: scene, files: await manifest(scene) });
    await write('runtime_manifest.json', { root: TOOL_ROOT, files: (await manifest(TOOL_ROOT)).filter(f => !f.path.startsWith('tests/')) });
    const { chromium } = await loadPlaywright(options.playwright);
    host = await startServer({ scene });
    const graphicsArgs = process.platform === 'linux'
      ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
      : process.platform === 'darwin' ? ['--use-angle=metal'] : [];
    browser = await chromium.launch({ headless: true, args: graphicsArgs });
    const page = await browser.newPage({ viewport: { width: 1320, height: 920 }, deviceScaleFactor: 1 });
    page.on('pageerror', e => errors.push(e.stack));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400) httpFailures.push({ url: r.url(), status: r.status() }); });
    await page.route('**/*', async route => {
      const url = route.request().url();
      if (url.startsWith(host.origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) await route.continue();
      else { denied.push(url); await route.abort(); }
    });
    await page.goto(`${host.origin}/runtime/index.html?module=${encodeURIComponent('/scene/' + (options.module || 'animation.js'))}`);
    await page.waitForFunction(() => window.__THREE_SCENE_RUNTIME__?.ready || window.__THREE_SCENE_RUNTIME__?.error, null, { timeout: 90000 });
    const runtime = await page.evaluate(() => {
      const a = window.__THREE_SCENE_RUNTIME__; if (a.error) throw Error(a.error);
      const gl = a.renderer.getContext();
      if (gl.isContextLost() || !gl.getParameter(gl.VERSION)) throw Error('WebGL context is unavailable');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return { config: a.config, duration: a.animation.duration, browser: navigator.userAgent,
        webgl: gl.getParameter(gl.VERSION), gpu: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        width: a.renderer.domElement.width, height: a.renderer.domElement.height, pixelRatio: a.renderer.getPixelRatio(),
        render: { ...a.renderer.info.render }, entities: Object.keys(a.animation.entities) };
    });
    await write('runtime.json', { ...runtime, browserVersion: browser.version(), started, seekTimeoutMs, graphicsArgs });
    if (runtime.width !== 1280 || runtime.height !== 720 || runtime.pixelRatio !== 1 || runtime.render.calls < 1) throw Error('Actual WebGL renderer did not draw with the fixed profile');
    // Read the host-owned WebGL drawing buffer, independent of fractional CSS positions.
    const screenshot = async file => {
      const url = await page.evaluate(() => {
        const renderer = window.__THREE_SCENE_RUNTIME__.renderer;
        const gl = renderer.getContext();
        if (gl.isContextLost() || !gl.getParameter(gl.VERSION)) throw Error('WebGL context lost before PNG capture');
        const png = renderer.domElement.toDataURL('image/png');
        if (gl.isContextLost()) throw Error('WebGL context lost during PNG capture');
        return png;
      });
      const png = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      if (png.readUInt32BE(16) !== 1280 || png.readUInt32BE(20) !== 720) throw Error('Actual canvas PNG dimensions mismatch');
      if (file) await fs.writeFile(file, png);
      return png;
    };
    const sample = t => boundedSeek(page.evaluate(async t => { const a = window.__THREE_SCENE_RUNTIME__; await a.seek(t); return a.snapshot(); }, t), seekTimeoutMs, t);
    const samples = [], baselines = new Map();
    for (const [name, t] of [['initial', 0], ['middle', runtime.duration / 2], ['final', runtime.duration]]) {
      const state = await sample(t), png = await screenshot(path.join(out, `${name}.png`));
      const item = { name, t, state, png_sha256: sha256(png) }; samples.push(item); baselines.set(t, item);
    }
    await write('samples.json', { source: 'actual renderer objects', samples });
    const checks = [];
    for (const t of [runtime.duration, runtime.duration / 2, 0, runtime.duration / 2, 0, runtime.duration]) {
      const state = await sample(t), png = await screenshot(), baseline = baselines.get(t);
      checks.push({ t, state_exact: JSON.stringify(state) === JSON.stringify(baseline.state), png_bytes_equal: sha256(png) === baseline.png_sha256 });
    }
    await write('seek_checks.json', { scope: 'actual full graph transforms, selected material properties, camera projection/world; screenshot pixels; same browser process', checks,
      pass: checks.every(c => c.state_exact && c.png_bytes_equal) });
    if (checks.some(c => !c.state_exact || !c.png_bytes_equal)) throw Error('Backward/repeated absolute seek changed observed state or pixels');
    let media = null, frameCount = 0;
    if (options.video) {
      const fps = Number(options.fps || 24), frames = path.join(out, 'frames'); await fs.mkdir(frames);
      frameCount = Math.ceil(runtime.duration * fps);
      const trajectoryPath = path.join(out, 'trajectory.json');
      const partialTrajectory = trajectoryPath + '.partial';
      const trajectory = await fs.open(partialTrajectory, 'wx');
      try {
        const timeline = { fps, frameCount, duration: runtime.duration,
          frameTimes: 'i/fps, i=0..ceil(duration*fps)-1; endpoint separately' };
        await trajectory.writeFile(JSON.stringify(timeline).slice(0, -1) + ',"frames":[\n');
        for (let i = 0; i < frameCount; i++) {
          const state = await sample(i / fps);
          await screenshot(path.join(frames, String(i).padStart(6, '0') + '.png'));
          await trajectory.writeFile((i === 0 ? '' : ',\n') + JSON.stringify(state));
        }
        await trajectory.writeFile('\n]}\n');
      } finally {
        await trajectory.close();
      }
      await fs.rename(partialTrajectory, trajectoryPath);
      const ffmpeg = options.ffmpeg || 'ffmpeg', ffprobe = options.ffprobe || 'ffprobe', mp4 = path.join(out, 'animation.mp4');
      execFileSync(ffmpeg, ['-v', 'error', '-framerate', String(fps), '-i', path.join(frames, '%06d.png'), '-frames:v', String(frameCount), '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-r', String(fps), '-fps_mode', 'cfr', '-movflags', '+faststart', mp4]);
      media = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_name,width,height,avg_frame_rate,nb_read_frames:format=duration', '-of', 'json', mp4], { encoding: 'utf8' }));
      execFileSync(ffmpeg, ['-v', 'error', '-i', mp4, '-f', 'null', '-']);
      if (!media.streams.some(s => s.width === 1280 && s.height === 720 && Number(s.nb_read_frames) === frameCount)) throw Error('Derived MP4 dimensions/frame count mismatch');
      await write('media.json', { media, decodedFully: true, frameCount, sha256: sha256(await fs.readFile(mp4)) });
    }
    if (errors.length || httpFailures.length || denied.length) throw Error('Capture encountered browser, HTTP or denied-network errors; see receipt');
    await write('capture_complete.json', { status: 'captured', kind: 'derived runtime artifacts; not editable scene deliverable or semantic quality acceptance', started, completed: new Date().toISOString(), scene, out, seekTimeoutMs, profile: runtime.config, frameCount, media, errors, httpFailures, denied });
    console.log(JSON.stringify({ status: 'captured', out, video: Boolean(options.video), frameCount }));
    return { out, runtime, samples, checks };
  } catch (error) {
    await write('failure.json', { started, failed: new Date().toISOString(), scene, out, seekTimeoutMs, error: error.stack, errors, httpFailures, denied });
    throw error;
  } finally { if (browser) await browser.close(); if (host) await host.close(); }
}
