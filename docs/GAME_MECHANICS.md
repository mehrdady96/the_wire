# Game Mechanics

## Current game

- **Movement:** At the start of a run, W accelerates forward at 4.95 m/s² up to 12.45 m/s; above cruising speed (6.3 m/s), releasing W lets speed settle toward cruise at 3.15 m/s². S brakes at 8.4 m/s²; holding S for 0.3 s after stopping starts reverse movement, initially capped at 6.3 m/s. W brakes reverse movement before accelerating forward.
- **Balance and speed:** A counters rightward lean, D counters leftward lean. Time-varying wind disturbs balance. Above the overspeed threshold (8.85 m/s at the start), the HUD reads “Fast – harder to balance” and an extra side-to-side sway builds, but speed alone does not cause a fall. The sway alternates sides at a drifting 0.55–1.25 Hz, grows with excess speed and is capped so that A/D can always counter it. Extra sway builds at the same rate for the same relative pace when the speed multiplier changes. Tune its strength with `highSpeedSwayStrength` in `src/config/playerSpeed.js` (default **1**; **0** disables the extra sway; higher values reach the cap at lower speeds but never exceed it).
- **Distance-based balance progression:** Reaching either edge of the shaded HUD band triggers a fall. The band shrinks from **±0.34 radians** to **±0.22 radians** near **2 km**, at an exponential rate of **0.00022 per metre**. Tune `initialZone`, `shrinkRate`, and `minZone` in `src/config/difficultyBalance.js`. Standing still or backing up does not widen the band; restarting restores it. The same config sets the baseline wind's strength (**0.59**) and phase variation (**0.35**); the changing wind requires corrections even at cruise speed.
- **Ordinary strain:** Below the slow threshold (3.6 m/s at the start) in either direction, strain rises at 0.13–0.218 per second, highest when stopped. At or above the threshold it recovers at 0.28 per second. Strain reaching 1 snaps the rope.
- **Distance and retry:** Current distance falls when backing up; run best retains the farthest point reached. There is no finish line. R or Enter on the run-ended screen starts a fresh run.

- **Playtest speed:** Set `PLAYER_SPEED_MULTIPLIER` in `src/config/playerSpeed.js` independently of scenery settings and rebuild the offline game. The default is **1.5×**; **1×** restores the original player pace. All movement speeds, speed thresholds, and acceleration rates scale together.
- **Distance-based speed progression:** The multiplier is `min(maxMultiplier, initialMultiplier * exp(growthRate * runBestMeters))`. Tune `initialMultiplier` (**1×**), `growthRate` (**0.00027 per metre**), and `maxMultiplier` (**2×**) in `src/config/difficultySpeed.js`. On top of playtest speed, this reaches roughly **1.5×** at **1.5 km** and caps at **2×** near **2.57 km**. Movement speeds and rates, speed thresholds, and the speed used to reach maximum camera widening all scale together. Standing still or backing up does not change the multiplier; restarting resets it.
- **Sense of speed:** Scenery moves `environmentSpeedScale` (3.3, in `src/config/perceivedSpeed.js`) metres relative to the player for every metre walked, in either direction. The walker, camera position, and distance counter follow actual course movement. Leg cadence scales with that movement, and camera field of view responds to speed relative to the configured forward cap.

## Challenge 01 — Weak Rope Sections

Weak rope is thinner, frayed, and worn. The HUD warns before entry and shows remaining integrity while on the section. At zero integrity the rope snaps. A fresh section snaps after about 5.0 s of exposure at forward cruise (600 steps at 120 Hz). At the default 6.3 m/s cruise, crossing 8 m takes about 1.27 s, leaving about 75% integrity. Speeding up reduces exposure time and drain; a steady forward pace below about 2.55 m/s can still snap the rope before the far end at the default settings. Stalling doubles the cruise drain and snaps the rope in about 2.5 s from full integrity. Placement is deterministic for the course seed, including on reverse and after rebasing. There are no weak sections in the first 100 course meters.

The five-second reference remains tied to the **base** cruise speed (6.3 m/s), not to the distance multiplier. At **1.5×** and **2×** progression cruise, an 8 m crossing takes about **0.85 s** and **0.63 s**, leaving about **83%** and **87%** integrity, respectively. The faster pace slightly reduces the drain rate, but the shorter exposure is the main reason later crossings keep more integrity.

| `WEAK_ROPE_CONFIG` setting | Playtest default |
| --- | --- |
| `sectionLength` | 8 m |
| `initialIntegrity` | 1.0 on a 0–1 scale |
| `deteriorationRate` | 1/5 integrity/s at forward cruise (about 5 s to break); base rate before speed and direction adjustments |
| `spawnFrequency` | 35% per eligible 100 m chunk |
| `warningDuration` | 1.5 s of approach time |
| `reverseDrainMultiplier` | 0.55 while moving backward. At the default 6.3 m/s reverse cap, a full crossing leaves about 86% integrity. |
