# Integration guide

Start with the [quick start](../README.md). Run all commands below from the
repository root. The complete pinned `assets/` tree is already tracked; no
preparation or build is needed to run the example.

## Integration and lifecycle

`player.mjs` exports **the example adapter**, `SnippetPlayer`. It is not an
official method/class from `vibelang-wasm`. `app.mjs` shows complete wiring:

```js
import { SnippetPlayer } from './player.mjs';
import init, * as wasm from './assets/vibelang/vibelang_wasm.js';
import { SuperSonic } from './assets/supersonic-scsynth/dist/supersonic.js';

await init(); // silent WASM load; show loading/errors in your UI
const player = new SnippetPlayer({ wasm, SuperSonic, onError: showError });
runButton.onclick = async () => {
  try { await player.run(editor.value); } catch (error) { showError(error); }
};
stopButton.onclick = async () => {
  try { await player.stop(); } catch (error) { showError(error); }
};
// When removing the embed or changing route:
await player.dispose();
```

Call `run()` directly inside a deliberate click/tap handler. It creates and
resumes an AudioContext before awaiting network/initialization. Disable Run
while its promise is pending; overlapping Runs reject. Stop/Dispose can cancel
pending initialization; cancellation rejects Run with `AbortError`. Await
Stop/Dispose before creating a replacement adapter. The demo handles those
promises and shows compile, load, tick and scsynth `/fail` errors with textContent.

The real pinned WASM exports are `VibelangRuntime` and the legacy parse-only
`VibelangEngine`; use the former for audio. In order, the adapter:

1. Initializes Supersonic with explicit same-origin WASM/worker paths and an
   explicitly owned AudioContext/output gain. `autoConnect: false` keeps
   initialization muted.
2. Installs `window.vibelangBridge`, the actual import boundary used by the
   WASM backend: `sendOsc`, `loadSynthdef`, `isReady`, `getSampleRate` and the
   buffer hooks. It awaits `send()` promises rather than reporting success early.
3. Loads `VibelangRuntime.getSystemSynthdefs()` via OSC `/d_recv`, then awaits
   `SuperSonic.sync()`. These include the VibeLang routing/system synthdefs.
4. Calls `new VibelangRuntime()`, `await runtime.init()`,
   `await runtime.execute(text)` and checks the returned `success/error`.
   Execution also delivers inline user synthdefs through the bridge.
5. Drains `tick()`, synchronizes synthdef loading, calls `start()` and drives
   **one awaited tick at a time** through requestAnimationFrame.
6. For replacement/Stop/Dispose: mutes immediately, cancels the frame, waits an
   in-flight tick, calls `stopAll()` then `tick()` to drain Stop, calls
   wasm-bindgen `free()`, and awaits Supersonic `destroy()`/AudioContext `close()`.
   Cleanup continues if a stop/free step fails, and reports aggregate failures.

The adapter closes `SuperSonic.node.input.port` before destroying the transport
to prevent a 0.25.5 late worklet-debug callback accessing a cleared transport.
After a session is muted and closing, late OSC error replies (including stale
note-offs) cannot restart cleanup; errors thrown by cleanup calls still propagate.
While playing, this pinned runtime can send `gate=0` after an envelope already
freed its node. The adapter accepts only a matching `/n_set` "Node N not found"
reply for a gate release it actually sent (bounded to 256 recent IDs). Other
missing-node/synthdef and OSC failures still stop playback and surface in the UI.

In this snapshot `stop()`/`stopAll()` enqueue transport messages, and
`execute()` can log some backend failures without returning `success: false`.
The adapter therefore monitors bridge failures and Supersonic error/OSC `/fail`
events too. It does not promise atomic rollback or seamless hot reload.
Destroying the whole audio session makes replay/replacement deliberately
simple. It also removes sustaining nodes, worker timers and queued audio.

Only **one adapter per window** may own `vibelangBridge`. Separate independent
players into separate iframe realms. On unmount, explicitly await dispose;
`pagehide` is a best-effort fallback because browsers do not await unload work.

## Required asset tree

```text
assets/
  vibelang/                    # matching generated pair + timing shim
    vibelang_wasm.js
    vibelang_wasm_bg.wasm
    env.js
    package.json
  supersonic-scsynth/          # pinned npm client incl. LICENSE/README
    dist/supersonic.js
  supersonic-scsynth-core/     # pinned npm core incl. LICENSE/README
    wasm/scsynth-nrt.wasm
    workers/scsynth_audio_worklet.js
    workers/osc_out_prescheduler_worker.js
    workers/osc_in_worker.js
    workers/debug_worker.js
  provenance.json
  THIRD_PARTY_NOTICES.md
```

Keep the complete core worker directory even though postMessage mode uses
fewer workers than SAB mode. Do not mix client and core versions. Optional
`supersonic-scsynth-synthdefs`/`supersonic-scsynth-samples` packages are **not**
used: the inline demo and system synthdefs come from VibeLang, not an external
`synthdefs/` directory. Sample/buffer hooks deliberately reject in this minimal
adapter. Adding sample playback requires real `loadSample()`/allocation
completion metadata, buffer cleanup and separate asset/license handling;
do not return fabricated frame/channel counts or use server filesystem paths.

