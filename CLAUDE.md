# CLAUDE.md — VibeLang integration guide

The standalone browser example is at the repository root. Start it with
`node serve.mjs 8080` and open http://localhost:8080. The assets are bundled
for an offline first run. README.md is the quick start and media preview.
`docs/integration.md` covers the embedding API, hosting, asset restoration and
verification.

## Source and scope

- The example originated in `examples/wasm-embed` of VibeLang. It now bundles
  the exact v0.5.0 tag (`b55f791f8294874b0a6b85f53e61c362c0cc7c38`) and the
  SuperSonic client and core 0.25.5 npm releases. Keep the matching glue,
  WASM, worklet and worker assets together. See `assets-lock.json` for pins
  and `docs/integration.md` for the upstream build and restoration commands.
- Preparation is an optional maintenance operation. `.prepare-cache/` holds
  downloads and temporary inputs. Keep caches, dependencies, credentials and
  local test output out of Git.
- `docs/media/` shows the actual demo. Refresh it from a running build when
  changing the pinned runtime or the player experience.
- Keep `THIRD_PARTY_NOTICES.md`, `licenses/`, package license files and asset
  provenance together. Separate the pinned core's corresponding-source
  review from any decision about opening the private Git history.

## Development and verification

Use conventional commits. Run `node --test test.mjs` and collect its final
summary before making fixes. Run the full browser harness for changes to the
runtime, adapter, UI or hosting inputs. Use `bigbuild` for browser matrices.
Test counts and coverage are recorded in `docs/integration.md`.
