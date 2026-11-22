# CLAUDE.md — VibeLang integration guide

This standalone public repository contains the prepared browser example
at its root. README.md is the concise quick start and media preview; detailed
integration, lifecycle, assets, hosting and verification live in
`docs/integration.md`. Start the example with
`node serve.mjs 8080` and open http://localhost:8080. No install or build is
needed for the bundled assets.

## Source and scope

- Exported without monorepo history from `examples/wasm-embed` at immutable
  VibeLang commit `fd12ebcc3a8c42d9948d1fac8ac85c4c8770f654` in
  `vibelang-wasm-embed-20261115-c9491591`.
- The initial export preserved all 31 tested package files byte-for-byte from
  `vibelang-wasm-embed-20261115-c9491591-partner-tested.tar.gz`, SHA-256
  `c533fca82a880cfccb984c3625242ab1232e2a23ca8da48307520fb0e99020ce`.
  Only this file and `.gitignore` were added in that initial export. Subsequent
  documentation/media changes leave the tested runtime, adapter, UI and server
  unchanged.
- The complete `assets/` tree is tracked and ready to serve. Preparation is an
  optional maintenance operation documented in `docs/integration.md`; it is
  not part of the quick start. Preparation downloads in `.prepare-cache/`
  stay ignored.
- `docs/media/` contains two actual UI screenshots and one compact MP4 demo.
  Preserve actual capture provenance and describe the audio honestly.
- Runtime 0.3.0 and Supersonic 0.25.5 are pinned evaluation inputs. The WASM is
  byte-identical to the one served at https://vibelang.org (checked 2026-11-22);
  its build revision was not recorded and no dependency notice inventory is
  included. Keep provenance, notices and package licenses together; README.md
  and `docs/integration.md` link to THIRD_PARTY_NOTICES.md for redistribution
  limitations. The example does not qualify native 0.5.0 or binary redistribution.

## Development and verification

Use conventional commits on `main`. Keep documentation and project context
current. Preserve coherent runtime/glue/worklet/worker assets and content pins;
do not replace or rebuild them as a packaging step. Keep caches, dependencies,
credentials and local test output out of Git.

Run the complete scoped suite with `node --test test.mjs`; collect its final
summary before making fixes. The delivered package passed 16 Node tests and
11 Chromium integration scenarios. Browser evidence remains applicable while
the tested inputs are unchanged; repeat browser testing only for a material
change. The optional browser harness and hosting requirements are in
`docs/integration.md`. Do not add mirror tests for documentation/media edits.
