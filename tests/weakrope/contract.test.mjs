import assert from 'node:assert/strict';
import test from 'node:test';
import { PLAYER_SPEED_CONFIG } from '../../src/config/playerSpeed.js';
import { DistanceTracker } from '../../src/core/DistanceTracker.js';
import { FloatingOrigin } from '../../src/core/FloatingOrigin.js';
import { WEAK_ROPE_CONFIG, WeakRopeState, weakSectionAt, weakSectionsInChunk } from '../../src/gameplay/weakRope.js';

const seed = 19;
const dt = 1 / 120;
const { cruiseSpeed, reverseCap, overspeedThreshold, maxForwardSpeed } = PLAYER_SPEED_CONFIG;
const { sectionLength, initialIntegrity, deteriorationRate, spawnFrequency, warningDuration,
  reverseDrainMultiplier } = WEAK_ROPE_CONFIG;

function findSection(fromChunk = 1, matches = () => true) {
  for (let index = fromChunk; index < fromChunk + 1024; index++) {
    const [section] = weakSectionsInChunk(index, seed);
    if (section && matches(section, index)) return section;
  }
  assert.fail('Expected a matching weak section in the fixture course');
}

test('weak-rope defaults expose the playtest tunables', () => {
  assert.deepEqual(Object.keys(WEAK_ROPE_CONFIG).sort(),
    ['deteriorationRate', 'initialIntegrity', 'reverseDrainMultiplier', 'sectionLength', 'spawnFrequency', 'warningDuration']);
  assert.ok(Object.values(WEAK_ROPE_CONFIG).every(value => Number.isFinite(value) && value > 0));
  assert.ok(Object.isFrozen(WEAK_ROPE_CONFIG));
  assert.equal(deteriorationRate, 1 / 5);
  assert.equal(reverseDrainMultiplier, .55);
});

test('the first 100 course meters remain clear', () => {
  const seed = 19;
  assert.deepEqual(weakSectionsInChunk(0, seed), []);
  assert.equal(weakSectionAt(99.99, seed), null);
  const state = new WeakRopeState(seed);
  state.reset();
  assert.deepEqual(state.update(1 / 120, 3, cruiseSpeed), { integrity: null, warning: false, broken: false });
});

test('revisiting a chunk yields the same section ranges for a seed', () => {
  const seed = 19;
  const before = weakSectionsInChunk(2, seed);
  weakSectionsInChunk(3, seed);
  assert.deepEqual(weakSectionsInChunk(2, seed), before);
});

test('seeded chunks spawn at most one wholly contained section and share the point query layout', () => {
  let count = 0;
  let changed = 0;
  for (let index = 1; index <= 1024; index++) {
    const sections = weakSectionsInChunk(index, seed);
    const other = weakSectionsInChunk(index, seed + 1);
    changed += JSON.stringify(sections) !== JSON.stringify(other);
    assert.ok(sections.length <= 1);
    const [section] = sections;
    if (!section) {
      assert.equal(weakSectionAt(index * 100 + 50, seed), null);
      continue;
    }
    count++;
    const { start, end } = section;
    assert.ok(start >= index * 100 && end <= (index + 1) * 100);
    assert.equal(end - start, sectionLength);
    assert.deepEqual(weakSectionAt(start, seed), section);
    assert.deepEqual(weakSectionAt(end - .001, seed), section);
    assert.notDeepEqual(weakSectionAt(end, seed), section);
    assert.notDeepEqual(weakSectionAt(start - .001, seed), section);
  }
  assert.ok(Math.abs(count / 1024 - spawnFrequency) < .08);
  assert.ok(changed > 0);
  assert.deepEqual(weakSectionsInChunk(1), weakSectionsInChunk(1, 0));
});

