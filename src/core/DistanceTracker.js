export class DistanceTracker {
  #sum = 0;
  #correction = 0;
  #maxDistance = 0;

  /** @returns {number} Signed meters traveled from this run's start. */
  get distance() { return this.#sum + this.#correction; }

  /** @returns {number} Greatest forward distance reached in this run. */
  get maxDistance() { return this.#maxDistance; }

  /** @param {number} meters Signed step in meters; forward is positive. */
  advance(meters) {
    const sum = this.#sum + meters;
    this.#correction += Math.abs(this.#sum) >= Math.abs(meters)
      ? (this.#sum - sum) + meters
      : (meters - sum) + this.#sum;
    this.#sum = sum;
    this.#maxDistance = Math.max(this.#maxDistance, this.distance);
  }

  /** Clear current and maximum distance for a new run. */
  reset() {
    this.#sum = 0;
    this.#correction = 0;
    this.#maxDistance = 0;
  }
}
