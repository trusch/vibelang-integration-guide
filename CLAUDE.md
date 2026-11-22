# CLAUDE.md — VibeLang integration guide

This standalone public repository contains the prepared browser example
at its root. README.md is the concise quick start and media preview; detailed
integration, lifecycle, assets, hosting and verification live in
`docs/integration.md`. Start the example with
`node serve.mjs 8080` and open http://localhost:8080. No install or build is
needed for the bundled assets.

## Source and scope

- The example was first exported from `examples/wasm-embed` of the VibeLang
  repository with a 0.3.0 runtime. Since 2026-11-22 it bundles the 0.5.0
  runtime built from VibeLang commit `32b2a365739e9c91887da7bf88d2faaac0688013`; build commands are in
  `docs/integration.md`, hashes in `assets-lock.json`.
- The complete `assets/` tree is tracked and ready to serve. Preparation is an
  optional maintenance operation documented in `docs/integration.md`; it is
  not part of the quick start. Preparation downloads in `.prepare-cache/`
  stay ignored.
- `docs/media/` contains two actual UI screenshots taken with the 0.5.0
  runtime. The earlier demo video showed 0.3.0 and was removed.
- Runtime 0.5.0 and Supersonic 0.25.5 are pinned. No dependency notice
  inventory for the Rust crates in the WASM is included. Keep provenance,
  notices and package licenses together; README.md and `docs/integration.md`
  link to THIRD_PARTY_NOTICES.md.

## Development and verification

Use conventional commits on `main`. Keep documentation and project context
current. Preserve coherent runtime/glue/worklet/worker assets and content pins;
do not replace or rebuild them as a packaging step. Keep caches, dependencies,
credentials and local test output out of Git.

Run the complete scoped suite with `node --test test.mjs`; collect its final
summary before making fixes. With the 0.5.0 runtime the package passed 16 Node
tests and 11 Chromium integration scenarios (2026-11-22). Browser evidence remains applicable while
the tested inputs are unchanged; repeat browser testing only for a material
change. The optional browser harness and hosting requirements are in
`docs/integration.md`. Do not add mirror tests for documentation/media edits.
