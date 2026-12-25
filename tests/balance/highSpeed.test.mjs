import assert from 'node:assert/strict';
import test from 'node:test';
import { balanceZoneAt } from '../../src/config/difficultyBalance.js';
import { PLAYER_SPEED_CONFIG, overspeedExcess } from '../../src/config/playerSpeed.js';
import { DIFFICULTY_SPEED_CONFIG, speedProgressionAt } from '../../src/config/difficultySpeed.js';
import { DistanceTracker } from '../../src/core/DistanceTracker.js';
import { createGame, highSpeedSway } from '../../src/game.js';
import { WeakRopeState } from '../../src/gameplay/weakRope.js';

const { maxForwardSpeed, cruiseSpeed } = PLAYER_SPEED_CONFIG;
const hz = 120;
const reactionSteps = .15 * hz;

function startGame(seed) {
  const listeners = {};
  const nodes = {};
  globalThis.window = { addEventListener: (type, listener) => { listeners[type] = listener; } };
  globalThis.document = {
    body: { dataset: {} },
    addEventListener() {},
    getElementById: id => nodes[id] ??= { dataset: {}, style: {}, addEventListener() {}, focus() {}, blur() {} },
  };
  const distance = new DistanceTracker();
  const game = createGame({ distance, weakRopeState: new WeakRopeState(seed),
    startMeters: 3, onReset() { distance.reset(); }, onSnap() {} });
  const held = new Set();
  const hold = (code, down) => {
    if (held.has(code) === down) return;
    down ? held.add(code) : held.delete(code);
    listeners[down ? 'keydown' : 'keyup']({ code, preventDefault() {} });
  };
  return { game, hold, nodes, distance };
}

// Sees the lean 150 ms late and taps against it.
function balancer({ game, hold }) {
  const seen = [];
  return () => {
    const { lean: current, leanRate } = game.stats();
    seen.push(current + .36 * leanRate);
    const lean = seen.length > reactionSteps ? seen.shift() : 0;
    hold('KeyA', lean > .05);
    hold('KeyD', lean < -.05);
    game.simulate(1 / hz);
  };
}

test('a reactive player holding W survives 60 s at max speed from any start time and course', () => {
  for (const seed of [0, 7, 19, 43, 101]) {
    for (const startTime of [0, 1.3, 2.9, 4.4, 6.1, 8.7, 13.2, 21.5]) {
      const run = startGame(seed);
      const step = balancer(run);
      run.hold('KeyW', true);
      for (let i = 0; i < startTime * hz; i++) {
        const { speed, speedProgression } = run.game.stats();
        if (speed >= cruiseSpeed * speedProgression) run.hold('KeyW', false);
        step();
      }
      run.hold('KeyW', true);
      let atMax = 0;
      for (let i = 0; atMax < 60 * hz && i < 70 * hz; i++) {
        step();
        const { state, speed, speedProgression, cause } = run.game.stats();
        assert.equal(state, 'playing', `seed ${seed}, start ${startTime}: ${cause} after ${atMax / hz} s`);
        if (speed === maxForwardSpeed * speedProgression) atMax++;
      }
      assert.equal(atMax, 60 * hz);
      run.game.drawHud();
      assert.equal(run.nodes['speed-label'].textContent, 'Fast – harder to balance');
    }
  }
});

test('holding W at max speed after releasing balance corrections still falls by leaning too far', () => {
  const run = startGame(43);
  const step = balancer(run);
  run.hold('KeyW', true);
  for (let i = 0; i < 3 * hz; i++) step();
  const atSpeed = run.game.stats();
  assert.equal(atSpeed.state, 'playing');
  assert.equal(atSpeed.speed, maxForwardSpeed * atSpeed.speedProgression);
  run.hold('KeyA', false);
  run.hold('KeyD', false);
  for (let i = 0; i < 30 * hz && run.game.stats().state === 'playing'; i++) run.game.simulate(1 / hz);
  const { cause, speed, speedProgression, lean } = run.game.stats();
  assert.equal(cause, 'balance');
  assert.equal(speed, maxForwardSpeed * speedProgression);
  assert.ok(Math.abs(lean) >= balanceZoneAt(run.distance.maxDistance));
});

