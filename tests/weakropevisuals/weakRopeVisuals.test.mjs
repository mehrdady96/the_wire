import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, MeshStandardMaterial, Vector3 } from 'three';
import { Pool } from '../../src/core/Pool.js';
import { ResourceTracker } from '../../src/core/ResourceTracker.js';
import { createRope, ropeHeightAt } from '../../src/world/rope.js';
import { createWeakRopeVisuals } from '../../src/world/weakRopeVisuals.js';

const CHUNK_METERS = 100;
const NORMAL_RADIUS = 0.113;

function ringRadius(geometry, ringIndex) {
  const pos = geometry.getAttribute('position');
  const { tubularSegments, radialSegments, path } = geometry.parameters;
  const ringSize = radialSegments + 1;
  const center = path.getPoint(ringIndex / tubularSegments, new Vector3());
  let sum = 0;
  for (let j = 0; j < radialSegments; j++) {
    const i = ringIndex * ringSize + j;
    sum += Math.hypot(
      pos.getX(i) - center.x,
      pos.getY(i) - center.y,
      pos.getZ(i) - center.z,
    );
  }
  return sum / radialSegments;
}

function ringVertices(geometry, ringIndex) {
  const pos = geometry.getAttribute('position');
  const ringSize = geometry.parameters.radialSegments + 1;
  const out = [];
  for (let j = 0; j < ringSize; j++) {
    const i = ringIndex * ringSize + j;
    out.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
  }
  return out;
}

function makeChunk(chunkStartMeters, ropeMaterial = new MeshStandardMaterial({ color: 0x8b7356 })) {
  const root = new Group();
  const rope = createRope(chunkStartMeters, CHUNK_METERS, ropeMaterial);
  root.add(rope);
  return { root, rope, ropeMaterial };
}

test('requires a pool and treats empty or invalid sections as a no-op', () => {
  assert.throws(() => createWeakRopeVisuals(), TypeError);
  const pool = new Pool();
  const resources = new ResourceTracker();
  const visuals = createWeakRopeVisuals({ pool, resources });
  const { root, rope, ropeMaterial } = makeChunk(100);

  const detachEmpty = visuals.attach({ root, rope, chunkStartMeters: 100, sections: [] });
  assert.equal(rope.material, ropeMaterial);
  assert.equal(rope.children.length, 0);
  assert.equal(rope.geometry.groups.length, 0);
  assert.equal(pool.stats().active, 0);
  detachEmpty();
  detachEmpty();

  const detachOutOfRange = visuals.attach({
    root,
    rope,
    chunkStartMeters: 100,
    sections: [{ start: 300, end: 308 }, { start: 120, end: 120 }],
  });
  assert.equal(rope.material, ropeMaterial);
  assert.equal(rope.children.length, 0);
  assert.equal(pool.stats().active, 0);
  detachOutOfRange();
});

test('renders thinner rope, worn procedural material groups, and frayed fibers under rope', () => {
  const pool = new Pool();
  const resources = new ResourceTracker();
  const visuals = createWeakRopeVisuals({ pool, resources });
  const { root, rope, ropeMaterial } = makeChunk(100);
  const sections = [{ start: 140, end: 148 }];

  const detach = visuals.attach({ root, rope, chunkStartMeters: 100, sections });

  // Reduced thickness inside weak section, normal thickness outside
  const normalBefore = ringRadius(rope.geometry, 20);
  const normalAfter = ringRadius(rope.geometry, 75);
  const weakMid = ringRadius(rope.geometry, 44);
  assert.ok(Math.abs(normalBefore - NORMAL_RADIUS) < 1e-6);
  assert.ok(Math.abs(normalAfter - NORMAL_RADIUS) < 1e-6);
  assert.ok(weakMid < NORMAL_RADIUS * 0.65, `expected thinned radius < ${NORMAL_RADIUS * 0.65}, got ${weakMid}`);
  assert.ok(weakMid > NORMAL_RADIUS * 0.35, `expected thinned radius > ${NORMAL_RADIUS * 0.35}, got ${weakMid}`);

  // Deteriorated material via multi-material groups
  assert.ok(Array.isArray(rope.material));
  assert.equal(rope.material[0], ropeMaterial);
  const wornMaterial = rope.material[1];
  assert.notEqual(wornMaterial, ropeMaterial);
  assert.ok(wornMaterial.map?.isDataTexture);
  assert.ok(wornMaterial.bumpMap?.isDataTexture);
  assert.ok(wornMaterial.roughness >= 0.9);

  const totalIndices = rope.geometry.getIndex().count;
  const coveredIndices = rope.geometry.groups.reduce((sum, g) => sum + g.count, 0);
  assert.equal(coveredIndices, totalIndices);
  assert.ok(rope.geometry.groups.some(g => g.materialIndex === 1));
  assert.ok(rope.geometry.groups.some(g => g.materialIndex === 0));

  // Frays are attached directly under rope (not root) so snap visibility hides them
  assert.equal(root.children.length, 1);
  assert.ok(rope.children.length >= 16);
  assert.equal(pool.stats().active, rope.children.length);
  for (const child of rope.children) {
    assert.equal(child.parent, rope);
    const localOffset = -child.position.z;
    assert.ok(localOffset >= 39.5 && localOffset <= 48.5, `fray local offset ${localOffset} out of section range`);
    const expectedY = ropeHeightAt(100 + localOffset);
    assert.ok(Math.abs(child.position.y - expectedY) < 0.35);
  }

  // Detach restores original rope material, releases pooled frays, and does not dispose rope geometry
  let ropeGeoDisposed = false;
  let ropeMatDisposed = false;
  rope.geometry.addEventListener('dispose', () => { ropeGeoDisposed = true; });
  ropeMaterial.addEventListener('dispose', () => { ropeMatDisposed = true; });

  detach();
  assert.equal(rope.children.length, 0);
  assert.equal(rope.material, ropeMaterial);
  assert.equal(rope.geometry.groups.length, 0);
  assert.equal(pool.stats().active, 0);
  assert.equal(ropeGeoDisposed, false);
  assert.equal(ropeMatDisposed, false);

  // Idempotent second detach
  detach();
  assert.equal(pool.stats().active, 0);
});

