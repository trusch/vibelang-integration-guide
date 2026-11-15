import assert from 'node:assert/strict';

// Test tooling is external to the transferable runtime directory.
const { default: puppeteer } = await import(process.env.PUPPETEER_MODULE || 'puppeteer');
const base = new URL(process.argv[2] || 'http://localhost:8080/');
const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/sbin/chromium',
  headless: true, args: ['--no-sandbox', '--disable-gpu', '--renderer-process-limit=2'] });
const results = [];
let page;

async function open(intercept) {
  page = await browser.newPage();
  page.errors = [];
  page.requests = [];
  page.on('pageerror', error => page.errors.push(error.message));
  page.on('request', request => page.requests.push(request.url()));
  if (intercept) {
    await page.setRequestInterception(true);
    page.on('request', request => void intercept(request));
  }
  await page.evaluateOnNewDocument(() => {
    const probe = window.__probe = { contexts: [], workers: [], audios: [], notes: [], frees: 0,
      maxEngines: 0, gates: {}, csp: [] };
    document.addEventListener('securitypolicyviolation', event => probe.csp.push(event.violatedDirective));
    const Context = window.AudioContext;
    window.AudioContext = class extends Context {
      constructor(options) { super(options); probe.contexts.push(this); }
      createGain() {
        const gain = super.createGain(), analyser = super.createAnalyser();
        gain.connect(analyser);
        gain.connect = (...args) => analyser.connect(...args);
        gain.__analyser = analyser;
        return gain;
      }
    };
    const Worker = window.Worker;
    window.Worker = class extends Worker {
      constructor(...args) { super(...args); this.__live = true; probe.workers.push(this); }
      terminate() { this.__live = false; return super.terminate(); }
    };
  });
  await page.goto(base.href, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => !document.querySelector('#run').disabled ||
    document.querySelector('#status').textContent.startsWith('Error:'), { timeout: 20000 });
}

async function instrument() {
  await page.evaluate(async () => {
    const p = window.__probe;
    const { SnippetPlayer } = await import(new URL('player.mjs', location.href));
    const { SuperSonic } = await import(new URL('assets/supersonic-scsynth/dist/supersonic.js', location.href));
    const wasm = await import(new URL('assets/vibelang/vibelang_wasm.js', location.href));
    p.hold = name => {
      let release;
      const promise = new Promise(resolve => { release = resolve; });
      p.gates[name] = { promise, release, reached: false };
    };
    const gate = async name => {
      const g = p.gates[name];
      if (g && !g.reached) { g.reached = true; await g.promise; }
    };
    const run = SnippetPlayer.prototype.run;
    SnippetPlayer.prototype.run = function (...args) { p.player = this; return run.apply(this, args); };
    const init = SuperSonic.prototype.init, destroy = SuperSonic.prototype.destroy;
    SuperSonic.prototype.init = async function (...args) {
      p.audios.push(this);
      const result = await init.apply(this, args);
      this.__live = true;
      p.maxEngines = Math.max(p.maxEngines, p.audios.filter(x => x.__live).length);
      await gate('init');
      return result;
    };
    SuperSonic.prototype.destroy = async function (...args) {
      try { return await destroy.apply(this, args); } finally { this.__live = false; }
    };
    const send = SuperSonic.prototype.send;
    SuperSonic.prototype.send = function (address, ...args) {
      if (address === '/s_new' && args[0] === 'embed_tone') p.notes.push(args);
      return send.call(this, address, ...args);
    };
    const tick = wasm.VibelangRuntime.prototype.tick, free = wasm.VibelangRuntime.prototype.free;
    wasm.VibelangRuntime.prototype.tick = async function (...args) {
      const result = await tick.apply(this, args);
      await gate('tick');
      return result;
    };
    wasm.VibelangRuntime.prototype.free = function (...args) { ++p.frees; return free.apply(this, args); };
  });
}

