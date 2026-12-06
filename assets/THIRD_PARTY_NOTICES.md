# Bundled components and sources

Keep these notices, `licenses/`, package `LICENSE` files and `provenance.json`
with the browser assets. A prepared `assets/` directory includes copies of this
notice and the license texts for static hosting.

## VibeLang 0.5.0

The guide example and the VibeLang source in the JavaScript/WASM pair are
available under MIT OR Apache-2.0. The texts are in `licenses/vibelang/`.
The runtime is built from tag `v0.5.0`, commit
`b55f791f8294874b0a6b85f53e61c362c0cc7c38`. The exact source includes
`Cargo.lock`, the DSP build inputs and the embedded `.vibe` standard library.
[Exact VibeLang source archive][vibelang-source]. Its observed SHA-256 is
`cfd05d2708686323ba21b213649d3e6c6afe3f9a17cb655a1624f9ca61b82a84`.

`licenses/vibelang/wasm-dependencies.txt` records the Cargo packages used in
the locked wasm32 build, their versioned source downloads and their notices.
It includes the original sources for MPL-covered smartstring 1.0.1 and
option-ext 0.2.0. `licenses/vibelang/rust/` contains the Rust 1.98.0 standard
library notices. The build recipe and JS/WASM hashes are in
`docs/integration.md` and `assets-lock.json` at the repository root.

## SuperSonic 0.25.5

| Component | License and attribution |
| --- | --- |
| `supersonic-scsynth` JavaScript | The package metadata says MIT. The original package `LICENSE` offers SuperSonic's JavaScript under MIT OR GPL-3.0-or-later. Copyright 2025 Sam Aaron. |
| `supersonic-scsynth-core` WASM, worklet and workers | GPL-3.0-or-later. Copyright 2025 Sam Aaron. Based on scsynth, copyright 2002–2023 James McCartney and SuperCollider contributors. Keep the package notice and the full `licenses/supersonic/GPL-3.0.txt`. |
| osc.js 2.4.5 in the client bundle | MIT. The client preserves Colin Clark's copyright footer and `licenses/supersonic/osc.js-2.4.5-MIT.txt` contains the upstream license. |
| thi.ng packages in the client bundle | Apache-2.0. The release's client bytes were reproduced with `@thi.ng/malloc@6.1.133`, `@thi.ng/api@8.12.11`, `@thi.ng/binary@3.6.0`, `@thi.ng/checks@3.8.1` and `@thi.ng/errors@2.6.0`. Copyright Karsten Schmidt 2016–2025 for malloc, api, binary and checks, 2018–2025 for errors. The shared text is `licenses/supersonic/thi.ng-Apache-2.0.txt`. |
| Vendored core dependencies | Boost 1.86 headers use the Boost Software License 1.0. nova-simd carries Tim Blechmann's GPL-2.0-or-later notice. oscpack carries Ross Bencina's MIT notice. See the texts in `licenses/supersonic/` and the file headers in the exact source archive. |

Both npm packages identify gitHead `b65b83377844519779f7de3dc21b944df3feeda7`.
The [npm client attestation][supersonic-client-attestation] and
[core attestation][supersonic-core-attestation] associate the pinned tarball
integrities with the same upstream publish invocation, `20620757649/attempts/1`.
`assets-lock.json` pins the tarballs. Supplied copies retain the upstream
README, package metadata and license files. The npm core's WASM SHA-256 is
`8163fef7ba2f3c926725cc5379b514db496233436240da888fdf66a4200ec07f`.

The [exact SuperSonic source archive][supersonic-source] includes the patched
scsynth, Boost and nova-simd headers, oscpack, JavaScript sources, workers and
build scripts. The downloaded archive's SHA-256 is
`447bdce922e7bdc4984653e523afed8c205c8a821bacdddc536714cb0d3dc932`.
The [pinned publish workflow][supersonic-workflow] uses Node 22,
Emscripten 4.0.21, esbuild and `./build.sh --release`. To inspect or rebuild
from that revision, use the commands below in an empty working directory with
those tools available:

```sh
git clone https://github.com/samaaron/supersonic.git supersonic-source
cd supersonic-source
git checkout --detach b65b83377844519779f7de3dc21b944df3feeda7
./build.sh --release
```

The core source also carries the scsynth, sc3-plugins, MdaPiano, FFT and
libsndfile stub attributions. Keep `licenses/supersonic/scsynth-attributions.txt`
with the core. The build uses `NO_LIBSNDFILE` and includes MdaPiano waveform
data. The folder also includes the Emscripten 4.0.21 license.

For the client, the audit reproduced the npm bundle byte-for-byte using
esbuild 0.24.2 and the exact thi.ng versions above:

```sh
esbuild js/supersonic.js --bundle --format=esm --define:__DEV__=false \
  --minify --outfile=supersonic.js --external:./scsynth-nrt.wasm
```

The packaged core WASM came from npm. Its hash differs from the WASM checked
into the upstream tree at that commit. Use the npm core and its matching workers for restoration.
The publish workflow and npm provenance identify the core's source revision.
A byte-for-byte rebuild of the published core WASM has yet to be verified.

## Distribution status

Before publicly distributing the pinned core, provide the GPL corresponding
source through a distribution path that meets the terms for your chosen
method. The exact upstream archive and build workflow above are available for
review. The guide archive bundles license texts and binary assets. A hosted
corresponding-source delivery path for the guide has yet to be verified.
A fresh export avoids exposing earlier binaries and demo media from the
private Git history. If the binary distribution is deferred, an export of
the example source can omit `assets/` and generated demo media. Such an
export needs either access to the exact pinned WASM pair or a preparation
path for locally built outputs. This private package's preparation verifies
the recorded lock hashes.

The demo plays the phrase in `snippet.vibe`. The compiled VibeLang standard
library also contains [named example melodies][stdlib-melodies]. Review
rights for those examples before public distribution. The guide excludes
SuperSonic's optional samples and synthdefs, native VibeLang binaries and the
Ableton Link SDK.

[vibelang-source]: https://codeload.github.com/trusch/vibelang/tar.gz/b55f791f8294874b0a6b85f53e61c362c0cc7c38
[supersonic-source]: https://codeload.github.com/samaaron/supersonic/tar.gz/b65b83377844519779f7de3dc21b944df3feeda7
[supersonic-workflow]: https://github.com/samaaron/supersonic/blob/b65b83377844519779f7de3dc21b944df3feeda7/.github/workflows/publish.yml
[supersonic-client-attestation]: https://registry.npmjs.org/-/npm/v1/attestations/supersonic-scsynth@0.25.5
[supersonic-core-attestation]: https://registry.npmjs.org/-/npm/v1/attestations/supersonic-scsynth-core@0.25.5
[stdlib-melodies]: https://github.com/trusch/vibelang/tree/b55f791f8294874b0a6b85f53e61c362c0cc7c38/crates/vibelang-std/stdlib/theory/melodies
