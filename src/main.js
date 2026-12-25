import { createGame } from './game.js';
import { renderer, scene, START_METERS, renderScene, rebasePreview, setPreviewRopeVisible } from './scene.js';
import { FloatingOrigin } from './core/FloatingOrigin.js';
import { DistanceTracker } from './core/DistanceTracker.js';
import { Pool } from './core/Pool.js';
import { ResourceTracker } from './core/ResourceTracker.js';
import { ChunkManager } from './world/ChunkManager.js';

const distance = new DistanceTracker();
const origin = new FloatingOrigin();
const pool = new Pool();
const resources = new ResourceTracker();
const chunks = new ChunkManager({ scene, origin, pool, resources });
origin.onRebase(rebasePreview);
origin.onRebase(offsetZ => chunks.rebase(offsetZ));

function setRopeVisible(visible) {
  setPreviewRopeVisible(visible);
  chunks.setRopeVisible(visible);
}

const game = createGame({
  distance,
  onReset() {
    chunks.reset();
    origin.reset();
    distance.reset();
    setRopeVisible(true);
  },
  onSnap() { setRopeVisible(false); },
});

Object.defineProperty(window, '__wireStats', {
  get: () => ({
    ...game.stats(),
    distance: distance.distance,
    maxDistance: distance.maxDistance,
    originMeters: origin.originMeters,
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
  const playerLocalZ = origin.update(origin.toLocalZ(courseMeters));
  chunks.update(playerLocalZ);
  renderScene(playerLocalZ, chunks.ropeHeightAt(courseMeters), pose);
  resources.recordFrame(timestamp);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
