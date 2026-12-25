'use strict';

const world = document.querySelector('#world');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x98a3b4);
scene.fog = new THREE.FogExp2(0x98a3b4, .009);
const camera = new THREE.PerspectiveCamera(57, innerWidth / innerHeight, .07, 650);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
world.append(renderer.domElement);
window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (document.body.dataset.state === undefined) renderScene();
});

let seed = 2771;
const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const mix = (a, b, t) => a + (b - a) * t;
const material = (color, roughness = .9) => new THREE.MeshStandardMaterial({ color, roughness });
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const ballGeo = new THREE.SphereGeometry(1, 12, 9);
const cylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
const Y = new THREE.Vector3(0, 1, 0);
function shape(geo, mat, x, y, z, sx, sy, sz, parent = scene) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
const box = (mat, x, y, z, w, h, d, parent) => shape(boxGeo, mat, x, y, z, w, h, d, parent);
const ball = (mat, x, y, z, w, h, d, parent) => shape(ballGeo, mat, x, y, z, w, h, d, parent);
function rod(mat, a, b, radius, parent) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
  const direction = end.clone().sub(start);
  const p = start.clone().lerp(end, .5);
  const mesh = shape(cylinderGeo, mat, ...p, radius, direction.length(), radius, parent);
  mesh.quaternion.setFromUnitVectors(Y, direction.normalize());
  return mesh;
}

scene.add(new THREE.HemisphereLight(0xe1ecff, 0x4b5266, 2.2));
const sun = new THREE.DirectionalLight(0xffe1cd, 2.05);
sun.position.set(-30, 50, -45);
scene.add(sun);
const bounce = new THREE.DirectionalLight(0xb8d6ff, .75);
bounce.position.set(8, 3, 4);
scene.add(bounce);

const concrete = material(0x25303a);
const roof = material(0x3b444e);
const metal = material(0x282d36, .52);
const rim = material(0x65717a);
const amber = new THREE.MeshBasicMaterial({ color: 0xffbd70 });
const beacon = new THREE.MeshBasicMaterial({ color: 0xff5d48 });

const facades = [];
for (let profile = 0; profile < 5; profile++) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const cols = 5 + profile % 3;
  const rows = 10;
  const w = 512 / cols, h = 512 / rows;
  const frame = ['#343e48','#414950','#28333f','#48555f','#313b42'][profile];
  g.fillStyle = frame;
  g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const u = x * w, v = y * h, gap = profile % 2 ? 11 : 6;
    const on = rand() < .16;
    const l = Math.floor(mix(25, 62, rand()));
    const grad = g.createLinearGradient(u, v, u + w, v + h);
    grad.addColorStop(0, on ? '#76583d' : `rgb(${l},${l + 9},${l + 18})`);
    grad.addColorStop(1, on ? '#e4bb7b' : '#222d38');
    g.fillStyle = grad;
    g.fillRect(u + gap, v + 4, w - 2 * gap, h - 10);
    g.fillStyle = on ? '#926d43' : '#202a32';
    g.fillRect(u + w * .52, v + 4, 2, h - 10);
    g.fillStyle = on ? 'rgba(255,225,163,.33)' : 'rgba(173,191,201,.18)';
    g.fillRect(u + gap, v + 5, w - 2 * gap, 2);
    if (on) {
      g.fillStyle = '#ffdaa0';
      g.fillRect(u + w * .24, v + 12, w * .17, 2);
    }
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  facades.push(texture);
}
const wallMaterials = new Map();
function wall(profile, width, height) {
  const x = Math.max(1, Math.round(width / 16));
  const y = Math.max(1, Math.round(height / 34));
  const key = [profile, x, y].join('/');
  if (!wallMaterials.has(key)) {
    const map = facades[profile].clone();
    map.repeat.set(x, y);
    map.needsUpdate = true;
    wallMaterials.set(key, new THREE.MeshBasicMaterial({ map, color: 0xdbe1e9 }));
  }
  return wallMaterials.get(key);
}
function tower(x, z, w, d, top, profile, detailed = true) {
  const h = top + 125, y = top - h / 2;
  const side = wall(profile, d, h), face = wall((profile + 1) % 5, w, h);
  box([side, side, roof, concrete, face, face], x, y, z, w, h, d);
  if (!detailed) return;
  box(rim, x, top, z, w + .3, .22, d + .3);
  box(concrete, x, top + .55, z + d / 2 - .13, w, 1, .22);
  box(concrete, x, top + .55, z - d / 2 + .13, w, 1, .22);
  for (const s of [-1, 1]) box(concrete, x + s * (w / 2 - .13), top + .55, z, .22, 1, d);
  box(concrete, x + w * .18, top + 1.35, z - d * .2, w * .31, 2.6, d * .25);
  box(roof, x + w * .18, top + 2.7, z - d * .2, w * .34, .18, d * .27);
  if (rand() > .42) {
    rod(metal, [x - 1, top, z + 1], [x - 1, top + 5, z + 1], .06);
    rod(rim, [x - 2, top + 4, z + 1], [x, top + 4, z + 1], .04);
    ball(beacon, x - 1, top + 5, z + 1, .11, .11, .11);
  }
}

