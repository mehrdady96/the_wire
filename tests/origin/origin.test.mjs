import assert from 'node:assert/strict';
import test from 'node:test';
import { DistanceTracker } from '../../src/core/DistanceTracker.js';
import { FloatingOrigin } from '../../src/core/FloatingOrigin.js';

test('rebases at the threshold in either direction before notifying listeners', () => {
  const origin = new FloatingOrigin();
  const notifications = [];
  origin.onRebase(offsetZ => notifications.push([offsetZ, origin.originMeters]));

  assert.equal(origin.originMeters, 0);
  assert.equal(origin.update(-2047.75), -2047.75);
  assert.equal(origin.update(2047.75), 2047.75);
  assert.deepEqual(notifications, []);

  assert.equal(origin.update(-2048), 0);
  assert.equal(origin.toLocalZ(2048), 0);
  assert.equal(origin.update(2048), 0);
  assert.deepEqual(notifications, [[-2048, 2048], [2048, 0]]);
});

test('reset restores both positive and negative origins and preserves subscriptions', () => {
  const origin = new FloatingOrigin(8);
  const notifications = [];
  const unsubscribe = origin.onRebase(offsetZ => notifications.push(offsetZ));

  origin.reset();
  assert.deepEqual(notifications, []);
  for (const courseMeters of [8, -8]) {
    let rootZ = origin.toLocalZ(3);
    const detach = origin.onRebase(offsetZ => { rootZ -= offsetZ; });
    assert.equal(origin.update(origin.toLocalZ(courseMeters)), 0);
    assert.equal(rootZ, origin.toLocalZ(3));
    origin.reset();
    assert.equal(origin.originMeters, 0);
    assert.equal(rootZ, -3);
    detach();
  }
  unsubscribe();
  assert.equal(origin.update(-9), 0);
  assert.deepEqual(notifications, [-8, 8, 8, -8]);
});

test('tracks signed progress and keeps the best from zero until a new run', () => {
  const tracker = new DistanceTracker();
  assert.equal(tracker.distance, 0);
  assert.equal(tracker.maxDistance, 0);
  tracker.advance(-2);
  assert.equal(tracker.distance, -2);
  assert.equal(tracker.maxDistance, 0);
  tracker.advance(0);
  tracker.advance(3);
  tracker.advance(-1.5);
  assert.equal(tracker.distance, -0.5);
  assert.equal(tracker.maxDistance, 1);
  tracker.reset();
  assert.equal(tracker.distance, 0);
  assert.equal(tracker.maxDistance, 0);
});

test('keeps sub-meter progress exact and local coordinates bounded over millions of meters', () => {
  const tracker = new DistanceTracker();
  const origin = new FloatingOrigin();
  const startMeters = 3;
  const step = 100.125;
  const steps = 50_000;
  let forwardRebases = 0;
  let backwardRebases = 0;
  origin.onRebase(offsetZ => {
    if (offsetZ < 0) forwardRebases++;
    else backwardRebases++;
  });

  function move(delta, distance, maxDistance) {
    tracker.advance(delta);
    const courseMeters = startMeters + tracker.distance;
    const nearbyCourseMeters = courseMeters + 16;
    let rootZ = origin.toLocalZ(nearbyCourseMeters);
    const detach = origin.onRebase(offsetZ => { rootZ -= offsetZ; });
    const playerZ = origin.update(origin.toLocalZ(courseMeters));
    detach();

    assert.equal(tracker.distance, distance);
    assert.equal(tracker.maxDistance, maxDistance);
    assert.equal(origin.originMeters - playerZ, startMeters + distance);
    assert.ok(Math.abs(playerZ) < origin.threshold);
    assert.ok(Math.abs(rootZ) < origin.threshold + 16);
    assert.equal(playerZ - rootZ, 16);
  }

  for (let i = 1; i <= steps; i++) move(step, i * step, i * step);
  for (let i = steps - 1; i >= -steps; i--) move(-step, i * step, steps * step);
  assert.ok(forwardRebases > 1000);
  assert.ok(backwardRebases > 1000);
  origin.reset();
  assert.equal(tracker.distance, -steps * step);
  assert.equal(tracker.maxDistance, steps * step);
});

test('preserves small deltas through long fractional runs and signed cancellation', () => {
  const tracker = new DistanceTracker();
  tracker.advance(5_000_000);
  for (let i = 0; i < 100_000; i++) tracker.advance(0.1);
  assert.equal(tracker.distance, 5_010_000);
  assert.equal(tracker.maxDistance, tracker.distance);
  for (let i = 0; i < 100_000; i++) tracker.advance(-0.1);
  assert.equal(tracker.distance, 5_000_000);
  assert.equal(tracker.maxDistance, 5_010_000);

  tracker.reset();
  const longDistance = 2 ** 42;
  const smallStep = 2 ** -12;
  tracker.advance(longDistance);
  tracker.advance(smallStep);
  assert.equal(tracker.distance, longDistance);
  tracker.advance(-longDistance);
  assert.equal(tracker.distance, smallStep);
  assert.equal(tracker.maxDistance, longDistance);
  tracker.reset();
  assert.equal(tracker.distance, 0);
  assert.equal(tracker.maxDistance, 0);
});
