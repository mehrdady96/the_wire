import assert from 'node:assert/strict';
import test from 'node:test';
import { BALANCE_DIFFICULTY_CONFIG, balanceDriftAt, balanceZoneAt, visualTiltAt } from '../../src/config/difficultyBalance.js';
import { DIFFICULTY_SPEED_CONFIG } from '../../src/config/difficultySpeed.js';
import { PLAYER_SPEED_CONFIG } from '../../src/config/playerSpeed.js';
import { DistanceTracker } from '../../src/core/DistanceTracker.js';
import { createGame } from '../../src/game.js';
import { WeakRopeState } from '../../src/gameplay/weakRope.js';

const { initialZone, shrinkRate, minZone, maxVisualTilt } = BALANCE_DIFFICULTY_CONFIG;
const { cruiseSpeed, maxForwardSpeed } = PLAYER_SPEED_CONFIG;
const hz = 120;

function startGame(seed = 43) {
  const listeners = {};
  const nodes = {};
  const distance = new DistanceTracker();
  globalThis.window = { addEventListener: (type, listener) => { listeners[type] = listener; } };
  globalThis.document = {
    body: { dataset: {} },
    addEventListener() {},
    getElementById: id => nodes[id] ??= { dataset: {}, style: {}, addEventListener() {}, focus() {}, blur() {} },
  };
  const game = createGame({ distance, weakRopeState: new WeakRopeState(seed),
    startMeters: 3, onReset: () => distance.reset(), onSnap() {} });
  const held = new Set();
  function hold(code, down) {
    if (held.has(code) === down) return;
    down ? held.add(code) : held.delete(code);
    listeners[down ? 'keydown' : 'keyup']({ code, preventDefault() {} });
  }
  hold('Enter', true);
  return { game, distance, hold, nodes };
}

test('the safe zone decays smoothly with distance, then holds its floor', () => {
  assert.equal(balanceZoneAt(0), initialZone);
  assert.equal(balanceZoneAt(-10), initialZone);
  let previous = initialZone;
  for (let meters = 1; meters <= 2100; meters++) {
    const zone = balanceZoneAt(meters);
    assert.ok(zone <= previous);
    assert.ok(previous - zone <= initialZone * shrinkRate);
    previous = zone;
  }
  assert.ok(balanceZoneAt(1000) < initialZone && balanceZoneAt(1000) > minZone);
  assert.equal(balanceZoneAt(2000), minZone);
  assert.equal(balanceZoneAt(1e6), minZone);
  assert.equal(balanceZoneAt(1000, { initialZone: .6, shrinkRate: 0, minZone: .2 }), .6);
  assert.equal(balanceZoneAt(1000, { initialZone: .6, shrinkRate: .01, minZone: .2 }), .2);
});

test('visual tilt scales to the same maximum at either edge of the starting and floor zones', () => {
  for (const [meters, expectedZone] of [[0, initialZone], [2000, minZone]]) {
    const zone = balanceZoneAt(meters);
    assert.equal(zone, expectedZone);
    assert.equal(visualTiltAt(0, zone), 0);
    for (const side of [-1, 1]) {
      assert.equal(visualTiltAt(side * zone / 2, zone), side * maxVisualTilt / 2);
      assert.equal(visualTiltAt(side * zone, zone), side * maxVisualTilt);
      assert.equal(visualTiltAt(side * zone * 2, zone), side * maxVisualTilt);
    }
  }
  assert.equal(visualTiltAt(.1, .2, { maxVisualTilt: .6 }), .3);
  assert.equal(visualTiltAt(0, 0), 0);
  assert.equal(visualTiltAt(.1, -.2), 0);
});

test('the HUD narrows with run best, not time or reversing, and widens when restarted', () => {
  const { game, distance, hold, nodes } = startGame();
  const marker = nodes['lean-mark'].style;
  const zone = nodes['lean-zone'].style;
  const initialWidth = parseFloat(zone.width);
  const initialPosition = marker.left;
  distance.advance(750);
  game.drawHud();
  const narrowed = zone.width;
  assert.ok(parseFloat(narrowed) < initialWidth);
  assert.equal(marker.left, initialPosition);
  assert.ok(Math.abs(parseFloat(zone.left) + parseFloat(narrowed) / 2 - 50) < 1e-10);
  distance.advance(-100);
  for (let i = 0; i < hz; i++) game.simulate(1 / hz);
  game.drawHud();
  assert.equal(game.stats().elapsed > 0, true);
  assert.equal(distance.distance, 650);
  assert.equal(zone.width, narrowed);
  hold('KeyR', true);
  assert.equal(distance.maxDistance, 0);
  assert.equal(parseFloat(zone.width), initialWidth);
});

