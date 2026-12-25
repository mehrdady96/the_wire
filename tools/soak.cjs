const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const { cross, softwareWebGL } = require('../verify.cjs');

function logSample({ elapsed, distance, fps, objectCount, jsHeapBytes, textures, geometries, programs, pool }) {
  console.log(JSON.stringify({ elapsed, distance, fps, objectCount, jsHeapBytes, textures, geometries, programs, pool }));
}

async function main() {
  const seconds = Number(process.argv[2] ?? 60);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('Usage: npm run soak -- <seconds>');
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: process.env.WIRE_SOFTWARE_WEBGL === '0' ? [] : softwareWebGL,
  });
  try {
    const context = await browser.newContext({ offline: true, viewport: { width: 800, height: 450 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(pathToFileURL(resolve(__dirname, '../the-wire.html')).href);
    await page.locator('canvas').waitFor();
    let nextSample = 0;
    const end = await cross(page, seconds, undefined, ({sample}) => {
      if (sample.elapsed >= nextSample) {
        logSample(sample);
        nextSample = sample.elapsed + 5;
      }
    });
    logSample(end);
    assert.deepEqual(errors, []);
    assert.equal(end.state, 'playing', 'Run ended before the soak duration');
    assert.ok(end.elapsed >= seconds && end.distance > 0);
    console.log('PASS: Rendered soak scaffold completed; telemetry sampled (no memory-growth assertion)');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
