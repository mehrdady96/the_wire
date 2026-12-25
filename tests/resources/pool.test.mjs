import assert from 'node:assert/strict';
import test from 'node:test';
import { Pool } from '../../src/core/Pool.js';

test('starts empty and rejects unknown kinds and invalid registrations', () => {
  const pool = new Pool();
  assert.deepEqual(pool.stats(), { active: 0, free: 0 });
  assert.throws(() => pool.acquire('tree'), /Unknown pool kind/);
  assert.throws(() => pool.register('tree', {}), /requires create/);
  const create = () => ({});
  for (const maxFree of [-1, 1.5, Infinity, NaN, '2', null]) {
    assert.throws(() => pool.register('tree', { create, maxFree }), /Invalid maxFree/);
  }
  pool.register('tree', { create });
  assert.throws(() => pool.register('tree', { create }), /already registered/);
});

test('detaches and resets reused objects, keeping an independent cap per kind', () => {
  const pool = new Pool();
  const discarded = [];
  const create = () => ({ parent: null, removeFromParent() { this.parent = null; } });
  pool.register('tree', {
    create,
    reset: object => { object.damage = 0; },
    dispose: object => discarded.push(object),
    maxFree: 1,
  });
  pool.register('rock', { create, maxFree: 1 });

  const tree = pool.acquire('tree'), excess = pool.acquire('tree'), rock = pool.acquire('rock');
  assert.equal(tree.damage, 0);
  tree.parent = {};
  tree.damage = 12;
  assert.deepEqual(pool.stats(), { active: 3, free: 0 });
  pool.release(tree);
  pool.release(tree);
  pool.release({});
  pool.release(excess);
  pool.release(excess);
  pool.release(rock);
  assert.equal(tree.parent, null);
  assert.deepEqual(discarded, [excess]);
  assert.deepEqual(pool.stats(), { active: 0, free: 2 });
  assert.equal(pool.acquire('tree'), tree);
  assert.equal(tree.damage, 0);
  assert.equal(pool.acquire('rock'), rock);
  assert.deepEqual(pool.stats(), { active: 2, free: 0 });
});

test('caps omitted maxFree and supports always discarding with a zero cap', () => {
  const pool = new Pool();
  let disposed = 0;
  const create = () => ({});
  const dispose = () => { disposed++; };
  pool.register('tree', { create, dispose });
  pool.register('rock', { create, dispose, maxFree: 0 });
  const trees = Array.from({ length: 100 }, () => pool.acquire('tree'));
  for (const tree of trees) pool.release(tree);
  const free = pool.stats().free;
  assert.ok(free > 0 && free < trees.length);
  pool.release(pool.acquire('rock'));
  assert.deepEqual(pool.stats(), { active: 0, free });
  assert.equal(disposed, trees.length - free + 1);
});

test('dispose drains cached objects once without touching active objects', () => {
  const pool = new Pool();
  const disposed = [];
  const create = () => ({});
  pool.register('tree', { create, dispose: object => disposed.push(object) });
  pool.register('rock', { create });
  const active = pool.acquire('tree'), cached = pool.acquire('tree');
  pool.release(cached);
  pool.release(pool.acquire('rock'));
  pool.dispose();
  pool.dispose();
  assert.deepEqual(disposed, [cached]);
  assert.deepEqual(pool.stats(), { active: 1, free: 0 });
  pool.release(active);
  assert.equal(pool.acquire('tree'), active);
});
