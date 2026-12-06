import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { SnippetPlayer } from './player.mjs';
import { createServer } from './serve.mjs';

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

function fixture({ initGate, tickGate, invalid = false, tickError = false, stopError = false,
  initError = false, lateStopMessage = false } = {}) {
  const events = [], contexts = [], audios = [], frames = new Map(), host = {}, errors = [];
  let frame = 0, ticks = 0;
  class Context {
    constructor() { this.state = 'suspended'; this.sampleRate = 48000; contexts.push(this); }
    createGain() { return { gain: { value: 0 }, connect() {}, disconnect() {} }; }
    async resume() { events.push('resume'); this.state = 'running'; }
    async close() { events.push('close'); this.state = 'closed'; }
  }
  class Audio {
    constructor(options) { this.options = options; this.listeners = {}; audios.push(this); }
    on(event, fn) { this.listeners[event] = fn; }
    async init() {
      events.push('audio.init'); if (initGate) await initGate.promise;
      if (initError) throw new Error('worklet failed');
      this.initialized = true;
    }
    node = { connect() {}, input: { port: { close() { events.push('port.close'); } } } };
    async send(address) { events.push(address); }
    async sync() { events.push('sync'); }
    async destroy() { events.push('destroy'); this.initialized = false; await this.options.audioContext.close(); }
  }
  class Runtime {
    static getSystemSynthdefs() { return [{ name: 'system', data: [1] }]; }
    async init() { events.push('runtime.init'); }
    async execute() { events.push('execute'); return { success: !invalid, error: invalid ? 'bad snippet' : null, tempo: 108 }; }
    async tick() {
      events.push('tick');
      if (++ticks === 3 && tickGate) await tickGate.promise;
      if (ticks === 3 && tickError) throw new Error('tick failed');
    }
    async start() { events.push('start'); }
    async stopAll() {
      events.push('stopAll');
      if (lateStopMessage) audios.at(-1).listeners.message({ address: '/fail', args: ['/n_set', 'Node not found'] });
      if (stopError) throw new Error('stop failed');
    }
    free() { events.push('free'); }
  }
  const player = new SnippetPlayer({ wasm: { VibelangRuntime: Runtime, version: () => '0.5.0' },
    SuperSonic: Audio, AudioContext: Context, host,
    schedule: (fn) => { frames.set(++frame, fn); return frame; }, cancel: (id) => frames.delete(id),
    onError: (error) => errors.push(error) });
  return { player, events, contexts, audios, frames, host, errors };
}

test('silent construction, explicit Run, replacement, Stop, replay and idempotent dispose', async () => {
  const f = fixture();
  assert.equal(f.contexts.length, 0);
  await f.player.run('first');
  assert.equal(f.contexts[0].state, 'running');
  assert.equal(f.frames.size, 1);
  assert.ok(f.events.indexOf('/d_recv') < f.events.indexOf('runtime.init'));
  assert.ok(f.events.indexOf('execute') < f.events.indexOf('start'));
  await f.player.run('replacement');
  assert.equal(f.contexts[0].state, 'closed');
  assert.equal(f.frames.size, 1);
  assert.equal(f.audios.filter((audio) => audio.initialized).length, 1);
  await f.player.stop();
  assert.equal(f.frames.size, 0);
  assert.equal(f.host.vibelangBridge, undefined);
  await f.player.run('replay');
  await f.player.dispose();
  await f.player.dispose();
  assert.ok(f.contexts.every((context) => context.state === 'closed'));
  await assert.rejects(f.player.run('late'), /disposed/);
});

test('Stop during initialization cancels Run; double Run cannot create a second session', async () => {
  const gate = deferred(), f = fixture({ initGate: gate });
  const run = f.player.run('first');
  await assert.rejects(f.player.run('second'), /busy/);
  const stopped = f.player.stop();
  gate.resolve();
  await assert.rejects(run, { name: 'AbortError' });
  await stopped;
  assert.equal(f.contexts.length, 1);
  assert.equal(f.contexts[0].state, 'closed');
  assert.equal(f.frames.size, 0);
  assert.ok(!f.events.includes('start'));
});

test('failed snippet closes context and does not leave a scheduler or bridge', async () => {
  const f = fixture({ invalid: true });
  await assert.rejects(f.player.run('broken'), /bad snippet/);
  assert.equal(f.contexts[0].state, 'closed');
  assert.equal(f.frames.size, 0);
  assert.equal(f.host.vibelangBridge, undefined);
});

