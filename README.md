# The Wire

Cross a tightrope between two rooftops in a foggy city. Go too fast or lean too far and you'll fall; stay too slow and the rope will snap.

Open [`the-wire.html`](the-wire.html) in a desktop browser with WebGL. It contains the game and Three.js and works offline without a local server.

| Key | Action |
| --- | --- |
| A / D | Balance left / right |
| W | Accelerate; release in the safe band to coast |
| S | Brake |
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

Set `CHROME_PATH` to use an existing Chromium or Chrome executable instead of installing Playwright's Chromium. The tests open the HTML offline, exercise keyboard controls and check the win and loss conditions. A gameplay screenshot is saved in `proof/`.