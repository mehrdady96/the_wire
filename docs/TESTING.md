# Testing

Install Node.js 20 or newer and Python 3, then run:

```sh
npm ci
npm run build
npx playwright install chromium
npm test
```

Set `CHROME_PATH` to use an existing Chromium or Chrome executable. `npm test` runs Node unit tests and Playwright via `verify.cjs play` and `verify.cjs endless`. Coverage includes real keyboard input, balance/overspeed/strain falls, retry, reverse movement, no external requests, biome boundaries, bounded chunk count, seam continuity, and a floating-origin rebase. Weak-rope checks cover warning before entry, sprinting across, stalling until snap, retry, and deterministic sections after reverse and rebase. Browser screenshots are written under `proof/`.

Run `npm run soak -- 60` for a 60-second rendered soak, or `npm run soak -- 1500` to aim for multiple rebases. The runner samples FPS, scene and pool counts, renderer resource counts, JS heap when available, and rebase and biome activity. It compares post-warm-up windows for sustained growth.

| Tested build | Duration / distance | Biomes / rebases | Software FPS (average) | Observed resource counts |
| --- | --- | --- | --- | --- |
| Endless integration | 520 s / 2,181.83 m | 5 full biome cycles / 1 rebase | 23.97 | Geometries / textures / programs: 14 / 0 / 2; 177 scene objects; median heap 6.74 → 6.58 MB. |
| Weak-rope integration | 105 s / 445.82 m | 1 full biome cycle / 0 rebases | 22.01 | Geometries / textures / programs: 17 / 2 / 3; 304–368 scene objects; median heap 10.47 → 12.87 MB, within the soak allowance. |

Both runs reported no sustained growth by the soak criteria. The 105-second run does not establish long-run weak-rope memory behavior. Renderer counts are not GPU memory measurements.
