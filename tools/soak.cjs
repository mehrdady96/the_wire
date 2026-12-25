const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

const countMetrics = {
  geometries: sample => sample.geometries,
  textures: sample => sample.textures,
  programs: sample => sample.programs,
  objectCount: sample => sample.objectCount,
  'pool.total': sample => sample.pool?.active + sample.pool?.free,
};

const poolBreakdown = {
  'pool.active': sample => sample.pool?.active,
  'pool.free': sample => sample.pool?.free,
};

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

function analyzeSoakSamples(samples, { heapGrowthBytes = 4 * 1024 ** 2, heapGrowthFraction = 0.1 } = {}) {
  const warmup = Math.min(samples.length, Math.max(1, Math.floor(samples.length / 4)));
  const steady = samples.slice(warmup);
  const failures = [];
  const summary = {
    samples: samples.length,
    warmup,
    elapsed: samples.at(-1)?.elapsed ?? 0,
    distance: samples.length ? samples.at(-1).distance - samples[0].distance : 0,
    originMeters: null,
    rebases: 0,
    fps: null,
    metrics: {},
  };

  for (const key of ['elapsed', 'distance', 'originMeters']) {
    if (samples.some(sample => !Number.isFinite(sample[key]))) failures.push(`Missing or invalid ${key} telemetry`);
  }
  if (samples.length && samples.every(sample => Number.isFinite(sample.originMeters))) {
    const origins = samples.map(sample => sample.originMeters);
    summary.originMeters = { min: Math.min(...origins), max: Math.max(...origins) };
    summary.rebases = origins.filter((origin, i) => i > 0 && origins[i - 1] !== origin).length;
  }
  const fps = steady.map(sample => sample.fps).filter(value => Number.isFinite(value) && value > 0);
  if (fps.length) {
    summary.fps = {
      min: Math.min(...fps),
      median: median(fps),
      avg: fps.reduce((sum, value) => sum + value, 0) / fps.length,
      max: Math.max(...fps),
    };
  } else if (steady.length) failures.push('No valid steady-state FPS telemetry');

  if (steady.length < 6) failures.push('Need at least six post-warm-up samples to compare three windows');
  const split1 = Math.floor(steady.length / 3);
  const split2 = Math.floor(steady.length * 2 / 3);
  const windows = [steady.slice(0, split1), steady.slice(split1, split2), steady.slice(split2)];

  function compare(name, read, { optional = false, detectGrowth = true } = {}) {
    const valid = value => Number.isFinite(value) && value >= 0;
    const values = steady.map(read);
    if (values.some(value => !(valid(value) || (optional && value === null)))) {
      failures.push(`Missing or invalid ${name} telemetry`);
      return;
    }
    const measurements = windows.map(window => window.map(read).filter(valid));
    if (measurements.some(window => window.length < 2)) {
      if (optional) summary.metrics[name] = null;
      return;
    }
    // Window medians reduce the effect of transient chunk swaps and isolated spikes.
    const [early, middle, late] = measurements.map(median);
    const observed = values.filter(valid);
    summary.metrics[name] = { min: Math.min(...observed), max: Math.max(...observed), early, middle, late };
    if (!detectGrowth) return;
    const tolerance = optional ? Math.max(heapGrowthBytes, early * heapGrowthFraction) : 0;
    const [earlyValues, , lateValues] = measurements.map(values => values.sort((a, b) => a - b));
    const earlyUpper = earlyValues[Math.floor(earlyValues.length * 0.75)];
    const lateLower = lateValues[Math.floor(lateValues.length * 0.25)];
    if (middle > early && late > middle && late - early > tolerance && lateLower > earlyUpper) {
      let label = name;
      if (name === 'pool.total') {
        const growing = Object.keys(poolBreakdown).filter(key => {
          const { early, middle, late } = summary.metrics[key] ?? {};
          return early < middle && middle < late;
        });
        if (growing.length === 1) label = growing[0];
      }
      const measured = label === name ? '' : `${name} `;
      failures.push(`${label} grew across steady-state windows: ${measured}${early} -> ${middle} -> ${late} (growth allowance: ${tolerance})`);
    }
  }
  for (const [name, read] of Object.entries(poolBreakdown)) compare(name, read, { detectGrowth: false });
  for (const [name, read] of Object.entries(countMetrics)) compare(name, read);
  compare('jsHeapBytes', sample => sample.jsHeapBytes, { optional: true });
  return { ok: failures.length === 0, failures, summary };
}

