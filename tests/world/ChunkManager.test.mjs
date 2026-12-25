import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Fog, Scene } from 'three';
import { FloatingOrigin } from '../../src/core/FloatingOrigin.js';
import { Pool } from '../../src/core/Pool.js';
import { ResourceTracker } from '../../src/core/ResourceTracker.js';
import { BIOMES, CHUNK_METERS, ChunkManager } from '../../src/world/ChunkManager.js';

function setup(options) {
  const scene = new Scene();
  scene.background = new Color();
  const origin = options?.origin ?? new FloatingOrigin();
  const pool = new Pool();
  const resources = new ResourceTracker();
  const chunks = new ChunkManager({ scene, origin, pool, resources, ...options });
  return { scene, origin, pool, chunks, moveTo: meters => chunks.update(origin.toLocalZ(meters)) };
}

const rootsIn = scene => scene.children.map(root => root.position.z).sort((a, b) => b - a);
const ropeOf = root => root.children.at(-1);

test('streams only the bounded window before and after forward/backward travel', () => {
  const { chunks, scene, pool, moveTo } = setup();
  assert.equal(CHUNK_METERS, 100);
  const load = [], unload = [];
  chunks.onChunkLoad(event => load.push(event.index));
  chunks.onChunkUnload(event => unload.push(event.index));
  moveTo(99.99);
  assert.deepEqual(rootsIn(scene), [100, 0, -100, -200]);
  assert.deepEqual(load, [-1, 0, 1, 2]);
  const active = pool.stats().active;
  assert.ok(active > 0);
  const first = scene.children[0];
  const geometries = [];
  ropeOf(first).geometry.addEventListener('dispose', () => geometries.push(first));
  moveTo(100);
  assert.deepEqual(rootsIn(scene), [0, -100, -200, -300]);
  assert.deepEqual(load, [-1, 0, 1, 2, 3]);
  assert.deepEqual(unload, [-1]);
  assert.equal(first.parent, null);
  assert.deepEqual(geometries, [first]);
  assert.equal(pool.stats().active, active);
  moveTo(100.01);
  assert.equal(load.length, 5);
  assert.equal(unload.length, 1);
  moveTo(-.01);
  assert.deepEqual(rootsIn(scene), [200, 100, 0, -100]);
  assert.deepEqual(load.slice(-2), [-2, -1]);
  assert.deepEqual(unload.slice(-2), [2, 3]);
  moveTo(12_345);
  assert.deepEqual(rootsIn(scene), [-12200, -12300, -12400, -12500]);
  assert.equal(pool.stats().active, active);
});

test('selects each biome at its boundary and recreates the same props on reentry', () => {
  const { chunks, scene, moveTo } = setup({ ahead: 0, behind: 0 });
  const events = [];
  chunks.onChunkLoad(event => events.push(event));
  for (let index = -4; index < 8; index++) {
    const biome = BIOMES[(index + 4) % BIOMES.length];
    moveTo(index * CHUNK_METERS);
    assert.deepEqual(events.at(-1), { index, startMeters: index * CHUNK_METERS, biome });
    assert.equal(scene.children.length, 1);
  }
  const describeProps = () => scene.children[0].children.slice(0, -1).map(prop => ({
    type: prop.type,
    position: prop.position.toArray(),
    scale: prop.scale.toArray(),
    rotation: prop.rotation.toArray(),
  }));
  for (let i = 0; i < BIOMES.length; i++) {
    moveTo(i * CHUNK_METERS);
    const initial = describeProps();
    assert.ok(initial.length > 0);
    moveTo((i + BIOMES.length) * CHUNK_METERS);
    assert.notDeepEqual(describeProps(), initial);
    moveTo(i * CHUNK_METERS);
    assert.deepEqual(describeProps(), initial);
  }
});