test('failed audio initialization closes even a partially initialized context', async () => {
  const f = fixture({ initError: true });
  await assert.rejects(f.player.run('first'), /worklet failed/);
  assert.equal(f.contexts[0].state, 'closed');
  assert.equal(f.host.vibelangBridge, undefined);
});

test('scheduler failure surfaces and disposes the session', async () => {
  const f = fixture({ tickError: true });
  await f.player.run('first');
  const [id, callback] = [...f.frames][0]; f.frames.delete(id); callback();
  await new Promise((done) => setImmediate(done));
  await f.player.stop();
  assert.match(f.errors[0].message, /tick failed/);
  assert.equal(f.contexts[0].state, 'closed');
  assert.equal(f.frames.size, 0);
});

test('default scheduler invokes browser functions with their expected receiver', async () => {
  const f = fixture();
  const oldSchedule = globalThis.requestAnimationFrame, oldCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = function () { assert.equal(this, undefined); return 42; };
  globalThis.cancelAnimationFrame = function (id) { assert.equal(this, undefined); assert.equal(id, 42); };
  const player = new SnippetPlayer({ wasm: f.player.wasm, SuperSonic: f.player.SuperSonic,
    AudioContext: f.player.AudioContext, host: f.host });
  try { await player.run('first'); await player.stop(); }
  finally { globalThis.requestAnimationFrame = oldSchedule; globalThis.cancelAnimationFrame = oldCancel; }
});

test('Stop waits for an in-flight WASM tick before freeing runtime', async () => {
  const gate = deferred(), f = fixture({ tickGate: gate });
  await f.player.run('first');
  const [id, callback] = [...f.frames][0]; f.frames.delete(id); callback();
  const stopped = f.player.stop();
  await Promise.resolve();
  assert.ok(!f.events.includes('free'));
  gate.resolve();
  await stopped;
  assert.ok(f.events.includes('free'));
  assert.equal(f.frames.size, 0);
});

test('cleanup still destroys worklet/context when runtime Stop fails', async () => {
  const f = fixture({ stopError: true });
  await f.player.run('first');
  await assert.rejects(f.player.stop(), /cleanup failed/);
  assert.equal(f.contexts[0].state, 'closed');
  assert.ok(f.events.includes('free'));
  assert.equal(f.host.vibelangBridge, undefined);
});

test('OSC failures mute immediately and surface the error', async () => {
  const f = fixture();
  await f.player.run('first');
  f.audios[0].listeners.message({ address: '/fail', args: ['/s_new', 'missing synthdef'] });
  assert.equal(f.player.session.output.gain.value, 0);
  await f.player.stop();
  assert.match(f.errors[0].message, /missing synthdef/);
  assert.equal(f.contexts[0].state, 'closed');
});

test('release ignores stale OSC replies and closes the worklet port before destroying transport', async () => {
  const f = fixture({ lateStopMessage: true });
  await f.player.run('first');
  await f.player.stop();
  assert.equal(f.errors.length, 0);
  assert.ok(f.events.indexOf('port.close') < f.events.indexOf('destroy'));
  assert.equal(f.contexts[0].state, 'closed');
});

test('only missing nodes from tracked gate releases are benign; other OSC failures still propagate', async () => {
  const f = fixture();
  await f.player.run('first');
  await f.host.vibelangBridge.sendOsc('/n_set', [42, 'gate', 0]);
  f.audios[0].listeners.message({ address: '/fail', args: ['/n_set', 'Node 42 not found'] });
  assert.equal(f.errors.length, 0);
  assert.equal(f.player.session.playing, true);
  f.audios[0].listeners.message({ address: '/fail', args: ['/n_set', 'Node 43 not found'] });
  await f.player.stop();
  assert.match(f.errors[0].message, /Node 43 not found/);
});

test('a second adapter cannot take an existing global bridge', async () => {
  const f = fixture(); f.host.vibelangBridge = {};
  await assert.rejects(f.player.run('first'), /Another player/);
  assert.equal(f.contexts.length, 0);
});

