/** @typedef {'urban'|'forest'|'valley'|'foggy-mountains'} Biome */
/** @typedef {{index: number, startMeters: number, biome: Biome}} ChunkEvent */
export const CHUNK_METERS = 100;
/** @type {readonly Biome[]} */
export const BIOMES = Object.freeze(['urban', 'forest', 'valley', 'foggy-mountains']);

export class ChunkManager {
  #loadListeners = new Set();
  #unloadListeners = new Set();

  /**
   * @param {{scene: import('three').Scene, pool: import('../core/Pool.js').Pool,
   *   resources: import('../core/ResourceTracker.js').ResourceTracker,
   *   origin: import('../core/FloatingOrigin.js').FloatingOrigin,
   *   ahead?: number, behind?: number}} options Chunk counts exclude the current chunk.
   */
  constructor({ scene, pool, resources, origin, ahead = 2, behind = 1 }) {
    Object.assign(this, { scene, pool, resources, origin, ahead, behind });
  }

  /** @param {number} playerLocalZ Player Z after the frame's origin update. */
  update(playerLocalZ) {}

  /** @param {number} offsetZ Subtract this offset from active chunk root positions. */
  rebase(offsetZ) {}

  /** @param {number} courseMeters Absolute position along the continuous rope. */
  ropeHeightAt(courseMeters) { return 0; }

  /** @param {boolean} visible Whether to show rope visuals in active chunks. */
  setRopeVisible(visible) {}

  /**
   * @param {(chunk: ChunkEvent) => void} listener Called after a chunk is attached.
   * @returns {() => void} Unsubscribe function.
   */
  onChunkLoad(listener) {
    this.#loadListeners.add(listener);
    return () => this.#loadListeners.delete(listener);
  }

  /**
   * @param {(chunk: ChunkEvent) => void} listener Called after a chunk is detached.
   * @returns {() => void} Unsubscribe function.
   */
  onChunkUnload(listener) {
    this.#unloadListeners.add(listener);
    return () => this.#unloadListeners.delete(listener);
  }

  /** Release active chunks and reset per-run state, retaining registered listeners. */
  reset() {}
}
