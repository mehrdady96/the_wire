const { chromium } = require('playwright');
const { existsSync, mkdirSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

const playerSpeed = import('./src/config/playerSpeed.js').then(module => module.PLAYER_SPEED_CONFIG);
const state = page => page.evaluate(() => window.__wireStats);
const softwareWebGL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];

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
  const { multiplier } = await playerSpeed;
  let held = '';
  let accelerating = true;
  const deadline = Date.now() + (until + 15) * 2000;
  await page.keyboard.down('w');
  let sample = await state(page);
  try {
    while (sample.state === 'playing' && sample.elapsed < until) {
      if (Date.now() > deadline) throw new Error('Simulation did not reach the requested time');
      const courseMeters = 3 + sample.distance;
      const nextWeak = sample.weakSections.find(section => courseMeters < section.end);
      const crossing = nextWeak && courseMeters >= nextWeak.start - 2;
      const relativeSpeed = sample.speed / sample.speedProgression;
      if (accelerating && relativeSpeed >= (crossing ? 7.05 : 4.15) * multiplier) {
        await page.keyboard.up('w');
        accelerating = false;
      } else if (!accelerating && crossing && relativeSpeed < 5.7 * multiplier) {
        await page.keyboard.down('w');
        accelerating = true;
      }
      const nudge = demo && sample.elapsed >= 1.95 && sample.elapsed < 2.9 ?
        (sample.elapsed < 2.46 ? 'a' : 'd') : '';
      held = await balance(page, held, sample, nudge);
      if (watch) await watch({sample, held});
      await tick();
      sample = await state(page);
    }
    return sample;
  } finally {
    if (held) await page.keyboard.up(held);
    await page.keyboard.up('w');
  }
}

async function driveUntil(page, key, done, { releaseKey = false } = {}) {
  const deadline = Date.now() + 15000;
  let held = '', sample = await state(page);
  await page.keyboard.down(key);
  try {
    do {
      assert.equal(sample.state, 'playing');
      if (Date.now() > deadline) throw new Error('Timed out driving with ' + key);
      held = await balance(page, held, sample);
      await delay(45);
      sample = await state(page);
    } while (!done(sample));
    return sample;
  } finally {
    if (releaseKey) await page.keyboard.up(key);
    if (held) await page.keyboard.up(held);
  }
}

function checkWorld(sample) {
  const expectedIndex = Math.floor((3 + sample.distance) / 100);
  assert.equal(sample.chunkIndex, expectedIndex);
  const biomes = ['urban', 'forest', 'valley', 'foggy-mountains'];
  assert.equal(sample.biome, biomes[((expectedIndex % 4) + 4) % 4]);
  assert.equal(sample.activeChunkCount, 4);
  assert.ok(sample.maxRopeSeamGap < 1e-6, 'Visible rope seam gap: ' + sample.maxRopeSeamGap);
  assert.ok(Math.abs(sample.playerLocalZ) < 2048);
  assert.ok(Math.abs(sample.originMeters - sample.playerLocalZ - (3 + sample.distance)) < 1e-6);
}

async function checkRebase() {
  const [{Scene}, {FloatingOrigin}, {DistanceTracker}, {Pool}, {ResourceTracker}, {ChunkManager},
    {weakSectionAt}, {createWeakRopeVisuals}] =
    await Promise.all(['three', './src/core/FloatingOrigin.js', './src/core/DistanceTracker.js',
      './src/core/Pool.js', './src/core/ResourceTracker.js', './src/world/ChunkManager.js',
      './src/gameplay/weakRope.js', './src/world/weakRopeVisuals.js'].map(specifier => import(specifier)));
  const origin = new FloatingOrigin();
  const distance = new DistanceTracker();
  const pool = new Pool(), resources = new ResourceTracker(), scene = new Scene();
  const weakRopeVisuals = createWeakRopeVisuals({pool, resources});
  const courseSeed = 43;
  const chunks = new ChunkManager({scene, pool, resources, origin, courseSeed, weakRopeVisuals});
  let rebases = 0;
  origin.onRebase(offset => { rebases++; chunks.rebase(offset); });
  const update = meters => {
    distance.advance(meters);
    const playerLocalZ = origin.update(origin.toLocalZ(3 + distance.distance));
    chunks.update(playerLocalZ);
    checkWorld({distance: distance.distance, originMeters: origin.originMeters, playerLocalZ, ...chunks.stats(playerLocalZ)});
    return playerLocalZ;
  };
  assert.equal(update(2044), -2047);
  const before = chunks.stats(-2047).weakSections;
  const section = weakSectionAt(2047, courseSeed);
  assert.ok(section && before.some(candidate => candidate.start === section.start));
  const weakFiberCount = () => scene.children.find(root => root.position.z === origin.toLocalZ(2000))
    ?.children.find(mesh => mesh.geometry?.type === 'TubeGeometry')?.children.length ?? 0;
  const beforeFibers = weakFiberCount();
  assert.ok(beforeFibers > 0, 'Expected weak-rope visuals attached');
  assert.equal(update(1), 0);
  assert.equal(rebases, 1);
  assert.deepEqual(chunks.stats(0).weakSections, before);
  assert.equal(weakFiberCount(), beforeFibers);
  assert.equal(update(-50), 50);
  assert.equal(distance.distance, 1995);
  assert.equal(distance.maxDistance, 2045);
  console.log('PASS: Actual origin and chunks rebase at 2048 m without changing current or best course distance');
  const far = update(400);
  assert.ok(!chunks.stats(far).weakSections.some(candidate => candidate.start === section.start));
  assert.equal(weakFiberCount(), 0);
  const reversed = update(-351);
  assert.deepEqual(chunks.stats(reversed).weakSections, before);
  assert.equal(weakFiberCount(), beforeFibers);
  console.log('PASS: Weak sections and their attached fraying persist across rebase and regenerate identically after reversing');
}

