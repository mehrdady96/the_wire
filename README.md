# The Wire

Walk an endless tightrope through skyscrapers, forests, valleys and foggy mountains. Lean too far and you'll fall; going fast makes balancing harder; stay too slow and the rope will snap.

Open [`the-wire.html`](the-wire.html) in a desktop browser with WebGL. It contains the game and Three.js and works offline without a local server.

| Key | Action |
| --- | --- |
| A / D | Balance left / right |
| W | Accelerate; release in the safe band to coast |
| S | Brake; keep holding while stopped to walk backward |
| Enter | Start or retry |
| R | Restart a run |

## Build and test

With Node.js 20 or newer and Python 3 installed, run:

```sh
npm ci
npm run build
npx playwright install chromium
npm test
```

Set `CHROME_PATH` to use an existing Chromium or Chrome executable instead of installing Playwright's Chromium. The tests open the HTML offline and check keyboard controls, streaming, rope continuity and rebasing. A forest gameplay screenshot is saved in `proof/gameplay-forest.png`.

Use `npm run soak -- 60` to sample renderer resource counts, heap and FPS over 60 seconds of rendered gameplay. See [endless mode interfaces](docs/ENDLESS_INTERFACES.md) for the current scope and subsystem ownership.

## Documentation

- Design: [Game Design Document](docs/GDD.md), [Game Mechanics](docs/GAME_MECHANICS.md), [Art Direction](docs/ART_DIRECTION.md), [Audio Design](docs/AUDIO_DESIGN.md)
- Engineering: [Technical Design Document](docs/TDD.md), [Assets and Licenses](docs/ASSETS.md), [Testing](docs/TESTING.md), [Known Bugs and Limitations](docs/KNOWN_BUGS.md)
- Project history and plans: [Changelog](CHANGELOG.md), [Roadmap](docs/ROADMAP.md)