test('negative, fractional, or non-finite chunk indices have no layout', () => {
  for (const index of [-1, .5, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.deepEqual(weakSectionsInChunk(index, seed), []);
  }
  for (const distance of [-110, NaN, Infinity, -Infinity]) {
    assert.equal(weakSectionAt(distance, seed), null);
  }
});

test('absolute section queries and active integrity survive a floating-origin rebase and reversal', () => {
  const section = findSection(21);
  const distance = new DistanceTracker();
  const origin = new FloatingOrigin();
  const state = new WeakRopeState(seed);
  const courseMeters = () => 3 + distance.distance;
  distance.advance(section.start + 1 - 3);
  const integrity = state.update(dt, courseMeters(), cruiseSpeed).integrity;
  assert.deepEqual(weakSectionAt(courseMeters(), seed), section);
  assert.equal(origin.update(origin.toLocalZ(courseMeters())), 0);
  assert.ok(origin.originMeters > 2048);
  distance.advance(-.5);
  assert.deepEqual(weakSectionAt(courseMeters(), seed), section);
  assert.equal(state.update(dt, courseMeters(), -cruiseSpeed).integrity,
    integrity - deteriorationRate * reverseDrainMultiplier * dt);
  distance.advance(-2);
  assert.equal(state.update(dt, courseMeters(), -cruiseSpeed).integrity, null);
  distance.advance(2);
  assert.deepEqual(weakSectionAt(courseMeters(), seed), section);
});

test('warning uses approach time and direction and starts outside the half-open range', () => {
  const { start, end } = findSection();
  const state = new WeakRopeState(seed);
  const reach = cruiseSpeed * warningDuration;
  assert.equal(state.update(dt, start - reach - .001, cruiseSpeed).warning, false);
  assert.deepEqual(state.update(dt, start - reach, cruiseSpeed), { integrity: null, warning: true, broken: false });
  assert.equal(state.update(dt, start - reach, cruiseSpeed / 2).warning, false);
  assert.equal(state.update(dt, start - .1, -cruiseSpeed).warning, false);
  assert.equal(state.update(dt, start - .1, 0).warning, false);
  assert.equal(state.update(dt, start, cruiseSpeed).warning, false);
  assert.equal(state.update(dt, end + reach + .001, -cruiseSpeed).warning, false);
  assert.equal(state.update(dt, end + reach, -cruiseSpeed).warning, true);
  assert.deepEqual(state.update(dt, end, -cruiseSpeed), { integrity: null, warning: true, broken: false });
});

test('warnings can see sections in neighboring chunks, including sections ending at a seam', () => {
  const forward = findSection(1, ({ start }, index) => start === index * 100);
  const backward = findSection(1, ({ end }, index) => end === (index + 1) * 100);
  const state = new WeakRopeState(seed);
  const reach = cruiseSpeed * warningDuration;
  assert.equal(state.update(dt, forward.start - reach, cruiseSpeed).warning, true);
  assert.equal(state.update(dt, backward.end + reach, -cruiseSpeed).warning, true);
});

test('a fresh section breaks after about 5 s at cruise pace and 2.5 s when stalled', () => {
  const { start } = findSection();
  for (const [speed, expectedSteps] of [[cruiseSpeed, 600], [0, 301]]) {
    const state = new WeakRopeState(seed);
    let steps = 1;
    while (!state.update(dt, start + 1, speed).broken && steps < 1000) steps++;
    assert.equal(steps, expectedSteps, `broke after ${steps * dt} s at ${speed} m/s`);
  }
});

test('forward cruise drains at the configured rate and reverse drain is reduced', () => {
  const { start } = findSection();
  const entry = start + 1;
  const cruise = new WeakRopeState(seed).update(.5, entry, cruiseSpeed).integrity;
  assert.equal(cruise, initialIntegrity - deteriorationRate * .5);
  const slowForward = new WeakRopeState(seed).update(.5, entry, cruiseSpeed / 2).integrity;
  const slowReverse = new WeakRopeState(seed).update(.5, entry, -cruiseSpeed / 2).integrity;
  const reverseCruise = new WeakRopeState(seed).update(.5, entry, -cruiseSpeed).integrity;
  const fast = new WeakRopeState(seed).update(.5, entry, maxForwardSpeed).integrity;
  assert.equal(slowForward, initialIntegrity - deteriorationRate * 1.5 * .5);
  assert.ok(slowForward < cruise && cruise < fast);
  assert.ok(slowReverse < reverseCruise && reverseCruise > cruise);
  assert.equal(slowReverse, initialIntegrity - (initialIntegrity - slowForward) * reverseDrainMultiplier);
});

test('the default section breaks a slow crossing but survives one at cruise pace or faster', () => {
  const { start, end } = findSection();
  const cross = speed => {
    const state = new WeakRopeState(seed);
    for (let step = 1; step * Math.abs(speed) * dt < sectionLength; step++) {
      const position = (speed > 0 ? start : end) + step * speed * dt;
      if (state.update(dt, position, speed).broken) return true;
    }
    return state.update(dt, speed > 0 ? end : start - .01, speed).broken;
  };
  assert.equal(cross(2.5), true);
  assert.equal(cross(3), false);
  assert.equal(cross(cruiseSpeed), false);
  assert.equal(cross(overspeedThreshold), false);
  assert.equal(cross(maxForwardSpeed), false);
  assert.equal(cross(-reverseCap), false);
});

test('a full reverse crossing at the configured cap survives with integrity to spare', () => {
  const { start, end } = findSection();
  const state = new WeakRopeState(seed);
  const steps = Math.floor(sectionLength / (reverseCap * dt));
  for (let step = 1; step <= steps; step++) {
    const status = state.update(dt, end - step * reverseCap * dt, -reverseCap);
    assert.equal(status.broken, false);
    assert.ok(status.integrity > .2);
  }
  assert.deepEqual(state.update(dt, start - .01, -reverseCap),
    { integrity: null, warning: false, broken: false });
});

test('stalling breaks at zero, break latches outside, and reset keeps the seed and reuses status', () => {
  const { start, end } = findSection();
  const state = new WeakRopeState(seed);
  const status = state.update(0, start, 0);
  assert.deepEqual(status, { integrity: initialIntegrity, warning: false, broken: false });
  assert.strictEqual(state.update(2.5, start, 0), status);
  assert.deepEqual(status, { integrity: 0, warning: false, broken: true });
  assert.deepEqual(state.update(dt, end + .01, cruiseSpeed), { integrity: null, warning: false, broken: true });
  assert.deepEqual(state.update(dt, start, cruiseSpeed), { integrity: 0, warning: false, broken: true });
  state.reset();
  assert.deepEqual(status, { integrity: null, warning: false, broken: false });
  assert.strictEqual(state.update(0, start, cruiseSpeed), status);
  assert.equal(status.integrity, initialIntegrity);
});

test('leaving clears active integrity and invalid steps do not poison it', () => {
  const { start, end } = findSection();
  const state = new WeakRopeState(seed);
  const damaged = state.update(dt, start, cruiseSpeed).integrity;
  assert.ok(damaged < initialIntegrity);
  for (const invalidStep of [-dt, NaN, Infinity]) {
    assert.equal(state.update(invalidStep, start, cruiseSpeed).integrity, damaged);
  }
  assert.equal(state.update(dt, start, NaN).integrity, damaged);
  assert.deepEqual(state.update(dt, NaN, cruiseSpeed), { integrity: null, warning: false, broken: false });
  assert.equal(state.update(dt, end, 0).integrity, null);
  assert.equal(state.update(0, start, 0).integrity, initialIntegrity);
});