test('the speed progression uses configurable initial, growth and cap values', () => {
  const config = { initialMultiplier: .8, growthRate: Math.log(2) / 100, maxMultiplier: 2.5 };
  assert.equal(speedProgressionAt(0, config), .8);
  assert.equal(speedProgressionAt(-100, config), .8);
  assert.equal(speedProgressionAt(100, config), 1.6);
  assert.equal(speedProgressionAt(1000, config), 2.5);
});

test('forward movement smoothly raises actual speed and cadence to the distance cap', () => {
  const run = startGame(43);
  const step = balancer(run);
  run.hold('KeyW', true);
  for (let i = 0; i < 3 * hz; i++) step();
  const { maxMultiplier } = DIFFICULTY_SPEED_CONFIG;
  let previous = run.game.stats();
  let previousDistance = run.distance.distance;
  let previousSteps = run.game.pose().steps;
  while (run.distance.distance < 3000) {
    step();
    const current = run.game.stats();
    const steps = run.game.pose().steps;
    const traveled = run.distance.distance - previousDistance;
    assert.equal(current.state, 'playing');
    assert.equal(current.speedProgression, speedProgressionAt(run.distance.maxDistance));
    assert.ok(current.speedProgression >= previous.speedProgression && current.speedProgression - previous.speedProgression < .001);
    assert.ok(current.speed >= previous.speed && current.speed - previous.speed < .01);
    assert.ok(Math.abs(traveled * hz - previous.speed) < 1e-9);
    assert.ok(Math.abs(steps - previousSteps - traveled * 1.32) < 1e-9);
    assert.equal(run.game.pose().speed, maxForwardSpeed);
    previous = current;
    previousDistance = run.distance.distance;
    previousSteps = steps;
  }
  assert.equal(previous.speedProgression, maxMultiplier);
  assert.equal(previous.speed, maxForwardSpeed * maxMultiplier);
});

test('standing still and reversing do not change speed difficulty; restarting resets it', () => {
  const run = startGame(43);
  const step = balancer(run);
  run.hold('Enter', true);
  for (let i = 0; i < hz; i++) step();
  assert.equal(run.distance.distance, 0);
  assert.equal(run.game.stats().speedProgression, speedProgressionAt(0));

  run.hold('KeyW', true);
  for (let i = 0; i < 6 * hz; i++) step();
  run.hold('KeyW', false);
  run.hold('KeyS', true);
  for (let i = 0; i < 2 * hz; i++) step();
  const farthest = run.distance.maxDistance;
  const progression = run.game.stats().speedProgression;
  assert.ok(progression > speedProgressionAt(0));
  for (let i = 0; i < 2 * hz; i++) step();
  assert.equal(run.distance.maxDistance, farthest);
  assert.ok(run.distance.distance < farthest);
  assert.equal(run.game.stats().speedProgression, progression);
  assert.equal(run.game.stats().speed, -PLAYER_SPEED_CONFIG.reverseCap * progression);

  run.hold('KeyS', false);
  run.hold('KeyR', true);
  assert.equal(run.distance.maxDistance, 0);
  assert.equal(run.game.stats().speed, 0);
  assert.equal(run.game.stats().speedProgression, speedProgressionAt(0));
});

test('high-speed sway is zero-mean, alternates at a reactable rate, grows with speed and is capped', () => {
  const excess = overspeedExcess(maxForwardSpeed);
  const crossings = [];
  let sum = 0, previous = 0;
  for (let i = 1; i <= 600 * hz; i++) {
    const sway = highSpeedSway(i / hz, 1, excess);
    assert.ok(Math.abs(sway) <= 1);
    if (previous && Math.sign(sway) !== Math.sign(previous)) crossings.push(i / hz);
    sum += sway;
    previous = sway;
  }
  assert.ok(Math.abs(sum / (600 * hz)) < .01);
  const rates = crossings.slice(1).map((time, i) => .5 / (time - crossings[i]));
  assert.ok(Math.min(...rates) >= .5 && Math.max(...rates) <= 1.5);
  assert.ok(Math.max(...rates) - Math.min(...rates) > .5);
  const peak = (amount, strength) => Math.abs(highSpeedSway(.25, 1, amount, strength)) /
    Math.abs(highSpeedSway(.25, 1, 0, 1)) * .5;
  assert.ok(peak(0, 1) < peak(1, 1) && peak(1, 1) < peak(excess, 1));
  assert.equal(peak(excess, 100), peak(excess, 1));
  assert.equal(highSpeedSway(.25, 1, excess, 0), 0);
});