test('preserves exact chunk seam endpoints even when a weak section touches boundaries', () => {
  const pool = new Pool();
  const resources = new ResourceTracker();
  const visuals = createWeakRopeVisuals({ pool, resources });

  const left = makeChunk(100);
  const right = makeChunk(200);
  const expectedLeftEnd = ringVertices(left.rope.geometry, 100);
  const expectedLeftStart = ringVertices(left.rope.geometry, 0);
  const expectedRightStart = ringVertices(right.rope.geometry, 0);

  const detachLeft = visuals.attach({
    root: left.root,
    rope: left.rope,
    chunkStartMeters: 100,
    sections: [{ start: 100, end: 108 }, { start: 192, end: 200 }],
  });
  const detachRight = visuals.attach({
    root: right.root,
    rope: right.rope,
    chunkStartMeters: 200,
    sections: [{ start: 200, end: 208 }],
  });

  assert.deepEqual(ringVertices(left.rope.geometry, 0), expectedLeftStart);
  assert.deepEqual(ringVertices(left.rope.geometry, 100), expectedLeftEnd);
  assert.deepEqual(ringVertices(right.rope.geometry, 0), expectedRightStart);

  // Verify seam gap across adjacent chunks + floating-origin rebase
  left.root.position.z = -100;
  right.root.position.z = -200;
  const checkGap = () => {
    const a = left.rope.geometry.getAttribute('position');
    const b = right.rope.geometry.getAttribute('position');
    const ringSize = left.rope.geometry.parameters.radialSegments + 1;
    let maxGap = 0;
    for (let j = 0; j < ringSize; j++) {
      const i = a.count - ringSize + j;
      maxGap = Math.max(maxGap, Math.hypot(
        a.getX(i) - b.getX(j),
        a.getY(i) - b.getY(j),
        (left.root.position.z - right.root.position.z) + (a.getZ(i) - b.getZ(j)),
      ));
    }
    return maxGap;
  };
  assert.equal(checkGap(), 0);

  // Simulate floating-origin rebase
  const offsetZ = -2048;
  left.root.position.z -= offsetZ;
  right.root.position.z -= offsetZ;
  assert.equal(checkGap(), 0);

  detachLeft();
  detachRight();
});

test('produces deterministic geometry and fray transforms on chunk re-entry', () => {
  const pool = new Pool();
  const resources = new ResourceTracker();
  const visuals = createWeakRopeVisuals({ pool, resources });
  const sections = [{ start: 235, end: 243 }];

  const snapshot = chunk => ({
    midRadius: ringRadius(chunk.rope.geometry, 39),
    frays: chunk.rope.children.map(c => ({
      pos: c.position.toArray(),
      quat: c.quaternion.toArray(),
      scale: c.scale.toArray(),
    })),
  });

  const first = makeChunk(200);
  const detachFirst = visuals.attach({ root: first.root, rope: first.rope, chunkStartMeters: 200, sections });
  const snap1 = snapshot(first);
  detachFirst();

  const second = makeChunk(200);
  const detachSecond = visuals.attach({ root: second.root, rope: second.rope, chunkStartMeters: 200, sections });
  const snap2 = snapshot(second);
  detachSecond();

  assert.deepEqual(snap2, snap1);
});

