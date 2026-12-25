const { chromium } = require('playwright');
const { existsSync, mkdirSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

const state = page => page.evaluate(() => ({
  state, distance, speed, lean, leanRate, strain, cause, elapsed,
}));

async function balance(page, held, sample, nudge = '') {
  const projected = sample.lean + .36 * sample.leanRate;
  const next = nudge || (projected > .056 ? 'a' : projected < -.056 ? 'd' : '');
  if (next !== held) {
    if (held) await page.keyboard.up(held);
    if (next) await page.keyboard.down(next);
  }
  return next;
}

async function cross(page, until, tick = () => delay(72), watch, demo = false) {
  let held = '';
  let accelerating = true;
  await page.keyboard.down('w');
  let sample = await state(page);
  try {
    while (sample.state === 'playing' && sample.elapsed < until) {
      if (accelerating && sample.speed >= 4.15) {
        await page.keyboard.up('w');
        accelerating = false;
      }
      const nudge = demo && sample.elapsed >= 1.95 && sample.elapsed < 2.9 ?
        (sample.elapsed < 2.46 ? 'a' : 'd') : '';
      held = await balance(page, held, sample, nudge);
      watch?.({sample, held});
      await tick();
      sample = await state(page);
    }
    return sample;
  } finally {
    if (held) await page.keyboard.up(held);
    await page.keyboard.up('w');
  }
}

async function main() {
  const mode = process.argv[2];
  mkdirSync('proof', { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
  });
  try {
    const size = mode === 'clip' ? { width: 960, height: 540 } : { width: 1280, height: 720 };
    const context = await browser.newContext({
      viewport: size, offline: true, ...(mode === 'clip' && { recordVideo: { dir: 'proof', size } }),
    });
    const page = await context.newPage();
    const errors = [];
    const network = [];
    page.on('pageerror', error => { errors.push(String(error)); console.error(error); });
    page.on('request', request => { if (/^https?:/.test(request.url())) network.push(request.url()); });
    await page.goto(pathToFileURL(__dirname + '/the-wire.html').href);
    const canvas = page.locator('canvas');
    await canvas.waitFor({ state: 'visible' });
    if (mode === 'scene') {
      await page.screenshot({ path: 'proof/first-frame.png' });
      assert.ok(existsSync('proof/first-frame.png'));
      console.log('PASS: Offline 1280×720 scene rendered; saved proof/first-frame.png');
    } else if (mode === 'play' || mode === 'clip') {
      assert.equal(await page.locator('#heading').textContent(), 'The Wire');
      assert.equal((await state(page)).state, 'title');
      if (mode === 'clip') await delay(1050);
      const balanced = new Set();
      const sample = await cross(page, mode === 'clip' ? 7.8 : 6.4, undefined,
        ({held}) => { if (held) balanced.add(held); }, true);
      assert.equal(sample.state, 'playing');
      assert.ok(sample.distance > 20 && sample.speed > 2.4 && sample.speed < 5.9);
      assert.deepEqual([...balanced].sort(), ['a', 'd']);
      console.log('PASS: Real W input starts and moves; A/D counter both directions at a safe pace');
      if (mode === 'play') {
        await page.screenshot({ path: 'proof/gameplay.png' });
        console.log('PASS: Saved active gameplay screenshot to proof/gameplay.png');
      }
      await page.keyboard.down('s');
      let held = '', braking = await state(page);
      while (braking.state === 'playing') {
        held = await balance(page, held, braking);
        await delay(72);
        braking = await state(page);
      }
      if (held) await page.keyboard.up(held);
      await page.keyboard.up('s');
      assert.equal(braking.cause, 'strain');
      assert.equal(braking.speed, 0);
      await page.getByRole('heading', {name:'The rope snapped'}).waitFor();
      console.log('PASS: S brakes to a stop; sustained slow pace snaps the rope and ends the run');
      if (mode === 'clip') {
        await delay(1300);
        await context.close();
        await page.video().saveAs('proof/gameplay.webm');
      } else {
        await page.keyboard.press('Enter');
        assert.equal((await state(page)).state, 'playing');
        assert.equal((await state(page)).distance, 3);
        console.log('PASS: Enter instantly restarts at the beginning');
        await page.keyboard.down('w');
        await page.getByRole('heading', {name:'Too much speed'}).waitFor();
        await page.keyboard.up('w');
        assert.equal((await state(page)).cause, 'speed');
        console.log('PASS: Holding W past the safe pace causes a speed-related fall');
      }
    } else if (mode === 'finish') {
      await page.evaluate(() => { renderScene = () => {}; });
      await page.clock.install();
      await page.clock.pauseAt(new Date(Date.now() + 1000));
      const tick = () => page.clock.runFor(90);
      await page.keyboard.press('Enter');
      const finished = await cross(page, 50, tick);
      assert.equal(finished.state, 'won');
      assert.equal(finished.distance, 164);
      assert.equal(await page.locator('#heading').textContent(), 'Made it');
      await page.keyboard.press('r');
      await page.keyboard.down('a');
      await page.clock.runFor(4500);
      await page.keyboard.up('a');
      assert.equal((await state(page)).cause, 'balance');
      await page.getByRole('heading', {name:'You lost your balance'}).waitFor();
      await page.clock.resume();
      await page.getByRole('button', {name:'Try again'}).click();
      assert.equal((await state(page)).state, 'playing');
      console.log('PASS: The goal is reachable using keyboard controls; R and click retry; excess lean causes a fall');
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log('PASS: No page errors or network requests');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
