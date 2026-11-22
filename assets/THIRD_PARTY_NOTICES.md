# Bundled components

Keep this file and the original package LICENSE files with a transferred copy.
This example is part of VibeLang, whose crate metadata declares MIT OR
Apache-2.0. The prepared VibeLang runtime reports 0.3.0 and is byte-identical
to the WASM served by the playground at https://vibelang.org (checked
2026-11-22). Its exact build revision was not recorded and a notice inventory
of the Rust crates compiled into it is not included here; the current
repository revision is **not** a claim of its build provenance. If you
redistribute the binary, take the dependency notices from the VibeLang source
tree. No Ableton Link/native binary is included.

| Component | Confirmed notice | Source |
| --- | --- | --- |
| VibeLang prebuilt WASM + glue | MIT OR Apache-2.0 per local package/Cargo metadata | https://github.com/trusch/vibelang (exact build revision not recorded; same binary as vibelang.org) |
| SuperSonic client 0.25.5 | package metadata MIT; included LICENSE offers JavaScript MIT OR GPL-3.0-or-later | `assets/supersonic-scsynth/LICENSE` |
| SuperSonic core 0.25.5, worklet and workers | GPL-3.0-or-later; copyright 2025 Sam Aaron; based on scsynth, copyright 2002–2023 James McCartney and SuperCollider contributors | `assets/supersonic-scsynth-core/LICENSE` |
| @thi.ng/malloc (embedded in the upstream client bundle) | Apache-2.0 per upstream package metadata; retain its license/notice when redistributing the bundle | https://github.com/thi-ng/umbrella/tree/develop/packages/malloc |
| osc.js 2.4.5 (embedded; upstream bundle retains its copyright footer) | MIT; Colin Clark | https://github.com/colinbdclark/osc.js/blob/2.4.5/MIT-LICENSE.txt |

Both pinned SuperSonic npm releases identify upstream gitHead
`b65b83377844519779f7de3dc21b944df3feeda7`:
https://github.com/samaaron/supersonic/tree/b65b83377844519779f7de3dc21b944df3feeda7
The package tarball integrity values are in `assets-lock.json`. The prepare
step retains each package's original README, package metadata and LICENSE.

The core is **not MIT-only**. Distribution of its WASM/workers requires
GPL compliance, including the applicable corresponding source and license
material. The upstream source link identifies provenance; it is not a claim
that this example supplies a complete corresponding-source distribution.
GPL text: https://www.gnu.org/licenses/gpl-3.0.html
Apache text: https://www.apache.org/licenses/LICENSE-2.0

No Supersonic sample library, optional synthdef library, uploaded audio, or
third-party music is included. System synthdefs come from VibeLang's WASM;
the audible demonstration synthdef is authored in `snippet.vibe`.
