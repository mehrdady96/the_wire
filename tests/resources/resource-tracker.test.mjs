import assert from 'node:assert/strict';
import test from 'node:test';
import { ResourceTracker } from '../../src/core/ResourceTracker.js';

function disposable() {
  return { disposed: 0, dispose() { this.disposed++; } };
}

test('disposes exclusive resources, ignores absent resources, and leaves material textures alone', () => {
  const tracker = new ResourceTracker();
  const geometry = disposable(), material = disposable(), texture = disposable();
  material.map = texture;
  tracker.disposeGeometry(null);
  tracker.disposeMaterial(undefined);
  tracker.disposeTexture(null);
  tracker.disposeGeometry(geometry);
  tracker.disposeMaterial(material);
  assert.equal(geometry.disposed, 1);
  assert.equal(material.disposed, 1);
  assert.equal(texture.disposed, 0);
  tracker.disposeTexture(texture);
  assert.equal(texture.disposed, 1);
});

test('shared resources survive until their last owner releases them', () => {
  const tracker = new ResourceTracker();
  for (const method of ['disposeGeometry', 'disposeMaterial', 'disposeTexture']) {
    const resource = disposable();
    tracker.release(resource);
    assert.equal(tracker.refCount(resource), 0);
    assert.equal(resource.disposed, 0);
    assert.equal(tracker.retain(resource), resource);
    tracker.retain(resource);
    tracker.retain(resource);
    tracker.release(resource);
    assert.equal(tracker.refCount(resource), 2);
    tracker[method](resource);
    assert.equal(tracker.refCount(resource), 1);
    assert.equal(resource.disposed, 0);
    tracker.release(resource);
    tracker.release(resource);
    assert.equal(tracker.refCount(resource), 0);
    assert.equal(resource.disposed, 1);
  }
});

test('smooths FPS over recent deltas and ignores non-increasing or invalid timestamps', () => {
  const tracker = new ResourceTracker();
  assert.equal(tracker.recordFrame(NaN), null);
  assert.equal(tracker.recordFrame(10), null);
  assert.equal(tracker.recordFrame(10), null);
  assert.equal(tracker.recordFrame(0), null);
  assert.equal(tracker.recordFrame(20), 100);
  assert.equal(tracker.recordFrame(50), 50);
  assert.equal(tracker.recordFrame(Infinity), 50);
  for (let i = 1; i <= 30; i++) tracker.recordFrame(50 + i * 10);
  assert.equal(tracker.recordFrame(349), 100);
});

test('reports renderer memory, programs, scene traversal and optional heap telemetry', () => {
  const tracker = new ResourceTracker();
  const renderer = { info: { memory: { geometries: 3, textures: 2 }, programs: [1, 2, 3, 4] } };
  const scene = { traverse(visit) { for (const object of [this, {}, {}]) visit(object); } };
  assert.deepEqual(tracker.stats(renderer, scene), {
    fps: null, geometries: 3, textures: 2, programs: 4, objectCount: 3, jsHeapBytes: null,
  });
  tracker.recordFrame(0);
  tracker.recordFrame(20);
  renderer.info.programs = null;
  assert.equal(tracker.stats(renderer, scene).fps, 50);
  assert.equal(tracker.stats(renderer, scene).programs, 0);
});
