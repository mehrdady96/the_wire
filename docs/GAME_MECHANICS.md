# Game Mechanics

## Current game

- **Movement:** W accelerates forward at 4.95 m/s² up to 12.45 m/s; above cruising speed (6.3 m/s), releasing W lets speed settle toward cruise at 3.15 m/s². S brakes at 8.4 m/s²; holding S for 0.3 s after stopping starts reverse movement, capped at 6.3 m/s. W brakes reverse movement before accelerating forward.
- **Balance and speed:** A counters rightward lean, D counters leftward lean. Time-varying wind disturbs balance. Above 8.85 m/s, the HUD reads “Fast – harder to balance” and an extra side-to-side sway builds, but speed alone does not cause a fall. The sway alternates sides at a drifting 0.55–1.25 Hz, grows with excess speed and is capped so that A/D can always counter it. Even at full speed, a player who stays within the 0.49-radian lean limit can keep going. Extra sway builds at the same rate for the same relative pace when the speed multiplier changes. Tune its strength with `highSpeedSwayStrength` in `src/config/playerSpeed.js` (default **1**; **0** disables the extra sway; higher values reach the cap at lower speeds but never exceed it).
- **Ordinary strain:** Below 3.6 m/s in either direction, strain rises at 0.13–0.218 per second, highest when stopped. At or above 3.6 m/s it recovers at 0.28 per second. Strain reaching 1 snaps the rope.
- **Distance and retry:** Current distance falls when backing up; run best retains the farthest point reached. There is no finish line. R or Enter on the run-ended screen starts a fresh run.

- **Playtest speed:** Set `PLAYER_SPEED_MULTIPLIER` in `src/config/playerSpeed.js` independently of scenery settings and rebuild the offline game. The default is **1.5×**; **1×** restores the original player pace. All movement speeds, speed thresholds, and acceleration rates scale together.
- **Sense of speed:** Scenery moves `environmentSpeedScale` (3.3, in `src/config/perceivedSpeed.js`) metres relative to the player for every metre walked, in either direction. The walker, camera position, and distance counter follow actual course movement. Leg cadence scales with that movement, and camera field of view responds to speed relative to the configured forward cap.

## Challenge 01 — Weak Rope Sections

Weak rope is thinner, frayed, and worn. The HUD warns before entry and shows remaining integrity while on the section. At zero integrity the rope snaps. A fresh section snaps after about 5.0 s of exposure at forward cruise (600 steps at 120 Hz). At the default 6.3 m/s cruise, crossing 8 m takes about 1.27 s, leaving about 75% integrity. Speeding up reduces exposure time and drain; a steady forward pace below about 2.55 m/s can still snap the rope before the far end at the default settings. Stalling doubles the cruise drain and snaps the rope in about 2.5 s from full integrity. Placement is deterministic for the course seed, including on reverse and after rebasing. There are no weak sections in the first 100 course meters.

| `WEAK_ROPE_CONFIG` setting | Playtest default |
| --- | --- |
| `sectionLength` | 8 m |
| `initialIntegrity` | 1.0 on a 0–1 scale |
| `deteriorationRate` | 1/5 integrity/s at forward cruise (about 5 s to break); base rate before speed and direction adjustments |
| `spawnFrequency` | 35% per eligible 100 m chunk |
| `warningDuration` | 1.5 s of approach time |
| `reverseDrainMultiplier` | 0.55 while moving backward. At the default 6.3 m/s reverse cap, a full crossing leaves about 86% integrity. |
