import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Scene, Vector3 } from 'three';
import { computeCameraFov, PERCEIVED_SPEED_CONFIG } from '../../src/config/perceivedSpeed.js';
import { PLAYER_SPEED_CONFIG } from '../../src/config/playerSpeed.js';
import { DistanceTracker } from '../../src/core/DistanceTracker.js';
import { FloatingOrigin } from '../../src/core/FloatingOrigin.js';
import { Pool } from '../../src/core/Pool.js';
import { ResourceTracker } from '../../src/core/ResourceTracker.js';
import { ChunkManager } from '../../src/world/ChunkManager.js';

const near = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) < tolerance,
  `expected ${actual} to be near ${expected}`);

function setup(perceivedSpeed, threshold) {
  const scene = new Scene();
  const origin = new FloatingOrigin(threshold);
  const chunks = new ChunkManager({
    scene, origin, pool: new Pool(), resources: new ResourceTracker(), perceivedSpeed,
  });
  origin.onRebase(offsetZ => chunks.rebase(offsetZ));
  return { scene, origin, chunks };
}

function propZ(batch, playerLocalZ) {
  const mesh = batch.children[0];
  const matrix = new Matrix4();
  mesh.getMatrixAt(0, matrix);
  return mesh.localToWorld(new Vector3().setFromMatrixPosition(matrix)).z - playerLocalZ;
}

test('camera FOV starts at base, widens with speed in either direction, and clamps at the cap', () => {
  const { maxForwardSpeed } = PLAYER_SPEED_CONFIG;
  assert.deepEqual(PERCEIVED_SPEED_CONFIG, {
    environmentSpeedScale: 3.3, cameraFovBase: 57, cameraFovBoost: 10, cameraFovMaxSpeed: maxForwardSpeed,
  });
  assert.equal(computeCameraFov(0), 57);
  assert.equal(computeCameraFov(maxForwardSpeed / 2), 62);
  assert.equal(computeCameraFov(-maxForwardSpeed / 2), 62);
  assert.equal(computeCameraFov(maxForwardSpeed * 2), 67);
  const custom = { cameraFovBase: 60, cameraFovBoost: 8, cameraFovMaxSpeed: 4 };
  assert.equal(computeCameraFov(1, custom), 62);
  assert.equal(computeCameraFov(1, { ...custom, cameraFovMaxSpeed: 0 }), 60);
});

test('scenery moves at the configured scale of signed distance and returns to its starting position', () => {
  const tuned = setup();
  const config = { environmentSpeedScale: 1 };
  const neutral = setup(config);
  const distance = new DistanceTracker();
  function update(world) {
    const playerZ = world.origin.toLocalZ(3 + distance.distance);
    world.chunks.update(playerZ);
    const currentRoot = world.scene.children.find(root => root.position.z === 0);
    return propZ(currentRoot.children[0], playerZ);
  }
  const tunedStart = update(tuned);
  const neutralStart = update(neutral);
  near(tunedStart, neutralStart * 3.3, 1e-5);
  distance.advance(10);
  near(update(tuned) - tunedStart, 33);
  near(update(neutral) - neutralStart, 10);
  distance.advance(-10);
  near(update(tuned), tunedStart);
  near(update(neutral), neutralStart);
  config.environmentSpeedScale = 3.3;
  near(update(neutral), tunedStart);
  config.environmentSpeedScale = NaN;
  near(update(neutral), neutralStart);
});

test('scenery remains continuous through rebasing and streaming while rope seams stay fixed', () => {
  const { scene, chunks, origin } = setup(undefined, 50);
  const loaded = [], unloaded = [];
  chunks.onChunkLoad(({ index }) => loaded.push(index));
  chunks.onChunkUnload(({ index }) => unloaded.push(index));
  const beforeZ = origin.toLocalZ(99);
  chunks.update(beforeZ);
  const prop = scene.children.find(root => root.position.z === -100).children[0];
  const matrixVersions = prop.children.map(mesh => mesh.instanceMatrix.version);
  const before = propZ(prop, beforeZ);
  const rebasedZ = origin.update(beforeZ);
  assert.equal(origin.originMeters, 99);
  chunks.update(rebasedZ);
  near(propZ(prop, rebasedZ), before);
  assert.deepEqual(loaded, [-1, 0, 1, 2]);
  assert.deepEqual(unloaded, []);
  for (const [meters, index] of [[101, 1], [99, 0], [-1, -1]]) {
    const playerZ = origin.update(origin.toLocalZ(meters));
    chunks.update(playerZ);
    near(propZ(prop, playerZ), before + (meters - 99) * 3.3);
    const stats = chunks.stats(playerZ);
    assert.equal(stats.chunkIndex, index);
    assert.equal(stats.activeChunkCount, 4);
    assert.equal(stats.maxRopeSeamGap, 0);
  }
  assert.deepEqual(loaded, [-1, 0, 1, 2, 3, -1, -2]);
  assert.deepEqual(unloaded, [-1, 3, 2]);
  assert.deepEqual(prop.children.map(mesh => mesh.instanceMatrix.version), matrixVersions);
});
