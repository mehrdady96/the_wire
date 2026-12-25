/**
 * @typedef {{fps: number|null, geometries: number, textures: number, programs: number,
 * objectCount: number, jsHeapBytes: number|null}} ResourceStats
 */
export class ResourceTracker {
  #previousFrame;
  #fps = null;

  /** @param {number} timestampMs Monotonic requestAnimationFrame timestamp. */
  recordFrame(timestampMs) {
    if (timestampMs > this.#previousFrame) this.#fps = 1000 / (timestampMs - this.#previousFrame);
    this.#previousFrame = timestampMs;
  }

  /** @param {import('three').BufferGeometry} geometry Exclusively owned geometry. */
  disposeGeometry(geometry) { geometry.dispose(); }

  /** @param {import('three').Material} material Exclusively owned material; textures are separate. */
  disposeMaterial(material) { material.dispose(); }

  /** @param {import('three').Texture} texture Exclusively owned texture. */
  disposeTexture(texture) { texture.dispose(); }

  /**
   * @param {import('three').WebGLRenderer} renderer
   * @param {import('three').Scene} scene
   * @returns {ResourceStats}
   */
  stats(renderer, scene) {
    let objectCount = 0;
    scene.traverse(() => { objectCount++; });
    return {
      fps: this.#fps,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      programs: renderer.info.programs?.length ?? 0,
      objectCount,
      jsHeapBytes: performance.memory?.usedJSHeapSize ?? null,
    };
  }
}
