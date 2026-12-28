import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
export const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');
export async function manifest(root) {
  const files = [];
  async function walk(dir) {
    for (const e of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(dir, e.name);
      if (e.isSymbolicLink()) throw Error(`Source manifest rejects symlinks: ${file}`);
      if (e.isDirectory()) await walk(file);
      else if (e.isFile()) { const bytes = await fs.readFile(file); files.push({ path: path.relative(root, file), bytes: bytes.length, sha256: sha256(bytes) }); }
    }
  }
  await walk(root); return files;
}
