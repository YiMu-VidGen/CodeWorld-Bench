#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer, TOOL_ROOT } from './server.mjs';
import { capture } from './capture.mjs';
import { manifest } from './provenance.mjs';
const usage = `Usage:
  node cli.mjs serve --scene <directory> [--module animation.js] [--port 8891]
  node cli.mjs capture --scene <directory> --out <new-directory> [--module animation.js] [--video] [--fps 24] [--seek-timeout-ms 30000] [--playwright <index.mjs>] [--ffmpeg <binary>] [--ffprobe <binary>]
  node cli.mjs bundle --out <new-directory>
serve/bundle need only Node >=18. capture reuses installed Playwright/Chromium and optional local ffmpeg; it installs nothing.`;
export function parseArgs(argv) {
  const [command, ...rest] = argv; const options = { command };
  const allowed = new Set(['scene', 'out', 'module', 'port', 'fps', 'playwright', 'ffmpeg', 'ffprobe', 'seek-timeout-ms']);
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--video') { options.video = true; continue; }
    const key = rest[i].replace(/^--/, '');
    if (!rest[i].startsWith('--') || !allowed.has(key) || !rest[i + 1] || rest[i + 1].startsWith('--')) throw Error(`Invalid argument ${rest[i]}\n${usage}`);
    options[key] = rest[++i];
  }
  if (!['serve', 'capture', 'bundle'].includes(command)) throw Error(usage);
  if (command !== 'bundle' && !options.scene) throw Error('--scene is required');
  if (command !== 'serve' && !options.out) throw Error('--out is required');
  if (options.port !== undefined && (!Number.isInteger(Number(options.port)) || Number(options.port) < 0 || Number(options.port) > 65535)) throw Error('--port must be 0..65535');
  if (options.fps !== undefined && (!Number.isFinite(Number(options.fps)) || Number(options.fps) <= 0 || Number(options.fps) > 120)) throw Error('--fps must be positive and <=120');
  if (options['seek-timeout-ms'] !== undefined && (!Number.isInteger(Number(options['seek-timeout-ms'])) || Number(options['seek-timeout-ms']) < 1 || Number(options['seek-timeout-ms']) > 2147483647)) throw Error('--seek-timeout-ms must be an integer in 1..2147483647');
  const entry = options.module || 'animation.js';
  if (entry.includes('\\') || entry.startsWith('/') || entry.split('/').some(p => !p || p === '..' || p === '.') || /[?#]/.test(entry)) throw Error('--module must be a relative scene module path');
  options.module = entry;
  return options;
}
async function main() {
  if (process.argv.slice(2).some(a => a === '--help' || a === '-h')) { console.log(usage); return; }
  const o = parseArgs(process.argv.slice(2));
  if (o.command === 'bundle') {
    const out = path.resolve(o.out); await fs.mkdir(out);
    for (const file of ['runtime', 'CONTRACT.md', 'README.md', 'generic_prompt.txt', 'cli.mjs', 'server.mjs', 'capture.mjs', 'provenance.mjs']) await fs.cp(path.join(TOOL_ROOT, file), path.join(out, file), { recursive: true, errorOnExist: true, force: false });
    await fs.writeFile(path.join(out, 'bundle_manifest.json'), JSON.stringify({ kind: 'public-runtime-only; no scene implementation, fixture, reference, test or development dependency', files: await manifest(out) }, null, 2) + '\n');
    console.log(JSON.stringify({ status: 'bundled', out })); return;
  }
  if (o.command === 'capture') { await capture(o); return; }
  const host = await startServer({ scene: path.resolve(o.scene), port: Number(o.port ?? 8891) });
  console.log(JSON.stringify({ status: 'serving', url: `${host.origin}/runtime/index.html?module=${encodeURIComponent('/scene/' + o.module)}`, scene: host.roots.scene }));
  const stop = async () => { await host.close(); process.exit(0); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) main().catch(e => { console.error(e.stack); process.exitCode = 1; });
