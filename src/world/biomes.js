import { BoxGeometry, Color, ConeGeometry, CylinderGeometry, FogExp2, Group, InstancedMesh,
  Matrix4, MeshStandardMaterial, Object3D, SphereGeometry } from 'three';
import { SCENERY_CONFIG, sceneryPerSide } from '../config/scenery.js';

const biomeStyles = {
  urban: { color: new Color(0x98a3b4), density: .019, perSide: 5 },
  forest: { color: new Color(0x8faaa0), density: .023, perSide: 12 },
  valley: { color: new Color(0xb1b59c), density: .019, perSide: 4 },
  'foggy-mountains': { color: new Color(0xb2bec8), density: .032, perSide: 5 },
};

const material = color => new MeshStandardMaterial({ color });
const propKind = biome => `chunk:${biome}`;

export function registerBiomeProps(pool) {
  const box = new BoxGeometry(1, 1, 1);
  const round = new SphereGeometry(1, 12, 8);
  const cone = new ConeGeometry(1, 1, 7);
  const cylinder = new CylinderGeometry(1, 1, 1, 7);
  const building = material(0x434b58);
  const hill = material(0x64734f);
  const mountain = material(0x59616c);
  const bark = material(0x594435);
  const needles = material(0x2d5541);
  const partsByBiome = {
    urban: [[box, building]],
    forest: [
      [cylinder, bark, new Matrix4().makeScale(.12, .5, .12).setPosition(0, .25, 0)],
      [cone, needles, new Matrix4().makeScale(1, .76, 1).setPosition(0, .62, 0)],
    ],
    valley: [[round, hill]],
    'foggy-mountains': [[cone, mountain]],
  };

  for (const [biome, parts] of Object.entries(partsByBiome)) {
    pool.register(propKind(biome), {
      create: () => new SceneryBatch(parts),
      maxFree: 1,
      dispose(batch) {
        for (const mesh of batch.children) mesh.dispose();
      },
    });
  }
}

class SceneryBatch extends Group {
  constructor(parts) {
    super();
    this.parts = parts;
  }

  setCount(count) {
    if (!this.children.length || this.children[0].instanceMatrix.count < count) {
      for (const mesh of this.children) mesh.dispose();
      this.clear();
      for (const [geometry, material] of this.parts) {
        this.add(new InstancedMesh(geometry, material, count));
      }
    }
    for (const mesh of this.children) mesh.count = count;
  }
}

function randomFor(index) {
  let seed = index >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function populateBiome(root, pool, { index, biome }, length,
  sceneryDensity = SCENERY_CONFIG.sceneryDensity, scale = 1) {
  const perSide = sceneryPerSide(biomeStyles[biome].perSide, sceneryDensity);
  if (!perSide) return;
  const batch = pool.acquire(propKind(biome));
  const count = perSide * 2;
  batch.setCount(count);
  batch.position.z = 0;
  const baseZs = new Float64Array(count);
  const prop = new Object3D();
  const instance = new Matrix4();
  const random = randomFor(index);
  const between = (min, max) => min + random() * (max - min);
  let slot = 0;
  for (const side of [-1, 1]) {
    for (let i = 0; i < perSide; i++) {
      const depth = length * (i + between(.25, .75)) / perSide;
      switch (biome) {
        case 'urban': {
          const height = between(50, 120);
          prop.position.set(side * between(18, 43), -80 + height / 2, -depth);
          prop.scale.set(between(10, 19), height, between(10, 17));
          break;
        }
        case 'forest':
          prop.position.set(side * between(7, 32), -18, -depth);
          prop.scale.set(between(1.6, 3.5), between(12, 29), between(1.6, 3.5));
          break;
        case 'valley':
          prop.position.set(side * between(20, 38), -25, -depth);
          prop.scale.set(between(14, 20), between(8, 23), between(12, 18));
          break;
        case 'foggy-mountains': {
          const height = between(45, 110);
          prop.position.set(side * between(30, 48), -43 + height / 2, -depth);
          prop.scale.set(between(18, 28), height, between(17, 25));
          break;
        }
      }
      prop.updateMatrix();
      for (let part = 0; part < batch.children.length; part++) {
        const transform = batch.parts[part][2];
        batch.children[part].setMatrixAt(slot, transform ? instance.multiplyMatrices(prop.matrix, transform) : prop.matrix);
      }
      baseZs[slot++] = -depth;
    }
  }
  root.add(batch);
  const scenery = { batch, baseZs, scale: undefined };
  setBiomeScale(scenery, scale);
  return scenery;
}

export function setBiomeScale(scenery, scale) {
  if (scenery.scale === scale) return;
  scenery.scale = scale;
  const { batch, baseZs } = scenery;
  for (const mesh of batch.children) {
    const matrices = mesh.instanceMatrix.array;
    for (let i = 0; i < baseZs.length; i++) matrices[i * 16 + 14] = scale * baseZs[i];
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
}

export function blendBiomeFog(scene, from, to, mix) {
  const a = biomeStyles[from];
  const b = biomeStyles[to];
  if (!scene.fog?.isFogExp2) scene.fog = new FogExp2();
  scene.fog.color.lerpColors(a.color, b.color, mix);
  scene.fog.density = a.density + (b.density - a.density) * mix;
  if (scene.background?.isColor) scene.background.copy(scene.fog.color);
}
