export const WEAK_ROPE_CONFIG = Object.freeze({
  sectionLength: 8,
  initialIntegrity: 1,
  deteriorationRate: .75,
  spawnFrequency: .35,
  warningDuration: 1.5,
});

/** @typedef {{start: number, end: number}} WeakRopeSection Half-open range in absolute course meters. */
/** @typedef {{integrity: number|null, warning: boolean, broken: boolean}} WeakRopeStatus */

/**
 * @param {number} chunkIndex Absolute 100 m chunk index; only indices >= 1 are eligible.
 * @param {number} [seed=0] Fixed integer course seed, shared by gameplay and visuals.
 * @returns {WeakRopeSection[]} Weak sections wholly inside the chunk.
 */
export function weakSectionsInChunk(chunkIndex, seed = 0) {
  return [];
}

/**
 * @param {number} courseDistance Absolute course meters, before converting to local Z.
 * @param {number} [seed=0] Same seed as weakSectionsInChunk.
 * @returns {WeakRopeSection|null} The section containing the position, if any.
 */
export function weakSectionAt(courseDistance, seed = 0) {
  return null;
}

export class WeakRopeState {
  /** @param {number} [seed=0] Same seed as the section queries. */
  constructor(seed = 0) {
    this.seed = seed;
  }

  /**
   * @param {number} dt Fixed simulation step in seconds.
   * @param {number} courseDistance Absolute course meters.
   * @param {number} speed Signed meters per second (forward is positive).
   * @returns {WeakRopeStatus} Integrity is null outside a section; broken remains true until reset.
   */
  update(dt, courseDistance, speed) {
    return { integrity: null, warning: false, broken: false };
  }

  /** Clear per-run state without changing the course seed. */
  reset() {}
}
