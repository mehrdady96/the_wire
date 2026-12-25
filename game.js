const get = id => document.getElementById(id);
const hud = get('hud'), controls = get('controls'), overlay = get('overlay');
const action = get('action'), distanceText = get('distance');
const balancePanel = get('balance'), speedPanel = get('speed'), strainPanel = get('strain');
const leanText = get('lean-label'), speedText = get('speed-label'), strainText = get('strain-label');
const leanMarker = get('lean-mark'), speedMarker = get('speed-mark'), strainFill = get('strain-fill');
const keys = new Set();
const inputCodes = new Set(['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyR', 'Enter']);
const maxSpeed = 8.3, slowSpeed = 2.4, fastSpeed = 5.9, cruiseSpeed = 4.2;
const leanLimit = .49;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const approach = (value, target, maxChange) => value + clamp(target - value, -maxChange, maxChange);
const messages = {
  balance: ['You lost your balance', 'Tap A or D against the lean before the pole tips too far.'],
  speed: ['Too much speed', 'Release W in the safe band to coast, or press S to brake.'],
  strain: ['The rope snapped', 'Get up to speed and keep moving to take strain off the rope.'],
};
let state, distance, speed, lean, leanRate, strain, rush, steps, elapsed, falling, fallSide, cause;

function setState(next) {
  state = document.body.dataset.state = next;
  const playing = next === 'playing' || next === 'falling';
  hud.hidden = controls.hidden = !playing;
  overlay.hidden = playing;
  if (!playing && next !== 'title') {
    const won = next === 'won';
    get('eyebrow').textContent = won ? 'Rooftop reached' : 'Crossing failed';
    get('heading').textContent = won ? 'Made it' : messages[cause][0];
    get('description').textContent = won ? 'You crossed the wire. The next run starts on the first rooftop.' : messages[cause][1];
    get('instructions').hidden = true;
    get('hint').textContent = 'Press R or Enter';
    action.textContent = 'Try again';
    action.focus({ preventScroll: true });
  }
}

function resetRun(next = 'playing') {
  distance = START;
  speed = leanRate = strain = rush = elapsed = falling = 0;
  lean = -.033;
  steps = .55;
  fallSide = 1;
  cause = undefined;
  rope.visible = true;
  setState(next);
  if (next === 'playing') action.blur();
  drawHud();
}

function fall(reason) {
  cause = reason;
  falling = 0;
  fallSide = Math.sign(lean) || Math.sign(leanRate) || 1;
  if (reason === 'strain') rope.visible = false;
  setState('falling');
}

function simulate(dt) {
  if (state === 'falling') {
    elapsed += dt;
    falling += dt;
    if (falling >= 1.9) setState('lost');
    return;
  }
  if (state !== 'playing') return;
  elapsed += dt;
  if (keys.has('KeyS')) speed = approach(speed, 0, 5.6 * dt);
  else if (keys.has('KeyW')) speed = approach(speed, maxSpeed, 3.3 * dt);
  else if (speed > 0) speed = approach(speed, Math.min(cruiseSpeed, speed), 2.1 * dt);

  const slow = speed < slowSpeed;
  strain = clamp(strain + (slow ? .13 + .088 * (1 - speed / slowSpeed) : -.28) * dt, 0, 1);
  const fast = speed > fastSpeed;
  rush = clamp(rush + (fast ? .47 + (speed - fastSpeed) * .18 : -.95) * dt, 0, 1);
  const wind = .22 * Math.sin(elapsed * .98 + .8) + .135 * Math.sin(elapsed * 1.79 + 1.2) +
    .10 * Math.sin(elapsed * .33 + .3) + rush * (.65 + .20 * Math.sin(elapsed * 12));
  const balance = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
  leanRate += (lean * .66 + wind + balance * 1.9 - leanRate * 2.25) * dt;
  lean += leanRate * dt;
  distance = Math.min(LENGTH, distance + speed * dt);
  steps += speed * dt * 1.32;
  if (strain >= 1) fall('strain');
  else if (rush >= 1) fall('speed');
  else if (Math.abs(lean) >= leanLimit) fall(fast ? 'speed' : 'balance');
  else if (distance >= LENGTH) setState('won');
}

function updateText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function drawHud() {
  const relativeLean = clamp(lean / leanLimit, -1, 1);
  distanceText.textContent = Math.ceil(LENGTH - distance) + ' m';
  leanMarker.style.left = (50 + relativeLean * 50) + '%';
  updateText(leanText, relativeLean < -.15 ? 'Left' : relativeLean > .15 ? 'Right' : 'Centered');
  balancePanel.dataset.warning = Math.abs(relativeLean) > .64;
  speedMarker.style.left = (100 * speed / maxSpeed) + '%';
  updateText(speedText, speed < slowSpeed ? 'Too slow' : speed > fastSpeed ? 'Too fast' : 'Good pace');
  speedPanel.dataset.warning = speed < slowSpeed || speed > fastSpeed;
  strainFill.style.width = (100 * strain) + '%';
  updateText(strainText, Math.round(strain * 100) + '%');
  strainPanel.dataset.warning = strain > .65;
}

window.addEventListener('keydown', event => {
  if (!inputCodes.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  keys.add(event.code);
  if (event.repeat) return;
  if (state === 'title' && (event.code === 'KeyW' || event.code === 'Enter')) resetRun();
  else if (state !== 'title' && event.code === 'KeyR') resetRun();
  else if ((state === 'won' || state === 'lost') && event.code === 'Enter') resetRun();
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => keys.clear());
action.addEventListener('click', () => resetRun());

const timeStep = 1 / 120;
let previous, accumulator = 0;
function frame(timestamp) {
  accumulator += previous === undefined ? 0 : Math.min(.10, (timestamp - previous) / 1000);
  previous = timestamp;
  while (accumulator >= timeStep) {
    simulate(timeStep);
    accumulator -= timeStep;
  }
  if (state === 'playing' || state === 'falling') drawHud();
  renderScene(distance, lean, steps, elapsed + .7, falling, fallSide);
  requestAnimationFrame(frame);
}
resetRun('title');
requestAnimationFrame(frame);
