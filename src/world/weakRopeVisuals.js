import {
  CatmullRomCurve3,
  DataTexture,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  TubeGeometry,
  UnsignedByteType,
  Vector3,
} from 'three';
import { ropeHeightAt } from './rope.js';

const KIND_FRAY = 'weakRope:fray';
const KIND_WISP = 'weakRope:wisp';
const KIND_STRAND = 'weakRope:strand';

const DEFAULT_CHUNK_LENGTH = 100;
const DEFAULT_ROPE_RADIUS = 0.113;
const MIN_RADIUS_SCALE = 0.46;
const PINCH_VARIATION = 0.08;
const MAX_TAPER_METERS = 1.0;
const FRAY_SPACING_METERS = 0.42;
const STRAND_SPACING_METERS = 1.25;

const UP = new Vector3(0, 1, 0);
const scratchCenter = new Vector3();
const scratchDir = new Vector3();
const scratchQuat = new Quaternion();

function seededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hashSection(start, end) {
  const a = Math.round(start * 100) | 0;
  const b = Math.round(end * 100) | 0;
  return (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ 0x5bd1e995) >>> 0;
}

function smoothstep(edge0, edge1, x) {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function createWornRopeTextures() {
  const size = 64;
  const colorData = new Uint8Array(size * size * 4);
  const bumpData = new Uint8Array(size * size * 4);
  const rand = seededRandom(0x7e4a91c3);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const u = x / size;
      const v = y / size;
      const twist = Math.sin((u * 3 + v * 6) * Math.PI * 2);
      const fiber = Math.sin((u * 11 - v * 2) * Math.PI * 2) * 0.5 + 0.5;
      const grain = rand();
      const rotPatch = Math.sin(u * Math.PI * 4 + 0.7) * Math.cos(v * Math.PI * 4 - 0.4);
      const splinter = grain > 0.88 ? 1 : 0;

      // Dark weathered umber/charcoal core with pale dry splinter streaks
      let shade = 0.42 + 0.16 * twist + 0.14 * fiber + (grain - 0.5) * 0.16 - Math.max(0, rotPatch) * 0.18;
      if (splinter) shade = Math.min(1, shade + 0.34);
      shade = Math.max(0.14, Math.min(0.95, shade));

      colorData[idx] = Math.round(132 * shade + (splinter ? 38 : 0));
      colorData[idx + 1] = Math.round(104 * shade + (splinter ? 28 : 0));
      colorData[idx + 2] = Math.round(76 * shade + (splinter ? 14 : 0));
      colorData[idx + 3] = 255;

      const bump = Math.max(0, Math.min(255, Math.round((0.5 + 0.32 * twist + (grain - 0.5) * 0.35 + (splinter ? 0.25 : 0)) * 255)));
      bumpData[idx] = bump;
      bumpData[idx + 1] = bump;
      bumpData[idx + 2] = bump;
      bumpData[idx + 3] = 255;
    }
  }

  const colorMap = new DataTexture(colorData, size, size, RGBAFormat, UnsignedByteType);
  colorMap.colorSpace = SRGBColorSpace;
  colorMap.wrapS = RepeatWrapping;
  colorMap.wrapT = RepeatWrapping;
  colorMap.repeat.set(6, 1);
  colorMap.anisotropy = 4;
  colorMap.needsUpdate = true;

  const bumpMap = new DataTexture(bumpData, size, size, RGBAFormat, UnsignedByteType);
  bumpMap.wrapS = RepeatWrapping;
  bumpMap.wrapT = RepeatWrapping;
  bumpMap.repeat.set(6, 1);
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  return { colorMap, bumpMap };
}

