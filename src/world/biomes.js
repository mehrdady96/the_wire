import { BoxGeometry, Color, ConeGeometry, CylinderGeometry, FogExp2, Group, Mesh,
  MeshStandardMaterial, SphereGeometry } from 'three';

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
  const factories = {
    urban: () => new Mesh(box, building),
    forest: () => {
      const tree = new Group();
      const trunk = new Mesh(cylinder, bark);
      trunk.position.y = .25;
      trunk.scale.set(.12, .5, .12);
      const crown = new Mesh(cone, needles);
      crown.position.y = .62;
      crown.scale.y = .76;
      tree.add(trunk, crown);
      return tree;
    },
    valley: () => new Mesh(round, hill),
    'foggy-mountains': () => new Mesh(cone, mountain),
  };

  for (const [biome, create] of Object.entries(factories)) {
    pool.register(propKind(biome), {
      create,
      maxFree: biomeStyles[biome].perSide * 2,
      reset(object) {
        object.position.set(0, 0, 0);
        object.rotation.set(0, 0, 0);
        object.scale.set(1, 1, 1);
        object.visible = true;
      },
    });
  }
}

function randomFor(index) {
  let seed = index >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function populateBiome(root, pool, { index, biome }, length) {
  const random = randomFor(index);
  const between = (min, max) => min + random() * (max - min);
  const { perSide } = biomeStyles[biome];
  const props = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < perSide; i++) {
      const prop = pool.acquire(propKind(biome));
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
      root.add(prop);
      props.push(prop);
    }
  }
  return props;
}

export function blendBiomeFog(scene, from, to, mix) {
  const a = biomeStyles[from];
  const b = biomeStyles[to];
  if (!scene.fog?.isFogExp2) scene.fog = new FogExp2();
  scene.fog.color.lerpColors(a.color, b.color, mix);
  scene.fog.density = a.density + (b.density - a.density) * mix;
  if (scene.background?.isColor) scene.background.copy(scene.fog.color);
}
