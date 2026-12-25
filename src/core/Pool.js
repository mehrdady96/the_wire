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
    if (typeof definition?.create !== 'function') throw new TypeError('Pool kind requires create(): ' + kind);
    const { create, reset, dispose, maxFree = 64 } = definition;
    if (!Number.isInteger(maxFree) || maxFree < 0) throw new RangeError('Invalid maxFree for pool kind: ' + kind);
    this.#kinds.set(kind, { create, reset, dispose, maxFree, free: [] });
  }

  /** @param {string} kind @returns {import('three').Object3D} */
  acquire(kind) {
    const definition = this.#kinds.get(kind);
    if (!definition) throw new Error('Unknown pool kind: ' + kind);
    const object = definition.free.length ? definition.free.pop() : definition.create();
    definition.reset?.(object);
    this.#active.set(object, definition);
    return object;
  }

  /** @param {import('three').Object3D} object Detach and release an acquired object once. */
  release(object) {
    const definition = this.#active.get(object);
    if (!definition) return;
    this.#active.delete(object);
    object.removeFromParent?.();
    if (definition.free.length < definition.maxFree) definition.free.push(object);
    else definition.dispose?.(object);
  }

  /** @returns {{active: number, free: number}} Counts of checked-out and retained objects. */
  stats() {
    let free = 0;
    for (const definition of this.#kinds.values()) free += definition.free.length;
    return { active: this.#active.size, free };
  }

  dispose() {
    for (const definition of this.#kinds.values()) {
      while (definition.free.length) {
        const object = definition.free.pop();
        definition.dispose?.(object);
      }
    }
  }
}