function createTaperedFiberGeometry(baseRadius, curveOut, radialSegments) {
  const curve = new CatmullRomCurve3([
    new Vector3(0, 0, 0),
    new Vector3(curveOut * 0.25, 0.35, 0),
    new Vector3(curveOut * 0.7, 0.72, 0),
    new Vector3(curveOut, 1.0, 0),
  ]);
  const geo = new TubeGeometry(curve, 4, baseRadius, radialSegments, false);
  const pos = geo.getAttribute('position');
  const ringSize = radialSegments + 1;
  const center = new Vector3();
  for (let s = 0; s <= 4; s++) {
    const t = s / 4;
    const taper = 1 - t * 0.85;
    curve.getPoint(t, center);
    const base = s * ringSize;
    for (let j = 0; j < ringSize; j++) {
      const i = base + j;
      pos.setXYZ(
        i,
        center.x + (pos.getX(i) - center.x) * taper,
        center.y + (pos.getY(i) - center.y) * taper,
        center.z + (pos.getZ(i) - center.z) * taper,
      );
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createSharedAssets() {
  const { colorMap, bumpMap } = createWornRopeTextures();

  const wornMaterial = new MeshStandardMaterial({
    color: 0xffffff,
    map: colorMap,
    bumpMap,
    bumpScale: 0.03,
    roughness: 0.96,
    metalness: 0.0,
  });

  const frayGeometry = createTaperedFiberGeometry(0.015, 0.14, 5);
  const wispGeometry = createTaperedFiberGeometry(0.01, 0.18, 4);

  const strandCurve = new CatmullRomCurve3([
    new Vector3(0, 0, 0),
    new Vector3(0.065, -0.11, 0.05),
    new Vector3(0.105, -0.27, 0.02),
    new Vector3(0.075, -0.43, -0.03),
  ]);
  const strandGeometry = new TubeGeometry(strandCurve, 6, 0.014, 5, false);

  const frayMaterial = new MeshStandardMaterial({
    color: 0x523e2e,
    roughness: 0.97,
    metalness: 0.0,
  });

  const wispMaterial = new MeshStandardMaterial({
    color: 0xc2a57a,
    roughness: 0.94,
    metalness: 0.0,
  });

  const strandMaterial = new MeshStandardMaterial({
    color: 0x433325,
    roughness: 0.98,
    metalness: 0.0,
  });

  return {
    textures: [colorMap, bumpMap],
    geometries: [frayGeometry, wispGeometry, strandGeometry],
    materials: [wornMaterial, frayMaterial, wispMaterial, strandMaterial],
    wornMaterial,
    frayGeometry,
    wispGeometry,
    strandGeometry,
    frayMaterial,
    wispMaterial,
    strandMaterial,
  };
}

function resetPooledMesh(mesh) {
  mesh.position.set(0, 0, 0);
  mesh.rotation.set(0, 0, 0);
  mesh.quaternion.identity();
  mesh.scale.set(1, 1, 1);
  mesh.visible = true;
}

function normalizeSections(sections, chunkStartMeters, chunkLength) {
  if (!Array.isArray(sections) || sections.length === 0) return [];
  const valid = [];
  for (const section of sections) {
    if (!section || !Number.isFinite(section.start) || !Number.isFinite(section.end)) continue;
    const localStart = Math.max(0, Math.min(chunkLength, section.start - chunkStartMeters));
    const localEnd = Math.max(0, Math.min(chunkLength, section.end - chunkStartMeters));
    if (localEnd > localStart) {
      valid.push({
        start: section.start,
        end: section.end,
        localStart,
        localEnd,
      });
    }
  }
  valid.sort((a, b) => a.localStart - b.localStart);
  return valid;
}

function weaknessAtOffset(offset, normalizedSections) {
  let maxWeakness = 0;
  for (const s of normalizedSections) {
    if (offset < s.localStart || offset > s.localEnd) continue;
    const span = s.localEnd - s.localStart;
    const taper = Math.min(MAX_TAPER_METERS, span * 0.25);
    const enter = smoothstep(s.localStart, s.localStart + taper, offset);
    const exit = 1 - smoothstep(s.localEnd - taper, s.localEnd, offset);
    const w = enter * exit;
    if (w > maxWeakness) maxWeakness = w;
  }
  return maxWeakness;
}

function isInsideWeakSection(offset, normalizedSections) {
  for (const s of normalizedSections) {
    if (offset >= s.localStart && offset <= s.localEnd) return true;
  }
  return false;
}

function radiusScaleAt(offset, courseMeters, normalizedSections) {
  const weakness = weaknessAtOffset(offset, normalizedSections);
  if (weakness <= 0) return 1;
  const pinch = 0.5 + 0.5 * Math.sin(courseMeters * 2.7 + Math.cos(courseMeters * 1.3));
  const targetScale = MIN_RADIUS_SCALE + PINCH_VARIATION * pinch;
  return 1 - weakness * (1 - targetScale);
}

function applyThinningAndMaterialGroups(rope, chunkStartMeters, chunkLength, normalizedSections, wornMaterial) {
  const geometry = rope.geometry;
  const position = geometry?.getAttribute?.('position');
  if (!geometry || !position) return null;

  const params = geometry.parameters ?? {};
  const tubularSegments = params.tubularSegments ?? 100;
  const radialSegments = params.radialSegments ?? 10;
  const ringSize = radialSegments + 1;
  const path = params.path;

  // Never touch ring 0 or ring tubularSegments so chunk seam endpoints stay bit-exact.
  for (let s = 1; s < tubularSegments; s++) {
    const t = s / tubularSegments;
    const offset = t * chunkLength;
    const courseMeters = chunkStartMeters + offset;
    const scale = radiusScaleAt(offset, courseMeters, normalizedSections);
    if (scale === 1) continue;

    if (path?.getPoint) {
      path.getPoint(t, scratchCenter);
    } else {
      scratchCenter.set(0, ropeHeightAt(courseMeters), -offset);
    }

    const base = s * ringSize;
    for (let j = 0; j < ringSize; j++) {
      const i = base + j;
      const vx = position.getX(i);
      const vy = position.getY(i);
      const vz = position.getZ(i);
      position.setXYZ(
        i,
        scratchCenter.x + (vx - scratchCenter.x) * scale,
        scratchCenter.y + (vy - scratchCenter.y) * scale,
        scratchCenter.z + (vz - scratchCenter.z) * scale,
      );
    }
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();

  // Assign contiguous material groups: 0 = original normal rope, 1 = worn deteriorated material.
  const index = geometry.getIndex?.();
  if (index) {
    const indicesPerSegment = radialSegments * 6;
    geometry.clearGroups();
    let runMat = -1;
    let runStart = 0;
    for (let k = 0; k < tubularSegments; k++) {
      const midOffset = ((k + 0.5) / tubularSegments) * chunkLength;
      const matIndex = isInsideWeakSection(midOffset, normalizedSections) ? 1 : 0;
      if (matIndex !== runMat) {
        if (runMat !== -1) {
          geometry.addGroup(runStart * indicesPerSegment, (k - runStart) * indicesPerSegment, runMat);
        }
        runMat = matIndex;
        runStart = k;
      }
    }
    if (runMat !== -1) {
      geometry.addGroup(runStart * indicesPerSegment, (tubularSegments - runStart) * indicesPerSegment, runMat);
    }
  }

  const originalMaterial = rope.material;
  const baseMat = Array.isArray(originalMaterial) ? originalMaterial[0] : originalMaterial;
  rope.material = [baseMat, wornMaterial];
  return originalMaterial;
}

function orientFiber(mesh, angle, tiltZ) {
  scratchDir.set(Math.cos(angle), Math.sin(angle), tiltZ).normalize();
  scratchQuat.setFromUnitVectors(UP, scratchDir);
  mesh.quaternion.copy(scratchQuat);
}

/**
 * Create a pooled weak-rope visuals controller per docs/ENDLESS_INTERFACES.md.
 * @param {{
 *   pool: import('../core/Pool.js').Pool,
 *   resources?: import('../core/ResourceTracker.js').ResourceTracker,
 * }} options
 */
export function createWeakRopeVisuals({ pool, resources } = {}) {
  if (!pool) throw new TypeError('createWeakRopeVisuals requires a pool');

  const assets = createSharedAssets();
  if (resources?.retain) {
    for (const tex of assets.textures) resources.retain(tex);
    for (const geo of assets.geometries) resources.retain(geo);
    for (const mat of assets.materials) resources.retain(mat);
  }

  pool.register(KIND_FRAY, {
    create: () => new Mesh(assets.frayGeometry, assets.frayMaterial),
    reset: resetPooledMesh,
    maxFree: 256,
  });

  pool.register(KIND_WISP, {
    create: () => new Mesh(assets.wispGeometry, assets.wispMaterial),
    reset: resetPooledMesh,
    maxFree: 192,
  });

  pool.register(KIND_STRAND, {
    create: () => new Mesh(assets.strandGeometry, assets.strandMaterial),
    reset: resetPooledMesh,
    maxFree: 64,
  });

  /** @type {Set<{sections: Array<{start: number, end: number}>, entries: Array<{mesh: Mesh, sx: number, sy: number, sz: number, isStrand: boolean}>, stress: number}>} */
  const activeAttachments = new Set();
  let disposed = false;

  function applyStress(attachment, stress) {
    if (attachment.stress === stress) return;
    attachment.stress = stress;
    const fiberLenBoost = 1 + stress * 0.55;
    const fiberWidthBoost = 1 + stress * 0.22;
    const strandBoost = 1 + stress * 0.4;
    for (const entry of attachment.entries) {
      if (entry.isStrand) {
        entry.mesh.scale.set(
          entry.sx * (1 + stress * 0.15),
          entry.sy * strandBoost,
          entry.sz * (1 + stress * 0.15),
        );
      } else {
        entry.mesh.scale.set(
          entry.sx * fiberWidthBoost,
          entry.sy * fiberLenBoost,
          entry.sz * fiberWidthBoost,
        );
      }
    }
  }

  function spawnSectionFrays(rope, chunkStartMeters, baseRadius, section, normalizedSections, acquired, entries) {
    const rand = seededRandom(hashSection(section.start, section.end));
    const span = section.localEnd - section.localStart;

    const addFiber = (offset, angle, tiltZ, length, thickness, useWisp) => {
      const courseMeters = chunkStartMeters + offset;
      const y = ropeHeightAt(courseMeters);
      const r = baseRadius * radiusScaleAt(offset, courseMeters, normalizedSections) * 0.85;
      const mesh = pool.acquire(useWisp ? KIND_WISP : KIND_FRAY);
      mesh.position.set(Math.cos(angle) * r, y + Math.sin(angle) * r, -offset);
      orientFiber(mesh, angle, tiltZ);
      mesh.scale.set(thickness, length, thickness);
      rope.add(mesh);
      acquired.push(mesh);
      entries.push({ mesh, sx: thickness, sy: length, sz: thickness, isStrand: false });
    };

    // Unraveled transition cuffs at start and end boundaries of the weak section
    if (span >= 1.0) {
      for (const [edgeOffset, dirZ] of [[section.localStart + 0.18, -1.65], [section.localEnd - 0.18, 1.65]]) {
        for (let c = 0; c < 4; c++) {
          const angle = (c / 4) * Math.PI * 2 + (rand() - 0.5) * 0.45;
          const length = 0.28 + rand() * 0.2;
          const thickness = 0.9 + rand() * 0.4;
          addFiber(edgeOffset + (rand() - 0.5) * 0.12, angle, dirZ + (rand() - 0.5) * 0.4, length, thickness, c % 2 === 1);
        }
      }
    }

    // Splayed frayed fibers distributed along the weakened span, peeling along the rope axis
    const stationCount = Math.max(2, Math.floor(span / FRAY_SPACING_METERS));
    for (let i = 0; i < stationCount; i++) {
      const t = (i + 0.2 + rand() * 0.6) / stationCount;
      const offset = section.localStart + t * span;
      const fibersHere = rand() > 0.45 ? 3 : 2;
      for (let f = 0; f < fibersHere; f++) {
        const angle = (f / fibersHere) * Math.PI * 2 + rand() * 1.4;
        const sign = rand() > 0.5 ? 1 : -1;
        const tiltZ = sign * (1.15 + rand() * 1.15);
        const length = 0.22 + rand() * 0.24;
        const thickness = 0.8 + rand() * 0.45;
        const useWisp = (i + f) % 2 === 1;
        addFiber(offset, angle, tiltZ, length, thickness, useWisp);
      }
    }

    // Drooping broken strands hanging beneath the weak section
    const strandCount = Math.max(1, Math.floor(span / STRAND_SPACING_METERS));
    for (let i = 0; i < strandCount; i++) {
      const t = (i + 0.25 + rand() * 0.5) / strandCount;
      const offset = section.localStart + t * span;
      const courseMeters = chunkStartMeters + offset;
      const y = ropeHeightAt(courseMeters);
      const r = baseRadius * radiusScaleAt(offset, courseMeters, normalizedSections) * 0.75;
      const sideAngle = -Math.PI * 0.5 + (rand() - 0.5) * 0.9;
      const mesh = pool.acquire(KIND_STRAND);
      mesh.position.set(Math.cos(sideAngle) * r, y + Math.sin(sideAngle) * r, -offset);
      mesh.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.2);
      const sx = 0.85 + rand() * 0.35;
      const sy = 0.8 + rand() * 0.55;
      const sz = sx;
      mesh.scale.set(sx, sy, sz);
      rope.add(mesh);
      acquired.push(mesh);
      entries.push({ mesh, sx, sy, sz, isStrand: true });
    }
  }

  /**
   * Attach weak-rope visuals to a loaded chunk's rope mesh.
   * @param {{
   *   root: import('three').Group,
   *   rope: import('three').Mesh,
   *   chunkStartMeters: number,
   *   sections: Array<{start: number, end: number}>,
   * }} params
   * @returns {() => void} Cleanup callback to invoke before disposing rope geometry.
   */
  function attach({ rope, chunkStartMeters, sections }) {
    if (disposed || !rope) return () => {};
    const chunkLength = rope.geometry?.parameters?.path?.length ?? DEFAULT_CHUNK_LENGTH;
    const baseRadius = rope.geometry?.parameters?.radius ?? DEFAULT_ROPE_RADIUS;
    const normalized = normalizeSections(sections, chunkStartMeters, chunkLength);
    if (normalized.length === 0) return () => {};

    const originalMaterial = applyThinningAndMaterialGroups(
      rope,
      chunkStartMeters,
      chunkLength,
      normalized,
      assets.wornMaterial,
    );

    const acquired = [];
    const entries = [];
    for (const section of normalized) {
      spawnSectionFrays(rope, chunkStartMeters, baseRadius, section, normalized, acquired, entries);
    }

    const attachment = { sections: normalized, entries, stress: 0 };
    activeAttachments.add(attachment);

    let detached = false;
    return function detach() {
      if (detached) return;
      detached = true;
      activeAttachments.delete(attachment);
      for (let i = 0; i < acquired.length; i++) {
        pool.release(acquired[i]);
      }
      acquired.length = 0;
      entries.length = 0;
      if (originalMaterial !== null) {
        rope.material = originalMaterial;
      }
      rope.geometry?.clearGroups?.();
    };
  }

  /**
   * Optionally reflect current weak-section integrity (0–1, or null outside a section)
   * with zero per-frame allocations.
   * @param {number} courseMeters
   * @param {number|null} integrity
   */
  function setIntegrity(courseMeters, integrity) {
    const stress = integrity == null || !Number.isFinite(integrity)
      ? 0
      : Math.max(0, Math.min(1, 1 - integrity));
    for (const attachment of activeAttachments) {
      let contains = false;
      if (stress > 0 && Number.isFinite(courseMeters)) {
        for (const s of attachment.sections) {
          if (courseMeters >= s.start && courseMeters < s.end) {
            contains = true;
            break;
          }
        }
      }
      applyStress(attachment, contains ? stress : 0);
    }
  }

  /** Dispose shared geometries, materials, and textures owned by this controller. */
  function dispose() {
    if (disposed) return;
    disposed = true;
    activeAttachments.clear();
    if (resources) {
      for (const geo of assets.geometries) resources.disposeGeometry(geo);
      for (const mat of assets.materials) resources.disposeMaterial(mat);
      for (const tex of assets.textures) resources.disposeTexture(tex);
    } else {
      for (const geo of assets.geometries) geo.dispose();
      for (const mat of assets.materials) mat.dispose();
      for (const tex of assets.textures) tex.dispose();
    }
  }

  return { attach, setIntegrity, dispose };
}