const LENGTH = 164;
tower(-17.4, -14, 18, 43, 11, 0);
tower(17.2, -27, 19, 31, -3, 1);
tower(-24, -71, 25, 35, -12, 2);
tower(23, -81, 26, 42, 21, 4);
tower(-14, -119, 15, 32, -5, 1);
tower(17, -137, 19, 43, 14, 0);
for (let band = 0; band < 4; band++) for (let lane = 0; lane < 13; lane++) {
  const x = (lane - 6) * 29 + mix(-3, 3, rand());
  const z = -40 - band * 56 + mix(-8, 8, rand());
  if (Math.abs(x) < (band < 3 ? 44 : 20)) continue;
  tower(x, z, mix(16, 26, rand()), mix(18, 31, rand()), mix(-46, 31, rand()), lane % 5, band < 3);
}
box([wall(2, 17, 125), wall(2, 17, 125), roof, roof, wall(0, 16, 125), wall(0, 16, 125)],
  0, -63, -LENGTH - 8.7, 16, 125, 17.4);
box(rim, 0, -.43, -LENGTH - 4.4, 11, .25, 8.8);
box(concrete, 0, -2.15, 4.5, 15, 3.8, 9);
box(rim, 0, -.3, 4.5, 15.2, .28, 9);
for (const end of [0, LENGTH]) {
  const z = -end + (end === 0 ? .22 : -.32);
  for (const x of [-.64, .64]) {
    box(metal, x, .26, z, .16, 1.22, .21);
    box(amber, x, .83, z, .13, .08, .13);
  }
  rod(metal, [-.64,.11,z], [.64,.11,z], .065);
}
for (const s of [-1, 1]) {
  rod(rim, [s * 2.2, .7, -LENGTH - 1], [s * 2.2, .7, -LENGTH - 7], .055);
  for (const k of [1, 4, 7]) rod(rim, [s * 2.2, -.3, -LENGTH - k], [s * 2.2, .72, -LENGTH - k], .05);
}
box(concrete, -.1, 1.28, -LENGTH - 9, 4.3, 3.5, 3);
box(metal, 0, .87, -LENGTH - 7.45, 1.35, 2.65, .09);
box(amber, 0, 2.4, -LENGTH - 7.40, .72, .11, .09);

