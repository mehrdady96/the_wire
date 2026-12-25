# Endless mode interfaces

The existing Three.js game integrates the three subsystems below. The walker and camera follow a streamed rope with no finish line.

## File ownership

| Owner | May edit |
| --- | --- |
| A — chunk streaming and biomes | `src/world/**` except weak-rope visuals and the integration hook, `tests/world/**` |
| B — floating origin and distance | `src/core/FloatingOrigin.js`, `src/core/DistanceTracker.js`, `tests/origin/**` |
| C — pooling, resources and soak | `src/core/Pool.js`, `src/core/ResourceTracker.js`, `tools/soak.cjs`, `tests/resources/**` |
| Integration | `src/main.js`, `src/game.js`, `src/scene.js`, `page.html`, `build.py`, `the-wire.html`, `verify.cjs`, package files, and this document |

Keep tests in your own directory. Request any changes to the shared contracts, integration hooks, build, or generated HTML from integration rather than editing those files on a subsystem branch. Do not add network-loaded assets or dynamically loaded modules; the offline bundle must still open with a `file:` URL, including inside Electron.

## Coordinate and motion contract

- Course meters are absolute JavaScript numbers, increasing forward along the rope. The renderer uses negative Z as forward. `DistanceTracker.distance` is signed progress from the starting point, and `maxDistance` is the largest progress reached since reset. `advance(meters)` takes a signed movement delta; rebasing never calls it. The initial course offset is `START_METERS` (3 m), so the HUD starts at zero while the player starts on the rope.
- `FloatingOrigin.originMeters` is the course coordinate represented by local Z = 0. `toLocalZ(courseMeters)` returns `originMeters - courseMeters`. If `abs(playerLocalZ)` meets `threshold` (2,048 m by default), `update(playerLocalZ)` rebases, synchronously notifies listeners, and returns the rebased player Z. It decreases `originMeters` by the signed local offset; listeners subtract that same offset from their retained local Z positions. `onRebase(listener)` returns an unsubscribe function. `reset()` restores the initial origin using the same notification contract.
- Register retained world roots with `onRebase` through integration; shift only the roots, not their children. The walker and camera are recomputed from rebased local Z every frame so they must not also be shifted. Chunk identities, deterministic seeds, and HUD distances must not change across a rebase.
- W still accelerates and S still brakes. Sustained S after stopping walks backward on the retained rope; W brakes reverse motion before returning forward. The streaming window and distance tracker accept decreasing course positions, while balance and pace rules use speed magnitude.

## Chunk streaming (A)

- `new ChunkManager({ scene, pool, resources, origin, ahead = 2, behind = 1 })`: `ahead` and `behind` exclude the current chunk. Keep a bounded active window on both sides; recycle or unload chunks that leave it. Derive the index in `update(playerLocalZ)` as `floor((origin.originMeters - playerLocalZ) / CHUNK_METERS)`; do not key by local Z or by maximum distance. Re-entering a chunk should produce the same geometry and biome.
- `CHUNK_METERS = 100`. Change biomes at each absolute 100 m boundary; select from `BIOMES` (`urban`, `forest`, `valley`, `foggy-mountains`) by index modulo its length, normalizing for negative indices. Use fog to conceal the generation horizon and blend the look between biome chunks.
- `ropeHeightAt(courseMeters)` returns the authoritative rope center Y for the pose and generated segments. Neighboring segments must share exact positions and a consistent tangent at the same boundary. Test continuity both ways and across a rebase. `setRopeVisible(visible)` applies to existing and newly acquired segments.
- `rebase(offsetZ)` shifts active chunk roots, without loading or changing IDs. `reset()` releases active chunks but preserves subscriptions. `onChunkLoad(listener)` and `onChunkUnload(listener)` both return unsubscribe functions. Emit once per attachment/detachment with `{ index, startMeters, biome }`. Removed chunks must release pooled objects or explicitly dispose exclusive resources.

## Pooling, resources and soak (C)

