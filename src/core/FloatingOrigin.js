export class FloatingOrigin {
  #originMeters = 0;
  #listeners = new Set();

  /** @param {number} [threshold=2048] Local Z magnitude that triggers a rebase. */
  constructor(threshold = 2048) {
    this.threshold = threshold;
  }

  /** @returns {number} Absolute course meters represented by local Z = 0. */
  get originMeters() { return this.#originMeters; }

  /** @param {number} courseMeters Absolute course position, increasing forward. */
  toLocalZ(courseMeters) {
    return this.originMeters - courseMeters;
  }

  /**
   * @param {number} playerLocalZ Player Z in the current origin.
   * @returns {number} Player Z after any rebase.
   */
  update(playerLocalZ) {
    if (Math.abs(playerLocalZ) >= this.threshold) {
      this.#rebase(playerLocalZ);
      return 0;
    }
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
  reset() {
    if (this.#originMeters !== 0) this.#rebase(this.#originMeters);
  }

  #rebase(offsetZ) {
    this.#originMeters -= offsetZ;
    for (const listener of this.#listeners) listener(offsetZ);
  }
}
