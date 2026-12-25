export class DistanceTracker {
  #distance = 0;
  #maxDistance = 0;

  /** @returns {number} Signed meters traveled from this run's start. */
  get distance() { return this.#distance; }

  /** @returns {number} Greatest forward distance reached in this run. */
  get maxDistance() { return this.#maxDistance; }

  /** @param {number} meters Signed step in meters; forward is positive. */
  advance(meters) {
    this.#distance += meters;
    this.#maxDistance = Math.max(this.#maxDistance, this.#distance);
  }

  /** Clear current and maximum distance for a new run. */
  reset() {
    this.#distance = 0;
    this.#maxDistance = 0;
  }
}