test('prepare rejects missing/mismatched prebuilt assets without replacing working assets', async () => {
  const cwd = new URL('.', import.meta.url);
  const before = await readFile(new URL('./assets/provenance.json', cwd), 'utf8');
  const folder = new URL('./.prepare-cache/bad-input/', cwd);
  await mkdir(folder, { recursive: true });
  for (const [file, expected] of [['vibelang_wasm.js', /Incompatible prebuilt asset/],
    ['missing', /Missing prebuilt asset/]]) {
    if (file !== 'missing') await writeFile(new URL(file, folder), 'wrong glue');
    const input = file === 'missing' ? new URL('./missing/', folder) : folder;
    const result = spawnSync(process.execPath, ['prepare.mjs', '--vibelang-pkg', input.pathname], { cwd, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, expected);
  }
  assert.equal(await readFile(new URL('./assets/provenance.json', cwd), 'utf8'), before);
});

test('real pinned WASM initializes and parses the supplied audible snippet', async () => {
  const wasm = await import('./assets/vibelang/vibelang_wasm.js');
  const bytes = await readFile(new URL('./assets/vibelang/vibelang_wasm_bg.wasm', import.meta.url));
  wasm.initSync({ module: bytes });
  assert.equal(wasm.version(), '0.5.0');
  assert.ok(wasm.VibelangRuntime.getSystemSynthdefs().length > 0);
  // Syntax only here: evaluation needs an initialized runtime and its bridge.
  const snippet = await readFile(new URL('./snippet.vibe', import.meta.url), 'utf8');
  const valid = wasm.VibelangRuntime.checkSyntax(snippet);
  assert.equal(valid.success, true, valid.error);
  assert.equal(wasm.VibelangRuntime.checkSyntax('this is invalid !!!').success, false);
  // Without init() and a bridge, execute reports the failure instead of throwing.
  const runtime = new wasm.VibelangRuntime();
  try {
    const result = await runtime.execute(snippet);
    assert.equal(result.success, false);
    assert.match(result.error, /not initialized/);
  } finally { runtime.free(); }
});

test('real pinned runtime emits note OSC through its bridge when ticked', async () => {
  const { VibelangRuntime } = await import('./assets/vibelang/vibelang_wasm.js');
  const originalWindow = globalThis.window, originalBridge = globalThis.vibelangBridge;
  const originalNow = performance.now;
  let now = performance.now();
  performance.now = () => now;
  const calls = [];
  globalThis.window = globalThis;
  globalThis.vibelangBridge = {
    isReady: () => true, getSampleRate: () => 48000,
    loadSynthdef: async () => {}, sendOsc: async (address, args) => calls.push([address, ...args])
  };
  const runtime = new VibelangRuntime();
  try {
    await runtime.init();
    const project = await runtime.executeProject({
      'main.vibe': 'import "./parts/tempo.vibe" as tempo; set_tempo(tempo::bpm());',
      'parts/tempo.vibe': 'fn bpm() { 102.0 }'
    }, 'main.vibe');
    assert.equal(project.success, true, project.error);
    assert.equal(project.tempo, 102);
    await runtime.tick();
    const result = await runtime.execute(await readFile(new URL('./snippet.vibe', import.meta.url), 'utf8'));
    assert.equal(result.success, true, result.error);
    assert.equal(result.evaluated, true);
    assert.equal(result.delivery, 'queued');
    assert.equal(result.application, 'pending');
    assert.equal(result.voices, 1);
    assert.equal(result.melodies, 1);
    assert.equal(result.tempo, 108);
    await runtime.start();
    for (let frame = 0; frame < 60; frame++) { now += 50; await runtime.tick(); }
    assert.ok(calls.some(([address, synth]) => address === '/s_new' && synth === 'embed_tone'),
      'Runtime must emit actual note events, not just parse and create routing groups');
    await runtime.stopAll();
    await runtime.tick();
  } finally {
    runtime.free(); performance.now = originalNow;
    globalThis.window = originalWindow; globalThis.vibelangBridge = originalBridge;
  }
});

test('HTTP smoke: correct WASM/module types, local CSP, missing assets and private-file exclusion', async () => {
  const server = createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const [path, expected] of [['/', 'text/html'], ['/player.mjs', 'text/javascript'],
      ['/assets/vibelang/vibelang_wasm_bg.wasm', 'application/wasm'],
      ['/assets/supersonic-scsynth-core/workers/scsynth_audio_worklet.js', 'text/javascript'],
      ['/assets/supersonic-scsynth-core/wasm/scsynth-nrt.wasm', 'application/wasm']]) {
      const response = await fetch(base + path, { method: 'HEAD' });
      assert.equal(response.status, 200, path);
      assert.equal(response.headers.get('content-type'), expected);
      assert.match(response.headers.get('content-security-policy'), /wasm-unsafe-eval/);
      assert.equal(response.headers.get('cross-origin-embedder-policy'), null);
    }
    for (const path of ['/missing', '/assets/missing.wasm', '/prepare.mjs', '/.prepare-cache/private',
      '/assets/..%2fprepare.mjs']) {
      assert.equal((await fetch(base + path)).status, 404, path);
    }
    assert.equal((await fetch(base, { method: 'POST' })).status, 405);
  } finally { await new Promise((done) => server.close(done)); }
});
