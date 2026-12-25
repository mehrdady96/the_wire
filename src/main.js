import { createGame } from './game.js';
import { renderer, scene, START_METERS, renderScene } from './scene.js';
import { FloatingOrigin } from './core/FloatingOrigin.js';
import { DistanceTracker } from './core/DistanceTracker.js';
import { Pool } from './core/Pool.js';
import { ResourceTracker } from './core/ResourceTracker.js';
import { WeakRopeState } from './gameplay/weakRope.js';
import { ChunkManager } from './world/ChunkManager.js';
import { createWeakRopeVisuals } from './world/weakRopeVisuals.js';

const distance = new DistanceTracker();
const origin = new FloatingOrigin();
const pool = new Pool();
const resources = new ResourceTracker();
const courseSeed = 43;
const weakRopeState = new WeakRopeState(courseSeed);
const weakRopeVisuals = createWeakRopeVisuals({ pool, resources });
const chunks = new ChunkManager({ scene, origin, pool, resources, courseSeed, weakRopeVisuals });
origin.onRebase(offsetZ => chunks.rebase(offsetZ));
let playerLocalZ = origin.toLocalZ(START_METERS);

const game = createGame({
  distance,
  weakRopeState,
  startMeters: START_METERS,
  onReset() {
    chunks.reset();
    origin.reset();
    distance.reset();
    playerLocalZ = origin.toLocalZ(START_METERS);
    chunks.update(playerLocalZ);
  },
  onSnap() { chunks.setRopeVisible(false); },
});

Object.defineProperty(window, '__wireStats', {
  get: () => ({
    ...game.stats(),
    distance: distance.distance,
    maxDistance: distance.maxDistance,
    courseSeed,
    originMeters: origin.originMeters,
    playerLocalZ,
    ...chunks.stats(playerLocalZ),
    ...resources.stats(renderer, scene),
    pool: pool.stats(),
  }),
});

const timeStep = 1 / 120;
let previous, accumulator = 0;
function frame(timestamp) {
  accumulator += previous === undefined ? 0 : Math.min(.10, (timestamp - previous) / 1000);
  previous = timestamp;
  while (accumulator >= timeStep) {
    game.simulate(timeStep);
    accumulator -= timeStep;
  }
  const pose = game.pose();
  if (pose.state === 'playing' || pose.state === 'falling') game.drawHud();
  const courseMeters = START_METERS + distance.distance;
  playerLocalZ = origin.update(origin.toLocalZ(courseMeters));
  chunks.update(playerLocalZ);
  weakRopeVisuals.setIntegrity(courseMeters, pose.weakIntegrity);
  renderScene(playerLocalZ, chunks.ropeHeightAt(courseMeters), pose);
  resources.recordFrame(timestamp);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