async function checkWeakSnap(page, section) {
  const { multiplier, cruiseSpeed, brake } = await playerSpeed;
  const approach = await cross(page, (section.start - 3 - 6) / (4.15 * multiplier) + .6);
  assert.ok(approach.state === 'playing' && 3 + approach.distance < section.start);
  let held = '', sample = approach;
  try {
    const brakeAt = section.start - cruiseSpeed ** 2 * sample.speedProgression / (2 * brake) / 2;
    while (sample.state === 'playing' && 3 + sample.distance < brakeAt) {
      held = await balance(page, held, sample);
      await delay(35);
      sample = await state(page);
    }
  } finally {
    if (held) await page.keyboard.up(held);
  }
  const stopped = await driveUntil(page, 's', sample => sample.speed === 0, { releaseKey: true });
  assert.ok(stopped.weakIntegrity > 0 && stopped.weakIntegrity < 1);
  await page.getByRole('heading', {name:'The weak rope snapped'}).waitFor();
  const broken = await state(page);
  assert.equal(broken.speed, 0);
  assert.equal(broken.weakIntegrity, 0);
  assert.equal(broken.cause, 'weakRope');
  assert.ok(broken.strain < 1);
  console.log('PASS: Stalling on a weak section snaps it before ordinary rope strain maxes out');
  await page.keyboard.press('Enter');
  const retried = await state(page);
  assert.equal(retried.distance, 0);
  assert.equal(retried.weakWarning, false);
  assert.equal(retried.weakIntegrity, null);
  assert.equal(retried.cause, undefined);
  console.log('PASS: Retry clears the weak-rope break, warning and integrity readout');
}