test('rope center, tangent and entire tube seam agree forward and backward through a rebase', () => {
  // Exercise the rebasing contract without depending on the base branch's no-op origin.update.
  let originMeters = 0;
  let rebase;
  const origin = {
    get originMeters() { return originMeters; },
    toLocalZ: meters => originMeters - meters,
    onRebase(listener) { rebase = listener; },
    update(localZ) {
      originMeters -= localZ;
      rebase(localZ);
      return 0;
    },
  };
  const { scene, chunks, moveTo } = setup({ origin });
  origin.onRebase(offsetZ => chunks.rebase(offsetZ));
  const checkSeam = meters => {
    const boundary = origin.toLocalZ(meters);
    const left = scene.children.find(root => root.position.z === boundary + CHUNK_METERS);
    const right = scene.children.find(root => root.position.z === boundary);
    const a = ropeOf(left).geometry;
    const b = ropeOf(right).geometry;
    const { tubularSegments, radialSegments, path } = a.parameters;
    assert.equal(path.getPointAt(1).y, chunks.ropeHeightAt(meters));
    assert.deepEqual(a.tangents.at(-1).toArray(), b.tangents[0].toArray());
    for (const step of [-.001, .001]) {
      const slope = (chunks.ropeHeightAt(meters + step) - chunks.ropeHeightAt(meters)) / step;
      assert.ok(Math.abs(slope + a.tangents.at(-1).y / a.tangents.at(-1).z) < 1e-6);
    }
    for (let i = 0; i <= radialSegments; i++) {
      const end = a.attributes.position;
      const start = b.attributes.position;
      const last = tubularSegments * (radialSegments + 1) + i;
      assert.equal(end.getX(last), start.getX(i));
      assert.equal(end.getY(last), start.getY(i));
      assert.equal(end.getZ(last) + left.position.z, start.getZ(i) + right.position.z);
    }
  };
  let events = 0;
  chunks.onChunkLoad(() => events++);
  chunks.onChunkUnload(() => events++);
  moveTo(2099);
  checkSeam(2100);
  moveTo(2101);
  checkSeam(2100);
  const before = [...scene.children];
  const positions = rootsIn(scene);
  const count = events;
  const offsetZ = origin.toLocalZ(2101);
  chunks.update(origin.update(offsetZ));
  assert.equal(events, count);
  assert.deepEqual(scene.children, before);
  assert.deepEqual(rootsIn(scene), positions.map(z => z - offsetZ));
  checkSeam(2100);
  moveTo(2099);
  checkSeam(2100);
  moveTo(-101);
  checkSeam(-100);
});

test('visibility persists across streaming, and reset releases all props while keeping listeners', () => {
  const { scene, chunks, pool, moveTo } = setup({ ahead: 0, behind: 0 });
  const attached = [], detached = [];
  const stopLoading = chunks.onChunkLoad(event => {
    assert.equal(scene.children.length, 1);
    attached.push(event);
  });
  const stopUnloading = chunks.onChunkUnload(event => {
    assert.equal(scene.children.length, 0);
    assert.equal(pool.stats().active, 0);
    detached.push(event);
  });
  chunks.setRopeVisible(false);
  chunks.reset();
  assert.deepEqual(detached, []);
  moveTo(0);
  assert.equal(ropeOf(scene.children[0]).visible, true);
  chunks.setRopeVisible(false);
  assert.equal(ropeOf(scene.children[0]).visible, false);
  moveTo(100);
  assert.equal(ropeOf(scene.children[0]).visible, false);
  chunks.setRopeVisible(true);
  assert.equal(ropeOf(scene.children[0]).visible, true);
  chunks.reset();
  chunks.reset();
  assert.deepEqual(detached, attached);
  assert.equal(scene.children.length, 0);
  moveTo(100);
  assert.equal(attached.length, 3);
  stopLoading();
  stopUnloading();
  moveTo(200);
  assert.equal(attached.length, 3);
  assert.equal(detached.length, 2);
});

test('fog blends continuously in either direction and obscures the default generation horizon', () => {
  const { scene, moveTo } = setup();
  scene.fog = new Fog(0xff0000);
  function sample(meters) {
    moveTo(meters);
    assert.ok(scene.fog.isFogExp2);
    assert.ok(scene.background.equals(scene.fog.color));
    const { color, density } = scene.fog;
    assert.ok(Math.exp(-((density * (2 * CHUNK_METERS - 8)) ** 2)) < .001);
    return { color: color.clone(), density };
  }
  const urban = sample(0), forest = sample(100);
  const mid = sample(50);
  assert.notEqual(urban.density, forest.density);
  assert.ok(!urban.color.equals(forest.color));
  assert.ok(Math.abs(mid.density - (urban.density + forest.density) / 2) < 1e-12);
  assert.ok(mid.color.equals(urban.color.clone().lerp(forest.color, .5)));
  assert.ok(Math.abs(sample(99.99).density - forest.density) < 1e-8);
  assert.ok(Math.abs(sample(100.01).density - forest.density) < 1e-8);
  assert.deepEqual(sample(50), mid);
});

test('rejects chunk window counts that cannot describe a bounded integer window', () => {
  assert.throws(() => setup({ ahead: Infinity }), RangeError);
  assert.throws(() => setup({ behind: -.5 }), RangeError);
  const { scene, moveTo } = setup();
  assert.throws(() => moveTo(Infinity), RangeError);
  assert.equal(scene.children.length, 0);
});
