import assert from 'node:assert/strict';
import test from 'node:test';
import { WEAK_ROPE_CONFIG, WeakRopeState, weakSectionAt, weakSectionsInChunk } from '../../src/gameplay/weakRope.js';

test('weak-rope defaults expose the five playtest tunables', () => {
  assert.deepEqual(Object.keys(WEAK_ROPE_CONFIG).sort(),
    ['deteriorationRate', 'initialIntegrity', 'sectionLength', 'spawnFrequency', 'warningDuration']);
  assert.ok(Object.values(WEAK_ROPE_CONFIG).every(value => Number.isFinite(value) && value > 0));
  assert.ok(Object.isFrozen(WEAK_ROPE_CONFIG));
});

test('the first 100 course meters remain clear', () => {
  const seed = 19;
  assert.deepEqual(weakSectionsInChunk(0, seed), []);
  assert.equal(weakSectionAt(99.99, seed), null);
  const state = new WeakRopeState(seed);
  state.reset();
  assert.deepEqual(state.update(1 / 120, 3, 4.2), { integrity: null, warning: false, broken: false });
});

test('revisiting a chunk yields the same section ranges for a seed', () => {
  const seed = 19;
  const before = weakSectionsInChunk(2, seed);
  weakSectionsInChunk(3, seed);
  assert.deepEqual(weakSectionsInChunk(2, seed), before);
});