## Hosting and embedding

The included Node server binds only `127.0.0.1`, serves the example/public
assets, and sets the demonstrated CSP plus `X-Content-Type-Options: nosniff`.
Read the documentation and view preview media in the checkout or on GitHub;
the local server does not serve them. For deployment, serve this directory
as static files over HTTPS and preserve relative paths, including when served
from a subdirectory. Do not open `index.html` with `file://`.

| Item | Required behavior |
| --- | --- |
| JavaScript modules, worklet, workers | `Content-Type: text/javascript` (or `application/javascript`); never SPA HTML fallbacks |
| Both WASM binaries | `Content-Type: application/wasm`; successful binary response, no auth redirect |
| Snippet / JSON | `text/plain` / `application/json`; same-origin fetch allowed |
| Audio | Secure context; explicit gesture; iframe `allow="autoplay"` when embedded |
| CSP | `script-src 'self' 'wasm-unsafe-eval'`; `worker-src 'self'`; `connect-src 'self'`; external local stylesheet allowed by `style-src 'self'` |
| Frames | Demo uses `frame-ancestors 'self'`; the host must set the actual allowed parent origin in the HTTP CSP |
| Caching | Example server uses `no-store`; production should release/cache the entire pinned tree together under a versioned URL |

`default-src 'self'; object-src 'none'; base-uri 'none'` completes the demo CSP.
There are no inline scripts, import maps, blob workers or CDN requests with
the bundled assets. If you introduce cross-origin workers/CDNs, revisit CORS,
CSP and resource policy; the same-origin configuration avoids those requirements.

This example explicitly selects Supersonic **postMessage** mode: neither
SharedArrayBuffer nor cross-origin isolation nor COOP/COEP is required. A
switch to `mode: 'sab'` requires `crossOriginIsolated === true`,
`Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp`, plus compatible resource policies
throughout the page/frame chain and `allow="cross-origin-isolated; autoplay"`
delegation for an applicable cross-origin iframe. This example does not
qualify SAB mode or iframe policies on a host site.

For a same-origin trusted embed, the host may use
`<iframe src="/wasm-embed/" allow="autoplay"></iframe>` after allowing its parent
in frame-ancestors. If adding iframe sandboxing, scripts/workers need
`allow-scripts` and a nonopaque origin (`allow-same-origin`); place untrusted
content on a separate origin rather than treating these same-origin sandbox
flags as a security boundary.

## Asset preparation (maintenance only)

Skip this section for normal use. `assets/` is committed and ready to serve.
Preparation downloads are cached in the ignored `.prepare-cache/` directory. Do not rebuild or replace the pinned runtime
as a setup step.

For a deliberate restoration of the same assets, `prepare.mjs` requires
Node 22+, `tar`, and access to two pinned npm tarballs. Supply a complete,
matching prebuilt snapshot in a directory of your choice:

```sh
node prepare.mjs --vibelang-dist /path/to/matching/landing-page/dist
```

That external snapshot must contain `vibelang_wasm.bd3eae99.js.map` and
`vibelang_wasm_bg.abeeb888.wasm`; it is not needed by recipients of this
repository. The source map contains the matching original generated glue
and timing shim. Preparation extracts their text, downloads the pinned
Supersonic client/core without npm lifecycle scripts, and replaces `assets/`.
It builds nothing and fails on missing files or incorrect hashes instead of
falling back to a build.

`assets-lock.json` pins both input files and the extracted JS/WASM/shim by
SHA-256, plus the npm tarballs by SHA-512. `assets/provenance.json` records
those pins and the only glue adaptation: `from 'env'` becomes
`from './env.js'`. WASM bytes stay unchanged. Review any restoration diff
before committing; keep the coherent JS/WASM/worklet/worker tree together.

To transfer the tracked example, choose an archive path outside the checkout:

```sh
git archive --format=tar.gz --output=/path/to/vibelang-integration-guide.tar.gz HEAD
```

Unpack into an empty directory and run `node serve.mjs 8080`. This includes
tracked assets, tests, documentation, provenance and package licenses without
local caches or `.git`. The license terms in THIRD_PARTY_NOTICES.md apply to copies.

## Verification

Run the existing complete Node suite from the repository root:

```sh
node --test test.mjs
```

The delivered baseline passed **16/16 Node tests** and **11/11 Chromium
integration scenarios**. These are historical results for the pinned runtime
and original adapter, not coverage of other versions or browsers. Reuse the
browser result while runtime, adapter, UI and hosting inputs stay unchanged;
a documentation/media edit does not require repeating that gate. Run the
complete Node suite after maintenance and collect its final summary before
repairing failures.

## Scope, provenance and limits

