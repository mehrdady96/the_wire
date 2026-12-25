# Changelog

## Pending

- Player and scenery speeds increase smoothly with run-best distance, reaching about 1.5× at 1.5 km and capping at 2×. Backing up does not lower the multiplier; restarting resets it.

- High speed no longer pushes the walker to one side: the sway now alternates sides, is capped, and can always be countered with A/D.
- Playtest tuning: scenery speed scale 1.65 → 3.3; weak rope takes about 3 s to break at cruise pace (1.5 s stalled).
- Weak-rope reverse escape: reduce drain while moving backward without raising the reverse speed cap.

## Merged

- [PR #10](https://github.com/mehrdady96/the_wire/pull/10) — Challenge 01: deterministic weak sections, pooled fraying, a pre-entry warning, an integrity display, and a weak-rope-specific snap message.
- [PR #6](https://github.com/mehrdady96/the_wire/pull/6) — Endless survival: biome and rope streaming, floating origin, independent distance tracking, reverse movement, pooling, and performance telemetry.
- [PR #1](https://github.com/mehrdady96/the_wire/pull/1) — First playable offline Three.js prototype: third-person tightrope walking, speed and balance controls, rope strain, and retry.
