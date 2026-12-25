# Assets

No external gameplay assets are loaded. The walker, balance pole, rope, biome props, and weak-rope fraying are generated from geometry in code. Weak-rope color and bump textures are generated procedurally. The HUD uses system fonts. Screenshots under `proof/` are local test artifacts, not shipped assets.

| Dependency | License | Use |
| --- | --- | --- |
| Three.js | MIT | Renderer; the build embeds the library's license in the standalone HTML. |
| esbuild | MIT | Bundles the game at build time. |
| Playwright and Playwright Core | Apache-2.0 | Browser verification and soak tooling. |