const status = () => page.$eval('#status', node => node.textContent);
async function state(pattern) {
  await page.waitForFunction(pattern => new RegExp(pattern).test(document.querySelector('#status').textContent),
    { timeout: 20000 }, pattern);
  return status();
}
async function run() {
  await page.click('#run');
  assert.match(await state('^(Playing|Error:)'), /^Playing/);
  await page.waitForFunction(() => !document.querySelector('#run').disabled);
}
async function peak(milliseconds = 3000) {
  return page.evaluate(async milliseconds => {
    const analyser = window.__probe.player.session.output.__analyser;
    const data = new Float32Array(analyser.fftSize);
    let peak = 0;
    const until = performance.now() + milliseconds;
    while (performance.now() < until) {
      analyser.getFloatTimeDomainData(data);
      for (const value of data) peak = Math.max(peak, Math.abs(value));
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    return peak;
  }, milliseconds);
}
async function released() {
  const snapshot = await page.evaluate(() => {
    const p = window.__probe;
    return { contexts: p.contexts.map(c => c.state), liveWorkers: p.workers.filter(w => w.__live).length,
      liveEngines: p.audios.filter(a => a.__live).length, maxEngines: p.maxEngines, frees: p.frees,
      bridge: !!window.vibelangBridge, session: !!p.player?.session,
      operation: !!p.player?.operation, stopping: !!p.player?.stopping };
  });
  console.log('  released', JSON.stringify(snapshot));
  assert.ok(snapshot.contexts.every(s => s === 'closed'));
  assert.equal(snapshot.liveWorkers, 0);
  assert.equal(snapshot.liveEngines, 0);
  assert.ok(snapshot.maxEngines <= 1);
  assert.equal(snapshot.bridge, false);
  assert.equal(snapshot.session, false);
  assert.equal(snapshot.operation, false);
  assert.equal(snapshot.stopping, false);
  return snapshot;
}
async function test(name, fn) {
  try {
    await fn();
    assert.deepEqual(page?.errors || [], [], 'uncaught browser errors');
    assert.deepEqual(await page.evaluate(() => window.__probe.csp), [], 'CSP violations');
    results.push({ name, pass: true });
    console.log('PASS', name);
  } catch (error) {
    results.push({ name, pass: false, error: error.stack });
    console.log('FAIL', name, error.stack);
  } finally {
    if (page) {
      await page.evaluate(async () => {
        const p = window.__probe;
        for (const g of Object.values(p.gates)) g.release();
        await p.player?.dispose();
      }).catch(() => {});
      await page.close(); page = null;
    }
  }
}

try {
  await test('recipient: silent load/edit, scheduled PCM, active replacement, Stop silence, replay, terminal Dispose', async () => {
    await open(); await instrument();
    assert.match(await status(), /Ready.*0\.3\.0/);
    await page.$eval('#source', node => { node.value += '\n'; node.dispatchEvent(new Event('input')); });
    assert.equal(await page.evaluate(() => window.__probe.contexts.length), 0);
    await run();
    const first = await peak();
    assert.ok(first > 0.0001, `scheduled PCM peak ${first}`);
    const notes = await page.evaluate(() => window.__probe.notes.length);
    assert.ok(notes > 1, `scheduled note OSC count ${notes}`);
    await page.$eval('#source', node => { node.value = node.value.replace('108', '132').replace('C4', 'D4'); });
    await run();
    assert.match(await status(), /132 BPM/);
    const second = await peak();
    assert.ok(second > 0.0001, `replacement PCM peak ${second}`);
    assert.ok(await page.evaluate(start => window.__probe.notes.slice(start).some(args =>
      Math.abs(Number(args[args.indexOf('freq') + 1]) - 293.665) < 0.01), notes),
    'replacement schedules the edited D4 pitch');
    assert.deepEqual(await page.evaluate(() => window.__probe.contexts.map(c => c.state)), ['closed', 'running']);
    await page.click('#stop'); assert.match(await state('^(Stopped|Error:)'), /^Stopped/);
    await released();
    const silence = await page.evaluate(() => {
      const a = window.__probe.player;
      return !a.session && window.__probe.contexts.every(c => c.state === 'closed');
    });
    assert.equal(silence, true, 'all audio graphs closed; no render source remains');
    await run();
    const replay = await peak(); assert.ok(replay > 0.0001, `replay PCM peak ${replay}`);
    await page.click('#dispose'); assert.match(await state('^(Disposed|Error:)'), /^Disposed/);
    const final = await released(); assert.equal(final.frees, 3);
    assert.deepEqual(await page.evaluate(async () => {
      try { await window.__probe.player.run(''); return false; } catch (e) { return /disposed/.test(e.message); }
    }), true);
    assert.deepEqual(await page.$$eval('button', nodes => nodes.map(n => n.disabled)), [true, true, true]);
    assert.ok(page.requests.every(url => new URL(url).origin === base.origin), 'all requests same-origin');
    console.log('  PCM peaks', JSON.stringify({ first, second, replay, notes }));
  });

  for (const boundary of ['init', 'tick']) for (const action of ['stop', 'dispose']) {
    await test(`${action} while real ${boundary} is in flight`, async () => {
      await open(); await instrument();
      if (boundary === 'tick') await run();
      await page.evaluate(boundary => window.__probe.hold(boundary), boundary);
      if (boundary === 'init') await page.click('#run');
      await page.waitForFunction(boundary => window.__probe.gates[boundary].reached, { timeout: 20000 }, boundary);
      const before = await page.evaluate(() => window.__probe.frees);
      await page.click(`#${action}`);
      assert.equal(await page.evaluate(() => window.__probe.player.session.output.gain.value), 0, 'muted immediately');
      assert.equal(await page.evaluate(() => window.__probe.frees), before, 'runtime not freed before pending operation completes');
      if (boundary === 'tick') {
        await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 100)));
        const muted = await peak(200);
        assert.ok(muted < 0.0000001, `PCM while cleanup waits: ${muted}`);
        console.log('  muted PCM peak', muted);
      }
      await page.evaluate(boundary => window.__probe.gates[boundary].release(), boundary);
      assert.match(await state('^(Stopped|Disposed|Error:)'), action === 'stop' ? /^Stopped/ : /^Disposed/);
      await page.waitForFunction(() => !window.__probe.player.operation && !window.__probe.player.stopping);
      const snapshot = await released();
      assert.equal(snapshot.frees, boundary === 'tick' ? 1 : 0);
      if (action === 'dispose') {
        assert.equal(await page.evaluate(async () => {
          try { await window.__probe.player.run(''); return false; } catch (e) { return /disposed/.test(e.message); }
        }), true);
      } else { await run(); await page.click('#stop'); await state('^Stopped'); await released(); }
    });
  }

  for (const [kind, source, diagnostic] of [
    ['syntax', 'this is invalid !!!', /Error:.*(parse|syntax|expected|token|variable)/is],
    ['runtime', 'throw "integration runtime failure";', /Error:.*integration runtime failure/is]
  ]) await test(`${kind} snippet failure has honest UI diagnostic and cleanup; recovery works`, async () => {
    await open(); await instrument();
    await page.$eval('#source', (node, source) => { node.value = source; }, source);
    await page.click('#run'); assert.match(await state('^Error:'), diagnostic);
    await page.waitForFunction(() => !window.__probe.player.operation);
    await released();
    await page.$eval('#source', async node => { node.value = await (await fetch('snippet.vibe')).text(); });
    await run(); await page.click('#stop'); await state('^Stopped'); await released();
  });

  for (const [name, suffix, incompatible, beforeClick] of [
    ['missing VibeLang WASM', 'assets/vibelang/vibelang_wasm_bg.wasm', false, true],
    ['incompatible VibeLang WASM', 'assets/vibelang/vibelang_wasm_bg.wasm', true, true],
    ['missing scsynth worklet', 'assets/supersonic-scsynth-core/workers/scsynth_audio_worklet.js', false, false]
  ]) await test(`${name} surfaces setup failure`, async () => {
    await open(request => request.url().split('?')[0].endsWith(suffix) ? request.respond({
      status: incompatible ? 200 : 404, contentType: incompatible ? 'application/wasm' : 'text/plain',
      body: incompatible ? 'incompatible wasm bytes' : 'Missing integration fixture asset'
    }) : request.continue());
    if (!beforeClick) { await instrument(); await page.click('#run'); }
    assert.match(await state('^Error:'), /Error:.+(fetch|404|WebAssembly|magic|module|worklet|abort)/is);
    if (beforeClick) assert.equal(await page.evaluate(() => window.__probe.contexts.length), 0);
    else { await page.waitForFunction(() => !window.__probe.player.operation); await released(); }
    console.log('  diagnostic', await status());
  });

  await test('HTTP asset tree: MIME, CSP, no isolation requirement, missing/private files', async () => {
    await open();
    for (const [path, type] of [
      ['index.html', 'text/html'], ['app.mjs', 'text/javascript'], ['player.mjs', 'text/javascript'],
      ['snippet.vibe', 'text/plain'], ['assets/provenance.json', 'application/json'],
      ['assets/vibelang/env.js', 'text/javascript'], ['assets/vibelang/vibelang_wasm.js', 'text/javascript'],
      ['assets/vibelang/vibelang_wasm_bg.wasm', 'application/wasm'],
      ['assets/supersonic-scsynth/dist/supersonic.js', 'text/javascript'],
      ['assets/supersonic-scsynth-core/wasm/scsynth-nrt.wasm', 'application/wasm'],
      ...['scsynth_audio_worklet.js', 'osc_out_prescheduler_worker.js', 'osc_in_worker.js', 'debug_worker.js']
        .map(name => [`assets/supersonic-scsynth-core/workers/${name}`, 'text/javascript'])
    ]) {
      const response = await fetch(new URL(path, base), { method: 'HEAD' });
      assert.equal(response.status, 200, path); assert.equal(response.headers.get('content-type'), type, path);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      for (const directive of ["script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "connect-src 'self'", "frame-ancestors 'self'"])
        assert.ok(response.headers.get('content-security-policy').includes(directive));
      assert.equal(response.headers.get('cross-origin-embedder-policy'), null);
    }
    for (const path of ['assets/missing.wasm', '.env', 'prepare.mjs', '.prepare-cache/browser-smoke.mjs'])
      assert.equal((await fetch(new URL(path, base))).status, 404, path);
    assert.equal(await page.evaluate(() => crossOriginIsolated), false);
  });
} finally {
  await browser.close();
  console.log('SUMMARY', JSON.stringify({ passed: results.filter(x => x.pass).length,
    failed: results.filter(x => !x.pass).length, total: results.length, results }, null, 2));
  process.exitCode = results.some(x => !x.pass) ? 1 : 0;
}
