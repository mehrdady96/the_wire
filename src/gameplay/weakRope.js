import { PLAYER_SPEED_CONFIG } from '../config/playerSpeed.js';

export const WEAK_ROPE_CONFIG = Object.freeze({
  sectionLength: 8,
  initialIntegrity: 1,
  deteriorationRate: 1 / 5,
  spawnFrequency: .35,
  warningDuration: 1.5,
  reverseDrainMultiplier: .55,
});

const chunkMeters = 100;
const lastChunkIndex = Math.floor(Number.MAX_SAFE_INTEGER / chunkMeters) - 1;
const uint32Range = 0x100000000;
const { cruiseSpeed } = PLAYER_SPEED_CONFIG;
const fastDeteriorationRelief = .02;
const { sectionLength, initialIntegrity, deteriorationRate, spawnFrequency, warningDuration,
  reverseDrainMultiplier } = WEAK_ROPE_CONFIG;

function mix32(value) {
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

function sectionStart(chunkIndex, seed) {
  if (!Number.isInteger(chunkIndex) || chunkIndex < 1 || chunkIndex > lastChunkIndex) return -1;
  const key = mix32(chunkIndex ^ mix32(Math.floor(chunkIndex / uint32Range)) ^
    mix32(seed ^ mix32(Math.floor(seed / uint32Range))));
  if (key / uint32Range >= spawnFrequency) return -1;
  const offsetCount = Math.floor(chunkMeters - sectionLength) + 1;
  const offset = Math.floor(mix32(key ^ 0x9e3779b9) / uint32Range * offsetCount);
  return chunkIndex * chunkMeters + offset;
}

function sectionContains(start, distance) {
  return start >= 0 && distance >= start && distance < start + sectionLength;
}

function approachingSection(distance, speed, chunkIndex, start, seed) {
  if (!Number.isSafeInteger(chunkIndex) || !Number.isFinite(speed) || speed === 0) return false;
  const direction = Math.sign(speed);
  const reach = Math.abs(speed) * warningDuration;
  const first = direction > 0 ? Math.max(chunkIndex, 1) : Math.min(chunkIndex, lastChunkIndex);
  for (let index = first; index >= 1 && index <= lastChunkIndex; index += direction) {
    const boundary = (direction > 0 ? index : index + 1) * chunkMeters;
    if (direction * distance < direction * boundary - reach) break;
    const candidate = index === chunkIndex ? start : sectionStart(index, seed);
    if (candidate < 0) continue;
    const entry = direction > 0 ? candidate : candidate + sectionLength;
    if (direction * entry >= direction * distance) {
      return direction * distance >= direction * entry - reach;
    }
  }
  return false;
}

/** @typedef {{start: number, end: number}} WeakRopeSection Half-open range in absolute course meters. */
/** @typedef {{integrity: number|null, warning: boolean, broken: boolean}} WeakRopeStatus */

/**
 * @param {number} chunkIndex Absolute 100 m chunk index; only indices >= 1 are eligible.
 * @param {number} [seed=0] Fixed integer course seed, shared by gameplay and visuals.
 * @returns {WeakRopeSection[]} Weak sections wholly inside the chunk.
 */
export function weakSectionsInChunk(chunkIndex, seed = 0) {
  const start = sectionStart(chunkIndex, seed);
  return start < 0 ? [] : [{ start, end: start + sectionLength }];
}

/**
 * @param {number} courseDistance Absolute course meters, before converting to local Z.
 * @param {number} [seed=0] Same seed as weakSectionsInChunk.
 * @returns {WeakRopeSection|null} The section containing the position, if any.
 */
export function weakSectionAt(courseDistance, seed = 0) {
  const start = sectionStart(Math.floor(courseDistance / chunkMeters), seed);
  return sectionContains(start, courseDistance)
    ? { start, end: start + sectionLength }
    : null;
}

export class WeakRopeState {
  #activeStart = -1;
  #status = { integrity: null, warning: false, broken: false };

  /** @param {number} [seed=0] Same seed as the section queries. */
  constructor(seed = 0) {
    this.seed = seed;
  }

  /**
   * @param {number} dt Fixed simulation step in seconds.
   * @param {number} courseDistance Absolute course meters.
   * @param {number} speed Signed meters per second (forward is positive).
   * @returns {WeakRopeStatus} Reused status; read it before the next update or reset.
   */
  update(dt, courseDistance, speed) {
    const status = this.#status;
    const chunkIndex = Math.floor(courseDistance / chunkMeters);
    const start = sectionStart(chunkIndex, this.seed);
    if (!sectionContains(start, courseDistance)) {
      this.#activeStart = -1;
      status.integrity = null;
      status.warning = approachingSection(courseDistance, speed, chunkIndex, start, this.seed);
      return status;
    }

    status.warning = false;
    if (this.#activeStart !== start) {
      this.#activeStart = start;
      status.integrity = status.broken ? 0 : initialIntegrity;
    }
    if (!status.broken && Number.isFinite(dt) && dt > 0 && Number.isFinite(speed)) {
      const pace = Math.abs(speed) / cruiseSpeed;
      const multiplier = pace < 1 ? 2 - pace : 1 - fastDeteriorationRelief * (1 - 1 / pace);
      const directionMultiplier = speed < 0 ? reverseDrainMultiplier : 1;
      status.integrity = Math.max(0, status.integrity - deteriorationRate * multiplier * directionMultiplier * dt);
      status.broken = status.integrity === 0;
    }
    return status;
  }

  /** Clear per-run state without changing the course seed. */
  reset() {
    this.#activeStart = -1;
    this.#status.integrity = null;
    this.#status.warning = false;
    this.#status.broken = false;
  }
}
