# Game Mechanics

## Current game

- **Movement:** W accelerates forward up to 8.3 m/s; above cruising speed (4.2 m/s), releasing W lets speed settle toward cruise. S brakes; holding S for 0.3 s after stopping starts reverse movement, capped at 4.2 m/s. W brakes reverse movement before accelerating forward.
- **Balance and speed:** A counters rightward lean, D counters leftward lean. Time-varying wind disturbs balance. The lean limit is 0.49 radians. Above 5.9 m/s, overspeed accumulates, amplifying wind and eventually causing a fall.
- **Ordinary strain:** Below 2.4 m/s in either direction, strain rises at 0.13–0.218 per second, highest when stopped. At or above 2.4 m/s it recovers at 0.28 per second. Strain reaching 1 snaps the rope.
- **Distance and retry:** Current distance falls when backing up; run best retains the farthest point reached. There is no finish line. R or Enter on the run-ended screen starts a fresh run.

- **Sense of speed:** Scenery travels `environmentSpeedScale` (3.3, in `src/config/perceivedSpeed.js`) metres for every metre walked, in step with movement in either direction. Player speed, rope positions and the distance counter are unscaled.

## Challenge 01 — Weak Rope Sections

Weak rope is thinner, frayed, and worn. The HUD warns before entry and shows remaining integrity while on the section. At zero integrity the rope snaps. At a forward cruise of 4.2 m/s, a fresh section snaps after about 3.0 s, longer than the 1.90 s needed to cross 8 m, so a steady cruise crosses with about 37% integrity left. Speeding up reduces exposure time and drain; a steady pace below about 3.3 m/s still snaps before the far end. Stalling still snaps the rope, in about 1.5 s from full integrity. Placement is deterministic for the course seed, including on reverse and after rebasing. There are no weak sections in the first 100 course meters.

| `WEAK_ROPE_CONFIG` setting | Playtest default |
| --- | --- |
| `sectionLength` | 8 m |
| `initialIntegrity` | 1.0 on a 0–1 scale |
| `deteriorationRate` | 1/3 integrity/s at forward cruise (about 3 s to break); base rate before speed and direction adjustments |
| `spawnFrequency` | 35% per eligible 100 m chunk |
| `warningDuration` | 1.5 s of approach time |
| `reverseDrainMultiplier` | 0.55 while moving backward. At the unchanged 4.2 m/s reverse cap, a full crossing is survivable. |
