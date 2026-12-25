/**
 * @typedef {{create: () => import('three').Object3D,
 * reset?: (object: import('three').Object3D) => void,
 * dispose?: (object: import('three').Object3D) => void, maxFree?: number}} PoolKind
 */
export class Pool {
  #kinds = new Map();
  #active = new Map();

  /** @param {string} kind @param {PoolKind} definition */
  register(kind, definition) {
    if (this.#kinds.has(kind)) throw new Error('Pool kind already registered: ' + kind);
    this.#kinds.set(kind, definition);
  }

  /** @param {string} kind @returns {import('three').Object3D} */
  acquire(kind) {
    const definition = this.#kinds.get(kind);
    if (!definition) throw new Error('Unknown pool kind: ' + kind);
    const object = definition.create();
    definition.reset?.(object);
    this.#active.set(object, definition);
    return object;
  }

  /** @param {import('three').Object3D} object Detach and release an acquired object once. */
  release(object) {
    const definition = this.#active.get(object);
    if (!definition) return;
    this.#active.delete(object);
    object.removeFromParent();
    definition.dispose?.(object);
  }

  /** @returns {{active: number, free: number}} Counts of checked-out and retained objects. */
  stats() {
    return { active: this.#active.size, free: 0 };
  }
}
