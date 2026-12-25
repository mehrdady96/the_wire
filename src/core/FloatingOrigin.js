export class FloatingOrigin {
  #listeners = new Set();

  /** @param {number} [threshold=2048] Local Z magnitude that triggers a rebase. */
  constructor(threshold = 2048) {
    this.threshold = threshold;
  }

  /** @returns {number} Absolute course meters represented by local Z = 0. */
  get originMeters() { return 0; }

  /** @param {number} courseMeters Absolute course position, increasing forward. */
  toLocalZ(courseMeters) {
    return this.originMeters - courseMeters;
  }

  /**
   * @param {number} playerLocalZ Player Z in the current origin.
   * @returns {number} Player Z after any rebase.
   */
  update(playerLocalZ) {
    return playerLocalZ;
  }

  /**
   * @param {(offsetZ: number) => void} listener Subtract this offset from retained local Z.
   * @returns {() => void} Unsubscribe function.
   */
  onRebase(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Restore originMeters to zero, notifying listeners if the origin changed. */
  reset() {}
}
