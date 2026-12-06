# VibeLang browser integration guide

Play and edit a VibeLang phrase in your browser. This framework-free example
bundles the VibeLang **0.5.0** WebAssembly runtime and SuperSonic **0.25.5**.
The page runs offline on localhost with the included assets.

## Quick start

From the repository root, run this with **Node 22 or later**:

```sh
node serve.mjs 8080
```

Open [localhost:8080](http://localhost:8080/) in a modern desktop browser and
select **Run / Replay**. Keep the volume low, then try changing `108` to `132`
or replacing `C4` with `D4`. Run again to hear the edit. **Stop** ends playback
and **Dispose** releases the player until you reload the page.

![The snippet player running VibeLang 0.5.0 at 108 BPM](docs/media/player-playing.png)

[Embed the player and host its assets](docs/integration.md) ·
[Bundled sources, licenses and distribution status](THIRD_PARTY_NOTICES.md)
