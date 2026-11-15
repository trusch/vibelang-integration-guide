# CLAUDE.md — VibeLang integration guide

This standalone private review repository contains the prepared browser example
at its root. README.md is the integration guide; start the prepared example with
`node serve.mjs 8080` and open http://localhost:8080. No install or build is
needed for the bundled assets.

## Source and scope

- Exported without monorepo history from `examples/wasm-embed` at immutable
  VibeLang commit `fd12ebcc3a8c42d9948d1fac8ac85c4c8770f654` in
  `vibelang-wasm-embed-20261115-c9491591`.
- All 31 tested package files were preserved byte-for-byte from
  `vibelang-wasm-embed-20261115-c9491591-partner-tested.tar.gz`, SHA-256
  `c533fca82a880cfccb984c3625242ab1232e2a23ca8da48307520fb0e99020ce`.
  Only this file and `.gitignore` were added for the standalone repository.
- The prepared `assets/` tree is intentionally tracked here. README references
  to untracked assets describe the original source preparation workflow.
- Runtime 0.3.0 and Supersonic 0.25.5 are pinned evaluation inputs. The original
  VibeLang binary build revision and complete dependency notice inventory are
  unknown. Keep provenance, notices and package licenses together; README.md
  and THIRD_PARTY_NOTICES.md document redistribution limitations. The example
  does not qualify native 0.5.0 or public/partner binary redistribution.

## Development and verification

Use conventional commits on `main`. Keep documentation and project context
current. Preserve coherent runtime/glue/worklet/worker assets and content pins;
do not replace or rebuild them as a packaging step. Keep caches, dependencies,
credentials and local test output out of Git.

Run the complete scoped suite with `node --test test.mjs`; collect its final
summary before making fixes. The delivered package passed 16 Node tests and
11 Chromium integration scenarios. Browser evidence remains applicable while
the tested inputs are unchanged; repeat browser testing only for a material
change. The optional browser harness and hosting requirements are in README.md.
