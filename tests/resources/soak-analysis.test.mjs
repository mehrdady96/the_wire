import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeSoakSamples } from '../../tools/soak.cjs';

function telemetry(i) {
  return {
    elapsed: 2 * i,
    distance: 8 * i,
    originMeters: 2048 * Math.floor(i / 8),
    fps: 30 + i,
    geometries: 100,
    textures: 4,
    programs: 8,
    objectCount: 500,
    pool: { active: 10, free: 4 },
    jsHeapBytes: 40_000_000,
  };
}

const samples = () => Array.from({ length: 16 }, (_, i) => telemetry(i));

test('reports FPS and coverage without treating warm-up or cyclic variation as growth', () => {
  const run = samples();
  for (const [i, sample] of run.entries()) {
    sample.geometries = i < 4 ? 10 : 100 + 5 * (i % 3);
    sample.pool.free = i < 4 ? 0 : 64;
    sample.jsHeapBytes += (i % 3) * 3_000_000;
  }
  const analysis = analyzeSoakSamples(run);
  assert.equal(analysis.ok, true, analysis.failures.join('\n'));
  assert.equal(analysis.summary.warmup, 4);
  assert.equal(analysis.summary.distance, 120);
  assert.deepEqual(analysis.summary.originMeters, { min: 0, max: 2048 });
  assert.equal(analysis.summary.rebases, 1);
  assert.deepEqual(analysis.summary.fps, { min: 34, median: 39.5, avg: 39.5, max: 45 });
  assert.equal(analysis.summary.metrics.geometries.min, 100);
  assert.equal(analysis.summary.metrics.geometries.max, 110);
});

test('does not classify a one-time step or an isolated spike as sustained growth', () => {
  const run = samples();
  for (const sample of run.slice(8)) sample.textures += 2;
  run.at(-1).objectCount += 1000;
  assert.equal(analyzeSoakSamples(run).ok, true);
});

test('detects sustained growth for every resource metric independently', () => {
  const assign = {
    geometries: (sample, i) => { sample.geometries += i; },
    textures: (sample, i) => { sample.textures += i; },
    programs: (sample, i) => { sample.programs += i; },
    objectCount: (sample, i) => { sample.objectCount += i; },
    'pool.active': (sample, i) => { sample.pool.active += i; },
    'pool.free': (sample, i) => { sample.pool.free += i; },
    jsHeapBytes: (sample, i) => { sample.jsHeapBytes += i * 1_000_000; },
  };
  for (const [metric, grow] of Object.entries(assign)) {
    const run = samples();
    run.forEach(grow);
    const analysis = analyzeSoakSamples(run);
    assert.equal(analysis.ok, false);
    assert.equal(analysis.failures.length, 1);
    assert.ok(analysis.failures[0].startsWith(metric + ' grew across steady-state windows:'));
  }
});

test('respects heap tolerances and explicitly reports unavailable heap telemetry', () => {
  const run = samples();
  run.forEach((sample, i) => { sample.jsHeapBytes += i * 10; });
  assert.equal(analyzeSoakSamples(run).ok, true);
  assert.equal(analyzeSoakSamples(run, { heapGrowthBytes: 0, heapGrowthFraction: 0 }).ok, false);
  run.forEach(sample => { sample.jsHeapBytes = null; });
  const analysis = analyzeSoakSamples(run);
  assert.equal(analysis.ok, true);
  assert.equal(analysis.summary.metrics.jsHeapBytes, null);
});

test('rejects insufficient samples and missing required telemetry', () => {
  assert.match(analyzeSoakSamples([]).failures[0], /Need at least six/);
  assert.equal(analyzeSoakSamples([telemetry(0)]).ok, false);
  const run = samples();
  run.forEach(sample => { sample.fps = null; });
  delete run.at(-1).pool;
  delete run.at(-1).originMeters;
  const { ok, failures } = analyzeSoakSamples(run);
  assert.equal(ok, false);
  for (const metric of ['fps', 'pool.active', 'pool.free', 'originMeters']) {
    assert.ok(failures.some(failure => failure.toLowerCase().includes(metric.toLowerCase())));
  }
});