async function main() {
  const mode = process.argv[2];
  const { multiplier, slowStrainThreshold, overspeedThreshold, maxForwardSpeed } = await playerSpeed;
  if (mode === 'endless') await checkRebase();
  mkdirSync('proof', { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: softwareWebGL,
  });
  try {
    const size = mode === 'endless' ? { width: 800, height: 450 } :
      mode === 'clip' ? { width: 960, height: 540 } : { width: 1280, height: 720 };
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
      const relativeSpeed = sample.speed / sample.speedProgression;
      assert.ok(sample.distance > 20 * multiplier && relativeSpeed > slowStrainThreshold && relativeSpeed < overspeedThreshold);
      assert.deepEqual([...balanced].sort(), ['a', 'd']);
      console.log('PASS: Real W input starts and moves; A/D counter both directions at a safe pace');
      if (mode === 'play') {
        await page.screenshot({ path: 'proof/gameplay.png' });
        console.log('PASS: Saved active gameplay screenshot to proof/gameplay.png');
      }
      await driveUntil(page, 's', sample => sample.speed === 0, { releaseKey: true });
      let held = '', braking = await state(page);
      while (braking.state === 'playing') {
        held = await balance(page, held, braking);
        await delay(72);
        braking = await state(page);
      }
      if (held) await page.keyboard.up(held);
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
        assert.equal((await state(page)).distance, 0);
        console.log('PASS: Enter instantly restarts at the beginning');
        try {
          let fullSpeedSince;
          const sustained = await driveUntil(page, 'w', sample => {
            if (sample.speed !== maxForwardSpeed * sample.speedProgression) return false;
            fullSpeedSince ??= sample.elapsed;
            return sample.elapsed >= fullSpeedSince + 6;
          });
          assert.equal(sustained.state, 'playing');
          assert.equal(sustained.speed, maxForwardSpeed * sustained.speedProgression);
          assert.equal(await page.locator('#speed-label').textContent(), 'Fast – harder to balance');
          console.log('PASS: Active balancing sustains full speed despite the speed warning');
          await page.screenshot({ path: 'proof/full-speed.png' });
          console.log('PASS: Saved full-speed screenshot to proof/full-speed.png');
          await page.getByRole('heading', {name:'You lost your balance'}).waitFor();
          const unbalanced = await state(page);
          assert.equal(unbalanced.cause, 'balance');
          assert.equal(unbalanced.speed, maxForwardSpeed * unbalanced.speedProgression);
          console.log('PASS: Holding full speed without balancing falls only after exceeding the lean limit');
        } finally {
          await page.keyboard.up('w');
        }
      }
    } else if (mode === 'endless') {
      const seen = new Set();
      let screenshot = false;
      let weakSection, warningSeen = false, lowestIntegrity = 1, crossedWeak = false;
      const running = await cross(page, 52 / multiplier, undefined, async ({sample}) => {
        checkWorld(sample);
        seen.add(sample.biome);
        weakSection ??= sample.weakSections[0];
        if (!warningSeen && sample.weakWarning) {
          assert.ok(3 + sample.distance < weakSection.start);
          assert.equal(sample.weakIntegrity, null);
          assert.equal(await page.locator('#weak-rope-warning').isVisible(), true);
          await page.screenshot({ path: 'proof/weak-rope-warning.png' });
          warningSeen = true;
        }
        if (sample.weakIntegrity !== null) {
          assert.ok(3 + sample.distance >= weakSection.start && 3 + sample.distance < weakSection.end);
          assert.ok(sample.weakIntegrity > 0);
          assert.equal(await page.locator('#weak-rope-integrity').isVisible(), true);
          lowestIntegrity = Math.min(lowestIntegrity, sample.weakIntegrity);
        }
        if (weakSection && lowestIntegrity < 1 && 3 + sample.distance >= weakSection.end) crossedWeak = true;
        if (!screenshot && sample.biome === 'forest' && sample.distance > 120) {
          await page.screenshot({ path: 'proof/gameplay-forest.png' });
          screenshot = true;
        }
      });
      assert.equal(running.state, 'playing');
      assert.ok(running.distance > 200, `Expected >200 m, reached ${running.distance}`);
      assert.equal(running.distance, running.maxDistance);
      assert.deepEqual([...seen], ['urban', 'forest', 'valley']);
      assert.ok(screenshot);
      assert.ok(warningSeen && crossedWeak);
      console.log('PASS: Weak-rope warning appears before entry; saved proof/weak-rope-warning.png');
      console.log('PASS: Crossing at a fast pace drains integrity but survives');
      await page.waitForFunction(distance => window.__wireStats.distance > distance + 1, running.distance);
      assert.ok(Number.parseInt(await page.locator('#distance').textContent(), 10) > 200);
      console.log('PASS: Run remains active and distance keeps increasing past 200 m');
      console.log('PASS: Biomes change at 100 m boundaries, four chunks stay active, rope seams stay closed; saved proof/gameplay-forest.png');
      const reversed = await driveUntil(page, 's', sample =>
        sample.distance < 196 && sample.speed < -slowStrainThreshold * sample.speedProgression, { releaseKey: true });
      checkWorld(reversed);
      assert.equal(reversed.biome, 'forest');
      assert.deepEqual(reversed.weakSections.find(section => section.start === weakSection.start), weakSection);
      assert.ok(reversed.maxDistance > running.distance);
      assert.ok(reversed.strain < .01);
      const forward = await driveUntil(page, 'w', sample => sample.distance > reversed.distance + 1 && sample.speed > 0, { releaseKey: true });
      assert.equal(forward.maxDistance, reversed.maxDistance);
      console.log('PASS: S reverses across a seam at a safe pace; W returns forward; run best stays unchanged');
      await page.keyboard.press('r');
      assert.equal((await state(page)).maxDistance, 0);
      await page.keyboard.down('a');
      await page.getByRole('heading', {name:'You lost your balance'}).waitFor();
      await page.keyboard.up('a');
      assert.equal((await state(page)).cause, 'balance');
      await page.getByRole('button', {name:'Try again'}).click();
      assert.equal((await state(page)).state, 'playing');
      console.log('PASS: R resets distance and run best; excess lean ends the run; click retries');
      await checkWeakSnap(page, weakSection);
    } else {
      throw new Error('Use verify.cjs play, endless, scene, or clip');
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log('PASS: No page errors or network requests');
  } finally {
    await browser.close();
  }
}
module.exports = { checkWorld, cross, softwareWebGL };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