const wireHeight = distance => -.93 * Math.sin(Math.PI * distance / LENGTH);
const rope = new THREE.Group();
scene.add(rope);
class Cable extends THREE.Curve {
  constructor(start, end) { super(); this.start = start; this.end = end; }
  getPoint(t, target = new THREE.Vector3()) {
    const d = mix(this.start, this.end, t);
    return target.set(0, wireHeight(d), -d);
  }
}
const hemp = material(0x8b7356);
const twine = [material(0x564437), material(0xaa8a67), material(0x7a644f)];
const wraps = [material(0x973e36), material(0x3f5b76)];
rope.add(new THREE.Mesh(new THREE.TubeGeometry(new Cable(0, LENGTH), 120, .113, 10), hemp));
for (let strand = 0; strand < 3; strand++) {
  const points = [];
  for (let i = 0; i <= 1450; i++) {
    const d = LENGTH * i / 1450;
    const a = d * 16 + strand * Math.PI * 2 / 3;
    points.push(Math.cos(a) * .104, wireHeight(d) + Math.sin(a) * .104, -d);
  }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  rope.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: twine[strand].color })));
}
for (let i = 0; i < 48; i++) {
  const d = i * 3.4 + 1.9;
  rope.add(new THREE.Mesh(new THREE.TubeGeometry(new Cable(d, d + .17), 2, .122, 10), wraps[i % 2]));
}
const frays = [];
for (let i = 0; i < 430; i++) {
  const d = rand() * LENGTH, a = rand() * Math.PI * 2, l = mix(.022, .082, rand());
  const x = Math.cos(a), y = Math.sin(a), h = wireHeight(d);
  frays.push(x * .10, h + y * .10, -d, x * (.10 + l), h + y * (.10 + l), -d + mix(-.09, .09, rand()));
}
rope.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',
  new THREE.Float32BufferAttribute(frays, 3)), new THREE.LineBasicMaterial({ color: 0xb7a288 })));

const mistCanvas = document.createElement('canvas');
mistCanvas.width = mistCanvas.height = 128;
const mg = mistCanvas.getContext('2d');
const mistGradient = mg.createRadialGradient(64, 64, 2, 64, 64, 62);
mistGradient.addColorStop(0, 'rgba(195,207,222,.52)');
mistGradient.addColorStop(.43, 'rgba(167,181,201,.22)');
mistGradient.addColorStop(1, 'rgba(167,181,201,0)');
mg.fillStyle = mistGradient;
mg.fillRect(0, 0, 128, 128);
const mistMap = new THREE.CanvasTexture(mistCanvas);
const mistMat = new THREE.SpriteMaterial({ map: mistMap, transparent: true, depthWrite: false, fog: false });
for (let i = 0; i < 25; i++) {
  const patch = new THREE.Sprite(mistMat);
  patch.position.set(mix(-76, 76, rand()), mix(-47, -12, rand()), mix(-215, -22, rand()));
  patch.scale.set(mix(20, 54, rand()), mix(7, 16, rand()), 1);
  scene.add(patch);
}

