import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, cp, rm, rename } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const lock = JSON.parse(await readFile(join(root, 'assets-lock.json'), 'utf8'));
const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== '--vibelang-dist') {
  throw new Error('Usage: node prepare.mjs --vibelang-dist /path/to/matching/landing-page/dist');
}
const source = resolve(args[1]);
const stage = join(root, '.prepare-cache/stage');
await rm(stage, { recursive: true, force: true });
await mkdir(join(stage, 'vibelang'), { recursive: true });
const hash = (bytes, algorithm = 'sha256', encoding = 'hex') =>
  createHash(algorithm).update(bytes).digest(encoding);

// Recover original wasm-bindgen glue and its timing shim from the existing
// distribution source map. This extracts text; it never compiles or bundles.
const inputs = {};
for (const [file, expected] of Object.entries(lock.vibelang.files)) {
  let bytes;
  try { bytes = await readFile(join(source, file)); }
  catch { throw new Error(`Missing prebuilt asset: ${join(source, file)}. No WASM build is attempted.`); }
  if (hash(bytes) !== expected) throw new Error(`Incompatible prebuilt asset: ${file}; need sha256 ${expected}`);
  inputs[file] = bytes;
}
const map = JSON.parse(inputs['vibelang_wasm.bd3eae99.js.map'].toString());
const extracted = {
  'vibelang_wasm.js': Buffer.from(map.sourcesContent[map.sources.indexOf('src/wasm/vibelang_wasm.js')]),
  'env.js': Buffer.from(map.sourcesContent[map.sources.indexOf('src/wasm/env.js')]),
  'vibelang_wasm_bg.wasm': inputs['vibelang_wasm_bg.abeeb888.wasm']
};
for (const [file, expected] of Object.entries(lock.vibelang.sha256)) {
  let bytes = extracted[file];
  if (hash(bytes) !== expected) throw new Error(`Source-map content mismatch: ${file}`);
  if (file.endsWith('.js') && file !== 'env.js') {
    const text = bytes.toString();
    if (!text.includes("from 'env'")) throw new Error('Unexpected env import in pinned glue');
    bytes = Buffer.from(text.replace("from 'env'", "from './env.js'"));
  }
  await writeFile(join(stage, 'vibelang', file), bytes);
}
await writeFile(join(stage, 'vibelang/package.json'), '{"type":"module"}\n');

for (const pkg of lock.npm) {
  const filename = `${pkg.name}-${pkg.version}.tgz`;
  const cached = join(root, '.prepare-cache', filename);
  let bytes;
  try { bytes = await readFile(cached); }
  catch {
    const url = `https://registry.npmjs.org/${pkg.name}/-/${filename}`;
    console.log(`Downloading ${url}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (`sha512-${hash(bytes, 'sha512', 'base64')}` !== pkg.integrity) {
    throw new Error(`Integrity mismatch: ${filename}`);
  }
  await writeFile(cached, bytes);
  const target = join(stage, pkg.name);
  await mkdir(target);
  execFileSync('tar', ['-xzf', cached, '--strip-components=1', '-C', target]);
}
await writeFile(join(stage, 'provenance.json'), JSON.stringify({
  ...lock,
  adaptation: "Only vibelang_wasm.js: bare 'env' import changed to './env.js'; WASM unchanged"
}, null, 2) + '\n');
await cp(join(root, 'THIRD_PARTY_NOTICES.md'), join(stage, 'THIRD_PARTY_NOTICES.md'));
await rm(join(root, 'assets'), { recursive: true, force: true });
await rename(stage, join(root, 'assets'));
console.log('Prepared pinned assets/. Start with: node serve.mjs');