test('the marker crosses the safe band on the same step as a balance fall', () => {
  for (const meters of [0, 1000, 2000]) {
    for (const key of ['KeyA', 'KeyD']) {
      const { game, distance, hold, nodes } = startGame();
      distance.advance(meters);
      const zone = balanceZoneAt(meters);
      hold(key, true);
      for (let i = 0; i < 2 * hz && game.stats().state === 'playing'; i++) {
        const { lean, visualTilt } = game.pose();
        assert.ok(Math.abs(lean) < zone);
        assert.equal(visualTilt, lean / zone * maxVisualTilt);
        game.drawHud();
        const edge = nodes['lean-zone'].style;
        const marker = parseFloat(nodes['lean-mark'].style.left);
        assert.ok(marker > parseFloat(edge.left) && marker < parseFloat(edge.left) + parseFloat(edge.width));
        game.simulate(1 / hz);
      }
      const { cause, lean } = game.stats();
      assert.equal(cause, 'balance');
      assert.ok(Math.abs(lean) >= balanceZoneAt(meters));
      const pose = game.pose();
      assert.equal(pose.state, 'falling');
      assert.equal(pose.falling, 0);
      assert.equal(pose.visualTilt, key === 'KeyA' ? -maxVisualTilt : maxVisualTilt);
      game.drawHud();
      const edge = nodes['lean-zone'].style;
      const marker = parseFloat(nodes['lean-mark'].style.left);
      assert.ok(key === 'KeyA' ? marker <= parseFloat(edge.left) :
        marker >= parseFloat(edge.left) + parseFloat(edge.width));
    }
  }
});

test('drift is bounded and can be turned off or varied independently', () => {
  let changes = 0;
  for (let i = 0; i < 60 * hz; i++) {
    const time = i / hz;
    const drift = balanceDriftAt(time);
    assert.ok(Math.abs(drift) <= BALANCE_DIFFICULTY_CONFIG.driftStrength);
    assert.equal(Math.abs(balanceDriftAt(time, { ...BALANCE_DIFFICULTY_CONFIG, driftStrength: 0 })), 0);
    if (drift !== balanceDriftAt(time, { ...BALANCE_DIFFICULTY_CONFIG, driftVariation: 0 })) changes++;
  }
  assert.ok(changes > 0);
});

test('walking at cruise pace without A/D falls within a few seconds', t => {
  const { game, hold } = startGame();
  hold('KeyW', true);
  while (game.stats().state === 'playing' && game.stats().elapsed < 5) {
    const { speed, speedProgression } = game.stats();
    if (speed >= cruiseSpeed * speedProgression) hold('KeyW', false);
    game.simulate(1 / hz);
  }
  const { cause, elapsed, speed, speedProgression } = game.stats();
  assert.equal(cause, 'balance');
  assert.equal(speed, cruiseSpeed * speedProgression);
  assert.ok(elapsed >= 1.5 && elapsed <= 5);
  t.diagnostic(`No A/D at cruise: balance fall after ${elapsed.toFixed(2)} s`);
});

for (const [label, pace, atFloor, seconds] of [
  ['starting cruise', cruiseSpeed, false, 60],
  ['capped cruise', cruiseSpeed, true, 360],
  ['capped full', maxForwardSpeed, true, 360],
]) {
  test(`a 150 ms reactive balancer survives at the floor at ${label} speed`, t => {
    const { initialMultiplier, growthRate, maxMultiplier } = DIFFICULTY_SPEED_CONFIG;
    const startDistance = atFloor ? Math.ceil(Math.max(2000, Math.log(maxMultiplier / initialMultiplier) / growthRate)) : 0;
    assert.equal(balanceZoneAt(startDistance), atFloor ? minZone : initialZone);
    let peakLean = 0;
    for (const seed of [0, 7, 19, 43, 101]) {
      const { game, distance, hold } = startGame(seed);
      distance.advance(startDistance);
      hold('KeyW', true);
      const delayedSamples = Array(.15 * hz).fill({ lean: 0, leanRate: 0 });
      let steadySteps = 0;
      for (let i = 0; steadySteps < seconds * hz && i < (seconds + 10) * hz; i++) {
        const { speed, speedProgression } = game.stats();
        if (pace === cruiseSpeed && speed >= pace * speedProgression) hold('KeyW', false);
        const slot = i % delayedSamples.length;
        const { lean, leanRate } = delayedSamples[slot];
        delayedSamples[slot] = game.stats();
        const projected = lean + .36 * leanRate;
        hold('KeyA', projected > .056);
        hold('KeyD', projected < -.056);
        game.simulate(1 / hz);
        const sample = game.stats();
        assert.equal(sample.state, 'playing', `seed ${seed}, ${sample.elapsed}s: ${sample.cause}`);
        peakLean = Math.max(peakLean, Math.abs(sample.lean));
        if (sample.speed === pace * sample.speedProgression) steadySteps++;
      }
      assert.equal(steadySteps, seconds * hz);
      assert.ok(distance.distance >= startDistance + seconds * pace * (atFloor ? maxMultiplier : initialMultiplier));
    }
    t.diagnostic(`5 seeds × ${seconds} s at ${atFloor ? pace * maxMultiplier : pace} m/s ${atFloor ? '(capped)' : 'before ramp'}; peak lean ${peakLean.toFixed(3)}`);
  });
}