const walker = new THREE.Group();
scene.add(walker);
const body = new THREE.Group();
walker.add(body);
const coat = material(0x282f39);
const seam = material(0x505460);
const trousers = material(0x343b43);
const boots = material(0x231e1c);
const leather = material(0x5e4736);
const skin = material(0xb98163);
const hair = material(0x292322);
const scarf = material(0xa73332);
const scarfLight = material(0xd15446);
const poleMat = material(0x514338);
ball(coat, 0, 1.29, .015, .30, .37, .15, body);
ball(coat, 0, 1.46, .005, .35, .19, .155, body);
ball(trousers, 0, .97, .04, .26, .17, .145, body);
ball(skin, 0, 1.77, -.018, .128, .155, .113, body);
ball(hair, 0, 1.84, -.01, .139, .113, .125, body);
for (let i = 0; i < 16; i++) {
  const a = i * 2.399, r = mix(.056, .105, rand());
  ball(hair, Math.sin(a) * r, mix(1.8, 1.935, rand()), .012 + Math.cos(a) * r, .044, .045, .041, body);
}
for (const s of [-1, 1]) {
  const a = [s * .23, 1.48, -.02], b = [s * .43, 1.31, -.01], c = [s * .66, 1.20, -.045];
  rod(coat, a, b, .096, body);
  ball(coat, ...b, .09, .09, .09, body);
  rod(coat, b, [s * .55, 1.255, -.03], .076, body);
  rod(skin, [s * .55, 1.255, -.03], c, .052, body);
  ball(skin, ...c, .066, .057, .054, body);
  rod(leather, [s * .19, 1.52, .132], [-s * .14, .97, .145], .025, body);
  rod(seam, [s * .265, 1.38, .104], [s * .19, 1.08, .115], .008, body);
}
rod(leather, [-.24, 1.044, .133], [.24, 1.044, .133], .027, body);
ball(scarf, 0, 1.652, -0.012, .161, .061, .134, body);
ball(scarfLight, .11, 1.644, .075, .069, .047, .057, body);
const tails = [];
for (let strand = 0; strand < 2; strand++) {
  const geo = new THREE.PlaneGeometry(1, 1, 15, 1);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: strand ? 0x9f332d : 0xc2473c, side: THREE.DoubleSide, roughness: .93
  }));
  mesh.frustumCulled = false;
  body.add(mesh);
  tails.push(geo);
}
const legs = [-1, 1].map(s => {
  const thigh = new THREE.Group();
  thigh.position.set(s * .13, .95, .03);
  body.add(thigh);
  rod(trousers, [0, .06, 0], [-s * .075, -.39, 0], .108, thigh);
  const shin = new THREE.Group();
  shin.position.set(-s * .075, -.38, 0);
  thigh.add(shin);
  ball(trousers, 0, -.018, 0, .095, .096, .093, shin);
  rod(trousers, [0, .01, 0], [-s * .035, -.37, 0], .083, shin);
  rod(boots, [-s * .035, -.29, 0], [-s * .037, -.45, 0], .081, shin);
  box(boots, -s * .037, -.452, -.065, .153, .105, .238, shin);
  return { thigh, shin };
});
const pole = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-2.65, .99, -.026), new THREE.Vector3(-1.3, 1.15, -.044),
  new THREE.Vector3(0, 1.22, -.059), new THREE.Vector3(1.3, 1.15, -.044),
  new THREE.Vector3(2.65, .99, -.026)
]);
body.add(new THREE.Mesh(new THREE.TubeGeometry(pole, 26, .036, 8), poleMat));
for (const s of [-1, 1]) {
  for (let j = 0; j < 3; j++) rod(twine[1], [s * (1.67 + j * .035), 1.1, -.041],
    [s * (1.70 + j * .035), 1.1, -.041], .045, body);
  rod(twine[0], [s * 1.78, 1.1, -.04], [s * 1.88, .80, .02], .018, body);
}

const START = 3.0;
const cameraTarget = new THREE.Vector3();
function renderScene(distance = START, lean = -.033, steps = .55, clock = .7, fall = 0, fallSide = 1) {
  const ground = wireHeight(distance) + .112;
  walker.position.set(fallSide * fall * .31, ground - fall * fall * .94, -distance - fall * .22);
  body.rotation.z = -lean - fall * .42 * fallSide;
  body.position.y = .015 * Math.cos(steps * 2);
  legs.forEach(({thigh, shin}, i) => {
    const stride = Math.sin(steps + i * Math.PI);
    thigh.rotation.x = stride * .38;
    shin.rotation.x = -Math.max(0, -stride) * .44;
  });
  tails.forEach((geo, i) => {
    const positions = geo.attributes.position;
    for (let v = 0; v < positions.count; v++) {
      const t = (v % 16) / 15, side = v < 16 ? -1 : 1;
      positions.setXYZ(v, .105 + t * (.52 - i * .11),
        1.65 - t * (.20 + i * .11) + t * Math.sin(clock * 8 - t * 6 + i) * .046 + side * .044 * (1 - .55 * t),
        .078 + t * .24 + t * Math.cos(clock * 7 - t * 5) * .073 + side * .034);
    }
    positions.needsUpdate = true;
    geo.computeVertexNormals();
  });
  const back = camera.aspect < 1 ? 7.7 : 4.45;
  camera.position.set(.22 + lean * .14 + fallSide * Math.min(fall, 1) * .45,
    ground + 2.69 - Math.min(2.8, fall * fall * .28), -distance + back);
  cameraTarget.set(lean * .19 + fallSide * Math.min(fall, 1) * .9,
    ground + .60 - Math.min(5, fall * fall * .55), -distance - 8);
  camera.lookAt(cameraTarget);
  renderer.render(scene, camera);
}
