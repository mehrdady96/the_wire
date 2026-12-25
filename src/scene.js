import * as THREE from 'three';
import { PERCEIVED_SPEED_CONFIG, computeCameraFov } from './config/perceivedSpeed.js';

const world = document.querySelector('#world');
export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x98a3b4);
scene.fog = new THREE.FogExp2(0x98a3b4, .009);
const camera = new THREE.PerspectiveCamera(PERCEIVED_SPEED_CONFIG.cameraFovBase, innerWidth / innerHeight, .07, 650);
export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
world.append(renderer.domElement);
window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

export const START_METERS = 3;

let seed = 2771;
const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const material = (color, roughness = .9) => new THREE.MeshStandardMaterial({ color, roughness });
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const ballGeo = new THREE.SphereGeometry(1, 12, 9);
const cylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
const Y = new THREE.Vector3(0, 1, 0);
function shape(geo, mat, x, y, z, sx, sy, sz, parent) {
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
const poleThread = material(0xaa8a67);
const poleTie = material(0x564437);
ball(coat, 0, 1.29, .015, .30, .37, .15, body);
ball(coat, 0, 1.46, .005, .35, .19, .155, body);
ball(trousers, 0, .97, .04, .26, .17, .145, body);
ball(skin, 0, 1.77, -.018, .128, .155, .113, body);
ball(hair, 0, 1.84, -.01, .139, .113, .125, body);
for (let i = 0; i < 16; i++) {
  const a = i * 2.399, r = .056 + .049 * rand();
  ball(hair, Math.sin(a) * r, 1.8 + .135 * rand(), .012 + Math.cos(a) * r, .044, .045, .041, body);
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
  for (let j = 0; j < 3; j++) rod(poleThread, [s * (1.67 + j * .035), 1.1, -.041],
    [s * (1.70 + j * .035), 1.1, -.041], .045, body);
  rod(poleTie, [s * 1.78, 1.1, -.04], [s * 1.88, .80, .02], .018, body);
}

const cameraTarget = new THREE.Vector3();

export function renderScene(playerLocalZ, ropeY, { lean, visualTilt, steps, elapsed, falling: fall, fallSide, speed = 0 }) {
  const clock = elapsed + .7;
  const ground = ropeY + .112;
  walker.position.set(fallSide * fall * .31, ground - fall * fall * .94, playerLocalZ - fall * .22);
  body.rotation.z = -visualTilt - fall * .42 * fallSide;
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
    ground + 2.69 - Math.min(2.8, fall * fall * .28), playerLocalZ + back);
  cameraTarget.set(lean * .19 + fallSide * Math.min(fall, 1) * .9,
    ground + .60 - Math.min(5, fall * fall * .55), playerLocalZ - 8);
  camera.lookAt(cameraTarget);
  const nextFov = computeCameraFov(speed);
  if (Math.abs(camera.fov - nextFov) > 1e-4) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }
  renderer.render(scene, camera);
}
