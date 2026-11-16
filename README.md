# VibeLang snippet player

A small, framework-free example: editable Rhai/VibeLang text → a WASM
scheduler → Supersonic's scsynth AudioWorklet. The runtime and audio assets
are bundled; no install, bundler or build is needed.

## Quick start

Use **Node 22+** and a modern desktop browser with WebAssembly, Web Audio,
AudioWorklet and module Workers. From this repository's root:

```sh
node serve.mjs 8080
```

Open **http://localhost:8080/** and keep your volume low.

- **Run / Replay** starts the snippet. Edit its notes or tempo, then Run again
  to replace the previous session.
- **Stop** releases playback. Run starts a fresh session.
- **Dispose** releases the player permanently; reload the page to use it again.

Loading and editing are silent. The inline synthesizer needs no sample
library. Switching to a hidden tab stops playback.

## Preview

Ready to run:

![Ready: editable snippet and Run, Stop and Dispose controls](docs/media/player-ready.png)

Playing — click the thumbnail for the demo:

[![Playing: VibeLang 0.3.0 at 108 BPM](docs/media/player-playing.png)](docs/media/run-edit-replay.mp4)

[Watch the 20-second demo](docs/media/run-edit-replay.mp4): Run, playback,
Stop, edit to 132 BPM, replay. 720p MP4 with actual browser-captured audio.

## Integration

See [docs/integration.md](docs/integration.md) for the adapter API, lifecycle,
asset layout, hosting/CSP, optional asset restoration and verification.
`player.mjs` supplies the example `SnippetPlayer` adapter; `app.mjs` wires it
to the page.

The bundle pins **VibeLang runtime 0.3.0** and **Supersonic 0.25.5**. It makes
no native 0.5.0 parity claim. The original VibeLang binary build revision and
complete dependency notices are unknown; resolve these before redistribution.
Keep [provenance](assets/provenance.json),
[notices](THIRD_PARTY_NOTICES.md) and the original package licenses together.
