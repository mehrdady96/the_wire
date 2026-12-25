import assert from 'node:assert/strict';
import test from 'node:test';
import { PLAYER_SPEED_CONFIG, PLAYER_SPEED_MULTIPLIER, createPlayerSpeedProfile,
  overspeedExcess } from '../src/config/playerSpeed.js';

const base = {
  cruiseSpeed: 4.2, reverseCap: 4.2, maxForwardSpeed: 8.3, overspeedThreshold: 5.9,
  slowStrainThreshold: 2.4, accel: 3.3, brake: 5.6, coast: 2.1,
};

test('the default player speed profile scales every pace and acceleration by the playtest multiplier', () => {
  assert.equal(PLAYER_SPEED_MULTIPLIER, 1.5);
  assert.deepEqual(PLAYER_SPEED_CONFIG, createPlayerSpeedProfile());
  assert.equal(PLAYER_SPEED_CONFIG.multiplier, PLAYER_SPEED_MULTIPLIER);
  for (const [key, value] of Object.entries(base)) {
    assert.equal(PLAYER_SPEED_CONFIG[key], value * PLAYER_SPEED_MULTIPLIER);
  }
});

test('player speed profiles can use other positive multipliers', () => {
  assert.deepEqual(createPlayerSpeedProfile(1), { multiplier: 1, ...base, highSpeedSwayStrength: 1 });
  for (const multiplier of [.75, 2]) {
    const profile = createPlayerSpeedProfile(multiplier);
    assert.equal(profile.multiplier, multiplier);
    for (const [key, value] of Object.entries(base)) {
      assert.equal(profile[key], value * multiplier);
    }
  }
});

test('the high-speed sway strength defaults to 1 independently of the speed multiplier', () => {
  assert.equal(PLAYER_SPEED_CONFIG.highSpeedSwayStrength, 1);
  assert.equal(createPlayerSpeedProfile(2).highSpeedSwayStrength, 1);
});

test('invalid player speed multipliers are rejected', () => {
  for (const multiplier of [0, -1, NaN, Infinity]) {
    assert.throws(() => createPlayerSpeedProfile(multiplier), RangeError);
  }
});

test('rush uses the same overspeed excess at the same relative pace, and none at or below the threshold', () => {
  for (const config of [PLAYER_SPEED_CONFIG, createPlayerSpeedProfile(1), createPlayerSpeedProfile(.75)]) {
    assert.equal(overspeedExcess(0, config), 0);
    assert.equal(overspeedExcess(config.overspeedThreshold, config), 0);
    assert.ok(Math.abs(overspeedExcess(7 * config.multiplier, config) - (7 - 5.9)) < 1e-12);
  }
});
