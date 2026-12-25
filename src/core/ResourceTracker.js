/**
 * @typedef {{fps: number|null, geometries: number, textures: number, programs: number,
 * objectCount: number, jsHeapBytes: number|null}} ResourceStats
 */
const FRAME_WINDOW = 30;

export class ResourceTracker {
  #references = new Map();
  #previousFrame;
  #fps = null;
  #frameDeltas = new Float64Array(FRAME_WINDOW);
  #cursor = 0;
  #frameCount = 0;
  #deltaSum = 0;

  /** @param {number} timestampMs Monotonic requestAnimationFrame timestamp. */
  recordFrame(timestampMs) {
    if (!Number.isFinite(timestampMs)) return this.#fps;
    if (this.#previousFrame !== undefined) {
      const delta = timestampMs - this.#previousFrame;
      if (delta <= 0) return this.#fps;
      this.#deltaSum += delta - this.#frameDeltas[this.#cursor];
      this.#frameDeltas[this.#cursor] = delta;
      this.#cursor = (this.#cursor + 1) % FRAME_WINDOW;
      this.#frameCount = Math.min(this.#frameCount + 1, FRAME_WINDOW);
      this.#fps = 1000 * this.#frameCount / this.#deltaSum;
    }
    this.#previousFrame = timestampMs;
    return this.#fps;
  }

  /** @param {import('three').BufferGeometry} geometry Exclusively owned geometry. */
  disposeGeometry(geometry) { this.#dispose(geometry); }

  /** @param {import('three').Material} material Exclusively owned material; textures are separate. */
  disposeMaterial(material) { this.#dispose(material); }

  /** @param {import('three').Texture} texture Exclusively owned texture. */
  disposeTexture(texture) { this.#dispose(texture); }

  /** @template {{dispose: () => void}} T @param {T} resource @returns {T} */
  retain(resource) {
    if (resource != null) this.#references.set(resource, this.refCount(resource) + 1);
    return resource;
  }

  release(resource) {
    const count = this.refCount(resource);
    if (count > 1) this.#references.set(resource, count - 1);
    else if (count === 1) {
      this.#references.delete(resource);
      resource.dispose();
    }
  }

  refCount(resource) { return this.#references.get(resource) ?? 0; }

  #dispose(resource) {
    if (this.#references.has(resource)) this.release(resource);
    else resource?.dispose();
  }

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
      jsHeapBytes: globalThis.performance?.memory?.usedJSHeapSize ?? null,
    };
  }
}