- `Pool.register(kind, { create, reset?, dispose?, maxFree? })` associates a factory with a kind. `acquire(kind)` takes a ready `Object3D`; call `reset` to restore reusable state. `release(object)` detaches it and either retains it under the cap or disposes it. `stats()` returns `{ active, free }`. Cap every free list; never retain references to released objects and resources outside those lists.
- `ResourceTracker.disposeGeometry(geometry)`, `disposeMaterial(material)`, and `disposeTexture(texture)` are for exclusively owned resources. Dispose shared assets only when their last owner releases them; disposing a material does not dispose its textures. `recordFrame(timestampMs)` receives animation frame timestamps. `stats(renderer, scene)` reports `{ fps, geometries, textures, programs, objectCount, jsHeapBytes }`. Heap may be `null` where the browser does not report it.
- `window.__wireStats` is a read-only snapshot accessor: it combines those fields with `pool`, `distance`, `maxDistance`, `originMeters`, and the gameplay fields used by Playwright. Renderer counts are resource-count proxies, not GPU bytes. Extend `tools/soak.cjs` to sample real rendered runs across many biome cycles and rebases; compare stable-window heap and counts, detect sustained growth, and record FPS. A short scaffold run does not establish that memory is bounded.

## Integration hooks

1. `src/main.js` constructs the four core services and the chunk manager. It only registers `chunks.rebase` with the origin before starting the loop.
2. Game simulation runs at a fixed timestep. `src/game.js` advances `DistanceTracker` with the signed movement delta and reads it for both HUD values. After stepping, `src/main.js` computes course meters, calls `origin.update(origin.toLocalZ(courseMeters))`, then `chunks.update(playerLocalZ)`. It passes the rebased position and `chunks.ropeHeightAt(courseMeters)` to the existing walker/camera renderer.
3. On a new run, `src/main.js` resets chunks, origin and distance, then streams the initial window. On a strain failure it hides the streamed rope.
4. After rendering, `main.js` records the frame timestamp. The stats getter samples live renderer, scene and pool counts, chunk index/biome, active chunk count and maximum vertex gap between active rope segments on demand.

## Challenge 01: Weak Rope Sections

| Owner | May edit |
| --- | --- |
| D — gameplay | `src/gameplay/weakRope*.js`, `tests/weakrope/**`: spawning, integrity, warning and break |
| E — visuals | `src/world/weakRopeVisuals.js`, `tests/weakropevisuals/**`: frayed fibers, thinner rope and worn material |
| Integration | `src/main.js`, `src/game.js`, HUD markup, the weak-rope hook in `src/world/ChunkManager.js`, `verify.cjs` and this document |

- `src/gameplay/weakRope.js` exports the single `WEAK_ROPE_CONFIG`. Playtest defaults: `sectionLength` = 8 m, `initialIntegrity` = 1 on a 0–1 scale, `deteriorationRate` = 0.75 integrity units/s at normal cruising pace, `spawnFrequency` = 0.35 probability per eligible chunk, and `warningDuration` = 1.5 s of approach time.
- `weakSectionsInChunk(chunkIndex, seed = 0)` is pure. It returns at most one half-open range `{ start, end }` wholly within the absolute 100 m chunk, using only the chunk index and the fixed course seed. Only chunks with index >= 1 can spawn a section. `weakSectionAt(courseDistance, seed = 0)` uses the same layout and returns the range containing the position or `null`. Reversing, unloading and rebasing must not change a range. Course distance is `START_METERS + distance.distance`, not local Z or the HUD distance alone.
- `new WeakRopeState(seed = 0)` uses the same seed. `update(dt, courseDistance, speed)` takes seconds and signed m/s, and returns `{ integrity, warning, broken }`. Integrity is normalized and is `null` outside a weak section; warning is a boolean for an approaching weak section in the direction of motion. Crossing faster should reduce exposure at the cost of balance stability; a stall should break the rope. `broken` latches until `reset()`; integration sends it through the existing rope-snap flow. Do not retain an unbounded history of sections.
- E exports `createWeakRopeVisuals({ pool, resources })`. It returns an object with `attach({ root, rope, chunkStartMeters, sections }) => detach`. Integration passes the chunk's group, rope mesh and the same absolute section data from D before attaching a loaded chunk. E uses `courseMeters - chunkStartMeters` (negated for local Z), attaches frays under the rope so they respect snap visibility, and preserves the existing seam endpoints. Integration calls the returned cleanup before disposing unloaded rope geometry; E pools recyclable meshes and cleans up only resources it owns. No per-frame allocations or disposal. E does not edit `ChunkManager.js`.

The contract branch's queries and state are no-op stubs. No spawning, damage, visuals or runtime hooks are enabled yet.
