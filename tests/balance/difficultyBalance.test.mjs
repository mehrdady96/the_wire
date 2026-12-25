import assert from 'node:assert/strict';
import test from 'node:test';
import { BALANCE_DIFFICULTY_CONFIG, balanceZoneAt } from '../../src/config/difficultyBalance.js';
import { DIFFICULTY_SPEED_CONFIG } from '../../src/config/difficultySpeed.js';
import { PLAYER_SPEED_CONFIG } from '../../src/config/playerSpeed.js';
import { DistanceTracker } from '../../src/core/DistanceTracker.js';
import { createGame } from '../../src/game.js';
import { WeakRopeState } from '../../src/gameplay/weakRope.js';

const { initialZone, shrinkRate, minZone } = BALANCE_DIFFICULTY_CONFIG;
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

test('the narrowed edge on the HUD matches the balance fall threshold', () => {
  const normal = startGame();
  normal.hold('KeyD', true);
  const narrowed = startGame();
  narrowed.distance.advance(2000);
  narrowed.hold('KeyD', true);
  for (let i = 0; i < hz && narrowed.game.stats().state === 'playing'; i++) {
    normal.game.simulate(1 / hz);
    narrowed.game.simulate(1 / hz);
  }
  const { cause, lean } = narrowed.game.stats();
  assert.equal(cause, 'balance');
  assert.ok(lean >= minZone && lean < initialZone);
  assert.equal(normal.game.stats().state, 'playing');
  narrowed.game.drawHud();
  const edge = narrowed.nodes['lean-zone'].style;
  assert.ok(parseFloat(narrowed.nodes['lean-mark'].style.left) >= parseFloat(edge.left) + parseFloat(edge.width));
});

for (const [label, pace] of [['capped cruise', cruiseSpeed], ['capped full', maxForwardSpeed]]) {
  test(`a 150 ms reactive balancer survives at the floor at ${label} speed`, t => {
    const { initialMultiplier, growthRate, maxMultiplier } = DIFFICULTY_SPEED_CONFIG;
    const startDistance = Math.ceil(Math.max(2000, Math.log(maxMultiplier / initialMultiplier) / growthRate));
    const targetSpeed = pace * maxMultiplier;
    assert.equal(balanceZoneAt(startDistance), minZone);
    let peakLean = 0;
    for (const seed of [0, 7, 19, 43, 101]) {
      const { game, distance, hold } = startGame(seed);
      distance.advance(startDistance);
      hold('KeyW', true);
      const delayedSamples = Array(.15 * hz).fill({ lean: 0, leanRate: 0 });
      let steadySteps = 0;
      for (let i = 0; steadySteps < 360 * hz && i < 370 * hz; i++) {
        if (pace === cruiseSpeed && game.stats().speed >= targetSpeed) hold('KeyW', false);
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
        if (sample.speed === targetSpeed) steadySteps++;
      }
      assert.equal(steadySteps, 360 * hz);
      assert.ok(distance.distance >= startDistance + 360 * targetSpeed);
    }
    t.diagnostic(`5 seeds × 360 s at ${targetSpeed} m/s; peak lean ${peakLean.toFixed(3)} (limit ${minZone})`);
  });
}