This standalone example was exported from `examples/wasm-embed` at VibeLang
commit `fd12ebcc3a8c42d9948d1fac8ac85c4c8770f654`; its earlier implementation
baseline was `90ea46c4971a416bf65cc9f9b4fef4c8bb5a10b8`. Those are source
history references, not paths required in this repository.

The reused prebuilt artifacts were observed in a VibeLang `landing-page/dist`
snapshot on 2026-11-15 and report **0.3.0**. The WASM is byte-identical to the
one served by the playground at https://vibelang.org (checked 2026-11-22). Its
Rust build commit was not recorded and a dependency notice inventory is not
included. It is not a build of the implementation baseline and does not
establish native **0.5.0** parity; 0.5 has a newer scripting API and no browser
build yet.
Use the content hashes in [assets-lock.json](../assets-lock.json) and
[assets/provenance.json](../assets/provenance.json) as the compatibility pin.
Supersonic is exactly **0.25.5**; both npm packages identify gitHead
`b65b83377844519779f7de3dc21b944df3feeda7`.

A different VibeLang source-tree `landing-page/src/wasm` snapshot parsed this
phrase but emitted no note events in the original local bridge probe; it is
not an interchangeable replacement. Keep the notices, original package
licenses and provenance with every copy. See
[THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) for authorship and license
terms, including the GPL core and the missing dependency notice inventory of
the VibeLang binary. Satisfy the applicable licenses when you redistribute the
binaries; this example does not supply a complete corresponding-source
distribution.

The scoped tests check this actual WASM pair's loading/parsing and scheduled
note emission through a mock bridge, adapter
lifecycle/cancellation/failure cleanup, and HTTP MIME/CSP/asset delivery.
Node tests do not establish audible output. `browser-test.mjs` supplies the
separate browser integration gate described below. Native audio/JACK, MIDI,
Link, microphone, file I/O, arbitrary imports, plugin parity, mobile/browser coverage and production
deployment are outside this example's qualification.

For a future upload product, store bounded UTF-8 snippet text separately from
audio assets; never inject uploaded text as HTML/JavaScript or execute it on
your backend. Keep evaluation away from account cookies/secrets in a dedicated
origin/iframe, allowlist asset fetches, cap text size, and provide a wall-clock
watchdog that removes/recreates a stuck iframe. Rhai evaluation runs on the UI
thread here: Stop cannot interrupt an infinite synchronous script, and an
in-page timer is not an effective watchdog for a blocked thread. This demo
has no upload endpoint, authentication or durable storage and does not claim
to sandbox hostile programs.

## Optional browser integration tests

Serve this repository with `node serve.mjs 8080`. In a separate
terminal, run the harness with **already installed** Puppeteer and Chromium
test tooling (neither is a runtime dependency of the example):

```sh
PUPPETEER_MODULE=/absolute/path/to/puppeteer/lib/esm/puppeteer/puppeteer.js \
CHROMIUM_PATH=/usr/sbin/chromium \
node browser-test.mjs http://localhost:8080/
```

If `puppeteer` is already resolvable by Node, omit `PUPPETEER_MODULE`.
The trailing slash in the target URL is required. The harness uses one
headless Chromium, visits cases sequentially, closes it on completion, and
leaves the independently started server running for its owner to stop.
It reports every scenario through a final pass/fail summary and nonzero exit
on failure. It never starts a build or changes the served files.

The 11 scenarios cover silent load/edit, actual scheduled note OSC and
nonzero output PCM, active replacement with an edited pitch/tempo, Stop
silence/context closure, replay, terminal disposal, syntax/runtime failures
and recovery, missing/incompatible WASM, missing worklet, and MIME/CSP delivery.
Deterministic gates hold completion of real initialization/tick promises to
exercise early Stop/Dispose; the tick cases measure muted PCM while cleanup
waits. Instrumentation also checks runtime frees, closed contexts, terminated
workers, at most one initialized engine, bridge release, same-origin requests
and absence of uncaught errors/CSP violations. PCM is an in-browser signal
measurement, not an audible-device or cross-browser claim.

## Demo media

[Ready](media/player-ready.png) and [playing](media/player-playing.png) are
actual Chromium screenshots of this example. The
[20-second MP4](media/run-edit-replay.mp4)
shows Run at 108 BPM, Stop, a tempo edit to 132 BPM, and replay.
The clip ends during replay. Sparse screen capture delays the visible Stop
status until the editor gains focus; the recorded audio stops immediately.
It is 1280×720 H.264 with AAC audio captured from the browser's actual Web
Audio output, without a microphone or physical audio route. A capture-only
ScriptProcessor tap recorded 48 kHz stereo PCM from the output gain; the
video uses AAC encoded from that PCM, with no generated or substituted audio.
The video crops page margins and the footer, retaining the editor, controls
and status. The recording uses the bundled `snippet.vibe`; the edited tempo is temporary and does not
change that file. The capture demonstrates one local browser session, not
hardware output or broad browser compatibility.
