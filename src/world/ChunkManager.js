import { Group, MeshStandardMaterial } from 'three';
import { PERCEIVED_SPEED_CONFIG } from '../config/perceivedSpeed.js';
import { weakSectionsInChunk } from '../gameplay/weakRope.js';
import { blendBiomeFog, populateBiome, registerBiomeProps } from './biomes.js';
import { createRope, ropeHeightAt } from './rope.js';

/** @typedef {'urban'|'forest'|'valley'|'foggy-mountains'} Biome */
/** @typedef {{index: number, startMeters: number, biome: Biome}} ChunkEvent */
export const CHUNK_METERS = 100;
/** @type {readonly Biome[]} */
export const BIOMES = Object.freeze(['urban', 'forest', 'valley', 'foggy-mountains']);

export class ChunkManager {
  #loadListeners = new Set();
  #unloadListeners = new Set();
  #active = new Map();
  #ropeVisible = true;
  #ropeMaterial = new MeshStandardMaterial({ color: 0x8b7356 });

  /**
   * @param {{scene: import('three').Scene, pool: import('../core/Pool.js').Pool,
   *   resources: import('../core/ResourceTracker.js').ResourceTracker,
   *   origin: import('../core/FloatingOrigin.js').FloatingOrigin,
   *   ahead?: number, behind?: number, courseSeed?: number,
   *   perceivedSpeed?: Pick<typeof PERCEIVED_SPEED_CONFIG, 'environmentSpeedScale'>,
   *   weakRopeVisuals?: ReturnType<import('./weakRopeVisuals.js').createWeakRopeVisuals>}} options Chunk counts exclude the current chunk.
   */
  constructor({ scene, pool, resources, origin, ahead = 2, behind = 1, courseSeed = 0, weakRopeVisuals,
    perceivedSpeed = PERCEIVED_SPEED_CONFIG }) {
    if (![ahead, behind].every(count => Number.isSafeInteger(count) && count >= 0)) {
      throw new RangeError('Chunk counts must be non-negative safe integers');
    }
    Object.assign(this, { scene, pool, resources, origin, ahead, behind, courseSeed, weakRopeVisuals, perceivedSpeed });
    registerBiomeProps(pool);
  }

  /** @param {number} playerLocalZ Player Z after the frame's origin update. */
  update(playerLocalZ) {
    const courseMeters = this.origin.originMeters - playerLocalZ;
    const currentIndex = Math.floor(courseMeters / CHUNK_METERS);
    const first = currentIndex - this.behind;
    const last = currentIndex + this.ahead;
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) {
      throw new RangeError('Course position must describe a safe integer chunk window');
    }
    for (const index of this.#active.keys()) {
      if (index < first || index > last) this.#unload(index);
    }
    for (let index = first; index <= last; index++) {
      if (!this.#active.has(index)) this.#load(index);
    }
    const scale = this.perceivedSpeed.environmentSpeedScale;
    const stretch = Number.isFinite(scale) && scale > 0 ? scale - 1 : 0;
    for (const { props, baseZs, startMeters } of this.#active.values()) {
      const playerToChunkZ = courseMeters - startMeters;
      for (let i = 0; i < props.length; i++) {
        props[i].position.z = baseZs[i] + stretch * (playerToChunkZ + baseZs[i]);
      }
    }
    const progress = (courseMeters - currentIndex * CHUNK_METERS) / CHUNK_METERS;
    const mix = progress * progress * (3 - 2 * progress);
    blendBiomeFog(this.scene, this.biomeForIndex(currentIndex), this.biomeForIndex(currentIndex + 1), mix);
  }

  biomeForIndex(index) {
    return BIOMES[((index % BIOMES.length) + BIOMES.length) % BIOMES.length];
  }

  /** @param {number} playerLocalZ Player Z after rebasing. */
  stats(playerLocalZ) {
    const chunkIndex = Math.floor((this.origin.originMeters - playerLocalZ) / CHUNK_METERS);
    let maxRopeSeamGap = 0;
    for (const [index, { root, rope }] of this.#active) {
      const neighbor = this.#active.get(index + 1);
      if (!neighbor) continue;
      const a = rope.geometry.getAttribute('position');
      const b = neighbor.rope.geometry.getAttribute('position');
      const ringSize = rope.geometry.parameters.radialSegments + 1;
      for (let j = 0; j < ringSize; j++) {
        const i = a.count - ringSize + j;
        maxRopeSeamGap = Math.max(maxRopeSeamGap, Math.hypot(
          a.getX(i) - b.getX(j),
          a.getY(i) - b.getY(j),
          (root.position.z - neighbor.root.position.z) + (a.getZ(i) - b.getZ(j)),
        ));
      }
    }
    const weakSections = [...this.#active.values()].flatMap(({ sections }) => sections.map(section => ({ ...section })));
    weakSections.sort((a, b) => a.start - b.start);
    return { chunkIndex, biome: this.biomeForIndex(chunkIndex), activeChunkCount: this.#active.size,
      maxRopeSeamGap, weakSections };
  }

  #load(index) {
    const startMeters = index * CHUNK_METERS;
    const biome = this.biomeForIndex(index);
    const root = new Group();
    root.position.z = this.origin.toLocalZ(startMeters);
    const props = populateBiome(root, this.pool, { index, biome }, CHUNK_METERS);
    const baseZs = props.map(prop => prop.position.z);
    const rope = createRope(startMeters, CHUNK_METERS, this.#ropeMaterial);
    rope.visible = this.#ropeVisible;
    root.add(rope);
    const sections = weakSectionsInChunk(index, this.courseSeed);
    const detachWeakRope = sections.length ? this.weakRopeVisuals?.attach({ root, rope, chunkStartMeters: startMeters, sections }) : undefined;
    this.scene.add(root);
    this.#active.set(index, { root, props, baseZs, rope, startMeters, biome, sections, detachWeakRope });
    for (const listener of this.#loadListeners) listener({ index, startMeters, biome });
  }

  #unload(index) {
    const { root, props, rope, startMeters, biome, detachWeakRope } = this.#active.get(index);
    detachWeakRope?.();
    for (const prop of props) this.pool.release(prop);
    this.resources.disposeGeometry(rope.geometry);
    root.removeFromParent();
    this.#active.delete(index);
    for (const listener of this.#unloadListeners) listener({ index, startMeters, biome });
  }

  /** @param {number} offsetZ Subtract this offset from active chunk root positions. */
  rebase(offsetZ) {
    for (const { root } of this.#active.values()) root.position.z -= offsetZ;
  }

  /** @param {number} courseMeters Absolute position along the continuous rope. */
  ropeHeightAt(courseMeters) { return ropeHeightAt(courseMeters); }

  /** @param {boolean} visible Whether to show rope visuals in active chunks. */
  setRopeVisible(visible) {
    this.#ropeVisible = visible;
    for (const { rope } of this.#active.values()) rope.visible = visible;
  }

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
  reset() {
    for (const index of this.#active.keys()) this.#unload(index);
    this.#ropeVisible = true;
  }
}