test('keeps pooled meshes, geometries, and materials flat across 200 recycled chunks', () => {
  const pool = new Pool();
  const resources = new ResourceTracker();
  const visuals = createWeakRopeVisuals({ pool, resources });
  const sharedRopeMat = new MeshStandardMaterial({ color: 0x8b7356 });

  const geometries = new Set();
  const materials = new Set();
  const activeWindow = [];
  let maxPoolFree = 0;
  let warmFree = 0;

  for (let index = 1; index <= 200; index++) {
    const startMeters = index * CHUNK_METERS;
    const chunk = makeChunk(startMeters, sharedRopeMat);
    const sectionStart = startMeters + 20 + ((index * 17) % 60);
    const detach = visuals.attach({
      root: chunk.root,
      rope: chunk.rope,
      chunkStartMeters: startMeters,
      sections: [{ start: sectionStart, end: sectionStart + 8 }],
    });

    for (const child of chunk.rope.children) {
      geometries.add(child.geometry);
      materials.add(child.material);
    }
    materials.add(chunk.rope.material[1]);
    activeWindow.push({ chunk, detach });

    if (activeWindow.length > 4) {
      const oldest = activeWindow.shift();
      oldest.detach();
      resources.disposeGeometry(oldest.chunk.rope.geometry);
    }

    const stats = pool.stats();
    if (index === 12) warmFree = stats.free;
    if (index > 12) maxPoolFree = Math.max(maxPoolFree, stats.free);
  }

  // Drain remaining active chunks
  while (activeWindow.length) {
    const item = activeWindow.shift();
    item.detach();
    resources.disposeGeometry(item.chunk.rope.geometry);
  }

  assert.equal(pool.stats().active, 0);
  assert.equal(geometries.size, 3, 'expected exactly 3 shared fray/wisp/strand geometries');
  assert.equal(materials.size, 4, 'expected exactly 4 shared materials (worn + fray + wisp + strand)');
  assert.ok(maxPoolFree <= warmFree + 32, `pool free list grew unboundedly: warm=${warmFree}, max=${maxPoolFree}`);
});

test('setIntegrity amplifies fraying in place with zero allocations and restores cleanly', () => {
  const pool = new Pool();
  const resources = new ResourceTracker();
  const visuals = createWeakRopeVisuals({ pool, resources });
  const { root, rope } = makeChunk(100);
  const detach = visuals.attach({
    root,
    rope,
    chunkStartMeters: 100,
    sections: [{ start: 130, end: 138 }],
  });

  const baseScales = rope.children.map(c => c.scale.y);
  const activeBefore = pool.stats().active;

  visuals.setIntegrity(134, 0.2);
  assert.equal(pool.stats().active, activeBefore);
  for (let i = 0; i < rope.children.length; i++) {
    assert.ok(rope.children[i].scale.y > baseScales[i]);
  }

  visuals.setIntegrity(150, 0.2);
  for (let i = 0; i < rope.children.length; i++) {
    assert.ok(Math.abs(rope.children[i].scale.y - baseScales[i]) < 1e-6);
  }

  visuals.setIntegrity(134, null);
  for (let i = 0; i < rope.children.length; i++) {
    assert.ok(Math.abs(rope.children[i].scale.y - baseScales[i]) < 1e-6);
  }

  detach();
});

test('dispose releases owned shared resources through ResourceTracker', () => {
  const pool = new Pool();
  const resources = new ResourceTracker();
  const visuals = createWeakRopeVisuals({ pool, resources });
  const { root, rope } = makeChunk(100);
  const detach = visuals.attach({
    root,
    rope,
    chunkStartMeters: 100,
    sections: [{ start: 110, end: 118 }],
  });

  const wornMat = rope.material[1];
  const colorMap = wornMat.map;
  const frayGeo = rope.children[0].geometry;
  assert.equal(resources.refCount(wornMat), 1);
  assert.equal(resources.refCount(colorMap), 1);
  assert.equal(resources.refCount(frayGeo), 1);

  detach();
  assert.equal(resources.refCount(wornMat), 1);
  assert.equal(resources.refCount(colorMap), 1);
  assert.equal(resources.refCount(frayGeo), 1);

  visuals.dispose();
  assert.equal(resources.refCount(wornMat), 0);
  assert.equal(resources.refCount(colorMap), 0);
  assert.equal(resources.refCount(frayGeo), 0);
});