async function readPostGcHeap(session) {
  await session.send('HeapProfiler.collectGarbage');
  const { usedSize } = await session.send('Runtime.getHeapUsage');
  return usedSize;
}

async function main() {
  const usage = 'Usage: npm run soak -- [seconds] (default: 60; use 1500 to cross multiple rebases at cruise speed)';
  if (process.argv[2] === '--help') {
    console.log(usage);
    return;
  }
  const seconds = Number(process.argv[2] ?? 60);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(usage);
  const { chromium } = require('playwright');
  const { checkWorld, cross, softwareWebGL } = require('../verify.cjs');
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: process.env.WIRE_SOFTWARE_WEBGL === '0' ? [] : softwareWebGL,
  });
  try {
    const context = await browser.newContext({ offline: true, viewport: { width: 800, height: 450 } });
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    const errors = [];
    const network = [];
    page.on('pageerror', error => errors.push(String(error)));
    context.on('request', request => {
      if (/^https?:/.test(request.url())) network.push(request.url());
    });
    await page.goto(pathToFileURL(resolve(__dirname, '../the-wire.html')).href);
    await page.locator('canvas').waitFor();
    const samples = [];
    async function recordSample(sample) {
      checkWorld(sample);
      samples.push({ ...sample, jsHeapBytes: await readPostGcHeap(session) });
    }
    const interval = Math.min(2, seconds / 12);
    let nextSample = 0;
    const end = await cross(page, seconds, undefined, async ({ sample }) => {
      if (sample.elapsed >= nextSample) {
        await recordSample(sample);
        nextSample = sample.elapsed + interval;
        if (samples.length % 30 === 1) {
          console.log(`Soak progress: ${sample.elapsed.toFixed(1)} s, ${sample.distance.toFixed(1)} m, biome ${sample.biome}`);
        }
      }
    });
    await recordSample(end);
    const analysis = analyzeSoakSamples(samples);
    analysis.summary.heapMeasurement = 'cdp-post-gc';
    analysis.summary.biomeTransitions = end.chunkIndex - samples[0].chunkIndex;
    analysis.summary.biomeCycles = Math.floor(analysis.summary.biomeTransitions / 4);
    analysis.summary.biomes = [...new Set(samples.map(sample => sample.biome))];
    analysis.summary.maxActiveChunks = Math.max(...samples.map(sample => sample.activeChunkCount));
    analysis.summary.maxRopeSeamGap = Math.max(...samples.map(sample => sample.maxRopeSeamGap));
    console.log(JSON.stringify(analysis.summary));
    assert.deepEqual(errors, [], 'Unexpected page errors');
    assert.deepEqual(network, [], 'Unexpected HTTP(S) requests');
    assert.equal(end.state, 'playing', `Run ended at ${end.elapsed.toFixed(2)}s: ${end.cause ?? end.state}`);
    assert.ok(end.elapsed >= seconds && analysis.summary.distance > 0, 'Run did not reach the requested duration and make forward progress');
    if (analysis.summary.distance >= 2048) assert.ok(analysis.summary.rebases > 0, 'Expected the rendered soak to rebase');
    assert.ok(analysis.ok, `Soak analysis failed:\n${analysis.failures.join('\n')}`);
    console.log('PASS: Offline rendered soak completed with no sustained growth detected');
  } finally {
    await browser.close();
  }
}

module.exports = { analyzeSoakSamples, readPostGcHeap };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
