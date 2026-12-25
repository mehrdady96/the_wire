# Technical Design Document

The Wire is a Three.js/WebGL game with an offline browser build. See [Endless mode interfaces](ENDLESS_INTERFACES.md) for API contracts, coordinate conventions, and file ownership.

| Module | Responsibility |
| --- | --- |
| `src/main.js` | Wires the simulation, world, and renderer together; exposes `window.__wireStats`. |
| `src/game.js` | Keyboard input, 120 Hz fixed-step movement and balance, fall/retry state, and HUD. |
| `src/scene.js` | Walker animation, lighting, third-person camera, and rendering. |
| `src/world/` | 100 m chunks, biome props and fog, continuous rope geometry, and weak-rope visuals. |
| `src/core/` | Current and best distance, floating origin, object pooling, and resource telemetry. |
| `src/gameplay/weakRope.js` | Deterministic weak-section placement and integrity state. |

`ChunkManager` keeps four chunks active by default: the current chunk, one behind, and two ahead. Unloading detaches visual attachments, returns pooled objects, and disposes chunk-owned rope geometry. Shared assets are reused. `FloatingOrigin` rebases at 2,048 m of local displacement, while chunk identity and run distance remain in absolute course coordinates. The renderer gets the walker and camera position from the rebased coordinates each frame.

`npm run build` runs `build.py`, which bundles `src/main.js` via esbuild and inlines it with the Three.js license into `page.html`, producing `the-wire.html`. The output needs no server, CDN, or external assets. It can be loaded as a local file for future Electron packaging; the repo does not ship an Electron wrapper or Windows executable.
