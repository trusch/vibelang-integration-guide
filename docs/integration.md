# Integration guide

## From first audio to your own page

Follow the [quick start](../README.md) and run the supplied [snippet.vibe](../snippet.vibe).
It defines a sine tone, sets 108 BPM, and loops four notes. Change `C4` to `D4`
or `set_tempo(108)` to `set_tempo(132)` and press **Run / Replay** to hear a
fresh session. The page loads quietly and stops playback when hidden.

To embed the full demo, host `index.html`, `app.mjs`, `style.css`, `snippet.vibe`,
`player.mjs` and `assets/` together. See [hosting](#hosting-and-embedding) for
headers and iframe setup. To use your own controls, keep `player.mjs` next to
`assets/` and load an external module like the one below. Use a textarea with
`id="source"`, a status element with `id="status"` and `role="status"`, and
buttons with `id="run"` and `id="stop"` (initially `disabled`). Put the starting
VibeLang text in the textarea or fetch `snippet.vibe` as [app.mjs](../app.mjs) does.

```js
import { SnippetPlayer } from './player.mjs';
import init, * as wasm from './assets/vibelang/vibelang_wasm.js';
import { SuperSonic } from './assets/supersonic-scsynth/dist/supersonic.js';

const run = document.querySelector('#run');
const stop = document.querySelector('#stop');
const source = document.querySelector('#source');
const status = document.querySelector('#status');
const report = (message) => { status.textContent = message; };
const onError = (error) => {
  if (error.name !== 'AbortError') report(`Error: ${error.message}`);
};

try {
  await init();
  const player = new SnippetPlayer({ wasm, SuperSonic, report, onError });
  let pending = 0;
  async function perform(action) {
    pending++;
    run.disabled = true;
    try { await action(); }
    catch (error) { onError(error); }
    finally { run.disabled = --pending > 0 || player.disposed; }
  }
  run.onclick = () => perform(() => player.run(source.value));
  stop.onclick = () => perform(async () => {
    await player.stop();
    report('Stopped. Press Run to replay.');
  });
  addEventListener('pagehide', () => { void player.dispose().catch(onError); });
  run.disabled = stop.disabled = false;
  report('Ready. Press Run to start audio.');
  // In a routed app, await player.dispose() in the host's unmount path.
} catch (error) {
  onError(error);
}
```

### Lifecycle and delivery

`SnippetPlayer` is the guide's adapter. Call `run()` directly in a click or tap
handler so it can create and resume the AudioContext while the gesture is
active. The adapter rejects overlapping runs. Stop and Dispose can cancel a
pending Run, which rejects with `AbortError`. Await teardown before mounting
another player in the same window. The full demo also handles visibility
changes and exposes a Dispose control.

The adapter drives the pinned `VibelangRuntime` audio API in this order:

1. Start SuperSonic with same-origin WASM and worker URLs, an owned
   AudioContext and a muted output gain. `autoConnect: false` lets the adapter
   control the connection to the output.
2. Install `window.vibelangBridge` with `sendOsc`, `loadSynthdef`, `isReady`,
   the audio clock and sample rate, and the buffer hooks. Await `send()` to
   observe transport errors.
3. Send `VibelangRuntime.getSystemSynthdefs()` through `/d_recv`, await
   `SuperSonic.sync()`, then construct and initialize the runtime.
4. Call `execute(text)` and check `success` and `error`. On success, run
   `tick()` to drain definition loads and the state change, synchronize
   SuperSonic, then queue `start()` and tick again. Drive playback with one
   awaited tick per animation frame.
5. For replacement, Stop or Dispose, mute immediately, cancel the pending
   frame, await any in-flight tick, then call `stopAll()` and drain it with
   `tick()`. Free the WASM runtime and await audio teardown. Releasing the
   audio session removes sustaining nodes, workers and queued audio.

The adapter closes `SuperSonic.node.input.port` before destroying the transport
to prevent a 0.25.5 late worklet-debug callback accessing a cleared transport.
After a session is muted and closing, late OSC error replies (including stale
note-offs) cannot restart cleanup; errors thrown by cleanup calls still propagate.
While playing, this pinned runtime can send `gate=0` after an envelope already
freed its node. The adapter accepts only a matching `/n_set` "Node N not found"
reply for a gate release it actually sent (bounded to 256 recent IDs). Other
missing-node/synthdef and OSC failures still stop playback and surface in the UI.

`execute()` evaluates the text and queues its definitions and state. A
successful result reports `evaluated: true`, `delivery: 'queued'` and
`application: 'pending'`. A later `tick()` processes the queue. A reload
failure during application is logged to the browser console with `[vibelang]`
and can leave the prior state running in a long-lived runtime. The result
from `execute()` carries no apply receipt. Bridge failures and SuperSonic
`/fail` events are monitored separately. `stopAll()` queues transport Stop;
full teardown is what releases the audio nodes in this adapter.

Only **one adapter per window** may own `vibelangBridge`. Separate independent
players into separate iframe realms. On unmount, explicitly await dispose;
`pagehide` is a best-effort fallback because browsers do not await unload work.

## Required asset tree

```text
assets/
  vibelang/                    # matching wasm-bindgen pair
    vibelang_wasm.js
    vibelang_wasm_bg.wasm
    package.json
  supersonic-scsynth/          # pinned npm client incl. LICENSE/README
    dist/supersonic.js
  supersonic-scsynth-core/     # pinned npm core incl. LICENSE/README
    wasm/scsynth-nrt.wasm
    workers/scsynth_audio_worklet.js
    workers/osc_out_prescheduler_worker.js
    workers/osc_in_worker.js
    workers/debug_worker.js
  licenses/                   # license texts and dependency notices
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

This example explicitly selects SuperSonic **postMessage** mode: neither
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
Preparation caches downloads in the ignored `.prepare-cache/` directory.

### Restore the verified assets

Run this from the root of an authorized Git checkout of the private guide.
A full clone of the guide history containing this change includes the archive
commit below. If you have a shallow checkout, obtain that commit first. You
need Node 22+, `tar`, and access to the two pinned npm tarballs on a cache miss.

```sh
(
  set -eu
  bundle_commit=ebb03e58d746c7e1761cc12a81ad613e1536ad42
  restore_dir=$(mktemp -d)
  trap 'rm -rf -- "$restore_dir"' EXIT
  git archive --format=tar --output="$restore_dir/vibelang-pair.tar" "$bundle_commit" \
    assets/vibelang/vibelang_wasm.js assets/vibelang/vibelang_wasm_bg.wasm
  tar -xf "$restore_dir/vibelang-pair.tar" -C "$restore_dir"
  node prepare.mjs --vibelang-pkg "$restore_dir/assets/vibelang"
)
```

Git supplies the exact pair even when the checkout's `assets/` is missing.
The temporary directory holds the pair outside the `assets/` tree that
preparation replaces. Preparation copies the pair unchanged and downloads the
pinned SuperSonic client/core tarballs without running npm lifecycle scripts.
It verifies both JS/WASM SHA-256 hashes and both tarball SHA-512 hashes before
replacing `assets/`, and includes the license material and provenance.

`assets/provenance.json` is a copy of [assets-lock.json](../assets-lock.json).
Review any restoration diff before committing and keep the matching
JS/WASM/worklet/worker tree together.

### Transfer the bundled example

To transfer the tracked example, choose an archive path outside the checkout:

```sh
git archive --format=tar.gz --output=/path/to/vibelang-integration-guide.tar.gz HEAD
```

Unpack into an empty directory and run `node serve.mjs 8080`. This includes
tracked assets, tests, documentation, provenance and package licenses without
local caches or `.git`. The license terms in THIRD_PARTY_NOTICES.md apply to copies.

### Build VibeLang locally from the pinned source

The source is VibeLang tag `v0.5.0`, peeled commit
`b55f791f8294874b0a6b85f53e61c362c0cc7c38`. The checkout includes `Cargo.lock`,
the DSP generator and the embedded `.vibe` standard library. The bundle was
built from a frozen export with Rust **1.98.0** (`88d9e12ae178fab0fb5cc050a94da85685d449ea`,
LLVM 22.1.8), Cargo **1.98.0**, `wasm-bindgen-cli` **0.2.105** (matching
`Cargo.lock`), and Binaryen **117**. Install the `wasm32-unknown-unknown` target
and put the specified tools on `PATH`. Use an empty working directory outside
any existing checkout:

```sh
git clone https://github.com/trusch/vibelang.git vibelang-source
git -C vibelang-source checkout --detach b55f791f8294874b0a6b85f53e61c362c0cc7c38
test "$(git -C vibelang-source rev-parse 'v0.5.0^{}')" = \
  b55f791f8294874b0a6b85f53e61c362c0cc7c38
mkdir -p src pkg
git -C vibelang-source archive HEAD | tar -xf - -C src
export CARGO_TARGET_DIR="$PWD/wasm-target"
(cd src && CARGO_INCREMENTAL=1 CARGO_BUILD_JOBS=4 \
  cargo build --locked --release --target wasm32-unknown-unknown -p vibelang-wasm)
wasm-bindgen --target web --out-name vibelang_wasm --out-dir pkg \
  "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/vibelang_wasm.wasm"
wasm-opt -Os pkg/vibelang_wasm_bg.wasm -o pkg/vibelang_wasm_bg.opt.wasm
mv pkg/vibelang_wasm_bg.opt.wasm pkg/vibelang_wasm_bg.wasm
sha256sum pkg/vibelang_wasm.js pkg/vibelang_wasm_bg.wasm
```

An independent build completed with these tool versions and produced the
SHA-256 hashes below. Both differ from the pins in `assets-lock.json`, and
`prepare.mjs` rejected each rebuilt file in separate checks.

| File | Independent build SHA-256 |
| --- | --- |
| `vibelang_wasm.js` | `96405164a4d7754d929581e96fa018e81c8b6d7082db06f72a7f627944ab8701` |
| `vibelang_wasm_bg.wasm` | `df167cdd7558f42e908655d0643a01ab0db551cfc7ed7b73a380839f8c14387c` |

Use this recipe for provenance and local builds. For the pinned distribution
bytes, follow [Restore the verified assets](#restore-the-verified-assets).
For SuperSonic source and publication prerequisites, see
[the bundled component notices](../THIRD_PARTY_NOTICES.md).

## Browser runtime scope

Use `VibelangRuntime` for audio and `VibelangRuntime.checkSyntax(text)` for
syntax checks. The legacy `VibelangEngine` evaluates scripts and collects
definitions without an audio scheduler. Single-script `execute(text)` can
import the embedded standard library, for example
`import "stdlib/drums/kicks/kick_808.vibe";`. The raw runtime also exports
`executeProject(files, entry)` for relative imports between files supplied as
an in-memory path-to-text map. This one-textarea demo uses `execute(text)`.

File system, native recording, MIDI, Ableton Link and SFZ are outside this
browser build. The adapter rejects sample/buffer hooks, and some standard
library instruments depend on UGens unavailable in the pinned SuperSonic
engine. See the [tagged WASM implementation][wasm-source] for the exports.

For a future upload product, store bounded UTF-8 snippet text separately from
audio assets; never inject uploaded text as HTML/JavaScript or execute it on
your backend. Keep evaluation away from account cookies/secrets in a dedicated
origin/iframe, allowlist asset fetches, cap text size, and provide a wall-clock
watchdog that removes/recreates a stuck iframe. Rhai evaluation runs on the UI
thread here: Stop cannot interrupt an infinite synchronous script, and an
in-page timer is not an effective watchdog for a blocked thread. This demo
has no upload endpoint, authentication or durable storage and does not claim
to sandbox hostile programs.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Page never reaches Ready | Use localhost or HTTPS. In Network, check that the JS, WASM and `snippet.vibe` URLs return the expected files and MIME types. Keep the glue and WASM together from one build. |
| Run fails during audio initialization | Check for AudioWorklet and module Worker support. Check the core WASM and worker URLs, the Console, and the host's CSP. |
| Playing but quiet | Start with the unedited snippet. Check output volume, whether the page is visible, and whether the AudioContext is running after the click. |
| Script error or scsynth `/fail` | Read the player status and Console. Check the import or synthdef name and the availability of its UGens in the browser engine. |

## Verification

The final-tag bundle passed **16 Node tests** and **11 Chromium scenarios**
on December 6, 2026 (Node 22.22.1 and Chromium 153.0.8010.36).

Run the complete Node suite from the repository root:

```sh
node --test test.mjs
```

The tests cover runtime loading, syntax, queued note OSC through a mock
bridge, adapter lifecycle and HTTP delivery. The browser harness measures PCM
and exercises replacement, Stop, replay, Dispose, cancellation, failure
recovery, worker cleanup, same-origin requests and MIME/CSP. These checks cover
this pinned pair and desktop Chromium.

Serve the example with `node serve.mjs 8080`. In a second terminal, run the
harness with Puppeteer installed separately and a Chromium executable:

```sh
PUPPETEER_MODULE=/absolute/path/to/puppeteer/lib/esm/puppeteer/puppeteer.js \
CHROMIUM_PATH=/usr/sbin/chromium \
node browser-test.mjs http://localhost:8080/
```

Omit `PUPPETEER_MODULE` if Node can resolve `puppeteer`. Keep the trailing slash
on the base URL. The harness completes all scenarios, closes its Chromium
instance and returns nonzero if any case fails. Stop the server separately.
PCM measurement covers browser output samples. Native audio, mobile browsers,
audio devices and any production host are outside these tests.

## Demo media

[Ready](media/player-ready.png) and [playing](media/player-playing.png) show
the included demo in Chromium with the final VibeLang 0.5.0 build.
[Watch the six-second demo with browser audio](media/player-demo.webm).

[wasm-source]: https://github.com/trusch/vibelang/blob/b55f791f8294874b0a6b85f53e61c362c0cc7c38/crates/vibelang-wasm/src/lib.rs
