import { PLAYER_SPEED_CONFIG, overspeedExcess } from './config/playerSpeed.js';
import { BALANCE_DIFFICULTY_CONFIG, balanceDriftAt, balanceZoneAt, visualTiltAt } from './config/difficultyBalance.js';
import { speedProgressionAt } from './config/difficultySpeed.js';

const { maxForwardSpeed, slowStrainThreshold, overspeedThreshold, cruiseSpeed, reverseCap,
  accel, brake, coast, highSpeedSwayStrength } = PLAYER_SPEED_CONFIG;
const reverseDelay = .3;
const balanceTrackLimit = BALANCE_DIFFICULTY_CONFIG.initialZone / .9;
// Default drift + capped sway + lean pull at the limit stay below A/D authority (1.9).
const maxHighSpeedSway = 1;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const approach = (value, target, maxChange) => value + clamp(target - value, -maxChange, maxChange);
const messages = {
  balance: ['You lost your balance', 'Tap A or D against the lean before the pole tips too far.'],
  strain: ['The rope snapped', 'Get up to speed and keep moving to take strain off the rope.'],
  weakRope: ['The weak rope snapped', 'Pick up speed before entering a frayed section to cross before it gives way.'],
};

// Side-to-side push whose frequency drifts between 0.55 and 1.25 Hz.
export function highSpeedSway(elapsed, rush, excess, strength = highSpeedSwayStrength) {
  const phase = 2 * Math.PI * .9 * elapsed + 2 * Math.PI * .35 / .73 * Math.sin(.73 * elapsed);
  return rush * Math.min(maxHighSpeedSway, strength * (.5 + .25 * excess)) * Math.sin(phase);
}

function updateText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

export function createGame({ distance, weakRopeState, startMeters, onReset, onSnap }) {
  const get = id => document.getElementById(id);
  const currentBalanceZone = () => balanceZoneAt(distance.maxDistance);
  const hud = get('hud'), controls = get('controls'), overlay = get('overlay');
  const action = get('action'), distanceText = get('distance'), maxDistanceText = get('max-distance');
  const balancePanel = get('balance'), speedPanel = get('speed'), strainPanel = get('strain');
  const leanText = get('lean-label'), speedText = get('speed-label'), strainText = get('strain-label');
  const leanMarker = get('lean-mark'), speedMarker = get('speed-mark'), strainFill = get('strain-fill');
  const leanZone = get('lean-zone');
  const weakWarning = get('weak-rope-warning'), weakPanel = get('weak-rope-integrity');
  const weakText = get('weak-rope-label'), weakFill = get('weak-rope-fill');
  const keys = new Set();
  const inputCodes = new Set(['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyR', 'Enter']);
  let state, baseSpeed, lean, leanRate, strain, rush, steps, elapsed, falling, fallSide, cause, stoppedWithS;
  let speedProgression;
  let weakStatus;

  function setState(next) {
    state = document.body.dataset.state = next;
    const playing = next === 'playing' || next === 'falling';
    hud.hidden = controls.hidden = !playing;
    overlay.hidden = playing;
    if (next === 'lost') {
      get('eyebrow').textContent = 'Run ended · ' + Math.floor(distance.maxDistance) + ' m';
      get('heading').textContent = messages[cause][0];
      get('description').textContent = messages[cause][1];
      get('instructions').hidden = true;
      get('hint').textContent = 'Press R or Enter';
      action.textContent = 'Try again';
      action.focus({ preventScroll: true });
    }
  }

  function resetRun(next = 'playing') {
    onReset();
    weakRopeState.reset();
    weakStatus = weakRopeState.update(0, startMeters, 0);
    baseSpeed = leanRate = strain = rush = elapsed = falling = stoppedWithS = 0;
    speedProgression = speedProgressionAt(distance.maxDistance);
    lean = -.033;
    steps = .55;
    fallSide = 1;
    cause = undefined;
    setState(next);
    if (next === 'playing') action.blur();
    drawHud();
  }

  function fall(reason) {
    cause = reason;
    falling = 0;
    fallSide = Math.sign(lean) || Math.sign(leanRate) || 1;
    if (reason === 'strain' || reason === 'weakRope') onSnap();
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
    if (keys.has('KeyS')) {
      if (baseSpeed > 0) baseSpeed = approach(baseSpeed, 0, brake * dt);
      else if (baseSpeed < 0 || (stoppedWithS += dt) >= reverseDelay) {
        baseSpeed = approach(baseSpeed, -reverseCap, accel * dt);
      }
    } else {
      stoppedWithS = 0;
      if (keys.has('KeyW')) baseSpeed = approach(baseSpeed, baseSpeed < 0 ? 0 : maxForwardSpeed, (baseSpeed < 0 ? brake : accel) * dt);
      else if (baseSpeed > cruiseSpeed) baseSpeed = approach(baseSpeed, cruiseSpeed, coast * dt);
    }

    const pace = Math.abs(baseSpeed);
    const slow = pace < slowStrainThreshold;
    strain = clamp(strain + (slow ? .13 + .088 * (1 - pace / slowStrainThreshold) : -.28) * dt, 0, 1);
    const excess = overspeedExcess(pace);
    rush = clamp(rush + (excess > 0 ? .47 + excess * .18 : -.95) * dt, 0, 1);
    const wind = balanceDriftAt(elapsed) + highSpeedSway(elapsed, rush, excess);
    const balance = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    leanRate += (lean * .66 + wind + balance * 1.9 - leanRate * 2.25) * dt;
    lean += leanRate * dt;
    const speed = baseSpeed * speedProgression;
    const meters = speed * dt;
    distance.advance(meters);
    speedProgression = speedProgressionAt(distance.maxDistance);
    weakStatus = weakRopeState.update(dt, startMeters + distance.distance, speed);
    steps += meters * 1.32;
    if (weakStatus.broken) fall('weakRope');
    else if (strain >= 1) fall('strain');
    else if (Math.abs(lean) >= currentBalanceZone()) fall('balance');
  }

  function drawHud() {
    const leanLimit = currentBalanceZone();
    const trackLean = clamp(lean / balanceTrackLimit, -1, 1);
    const halfZonePercent = 50 * leanLimit / balanceTrackLimit;
    updateText(distanceText, Math.floor(distance.distance) + ' m');
    updateText(maxDistanceText, Math.floor(distance.maxDistance) + ' m');
    leanZone.style.left = (50 - halfZonePercent) + '%';
    leanZone.style.width = (2 * halfZonePercent) + '%';
    leanMarker.style.left = (50 + trackLean * 50) + '%';
    const centeredLimit = .15 * BALANCE_DIFFICULTY_CONFIG.initialZone;
    updateText(leanText, lean < -centeredLimit ? 'Left' : lean > centeredLimit ? 'Right' : 'Centered');
    balancePanel.dataset.warning = Math.abs(lean) > .64 * leanLimit;
    const pace = Math.abs(baseSpeed);
    speedMarker.style.left = (100 * pace / maxForwardSpeed) + '%';
    updateText(speedText, pace < slowStrainThreshold ? 'Too slow' : pace > overspeedThreshold ? 'Fast – harder to balance' : 'Good pace');
    speedPanel.dataset.warning = pace < slowStrainThreshold || pace > overspeedThreshold;
    strainFill.style.width = (100 * strain) + '%';
    updateText(strainText, Math.round(strain * 100) + '%');
    strainPanel.dataset.warning = strain > .65;
    weakWarning.hidden = state !== 'playing' || !weakStatus.warning;
    weakPanel.hidden = weakStatus.integrity === null;
    if (weakStatus.integrity !== null) {
      updateText(weakText, Math.round(weakStatus.integrity * 100) + '%');
      weakFill.style.width = (weakStatus.integrity * 100) + '%';
    }
  }

  window.addEventListener('keydown', event => {
    if (!inputCodes.has(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    keys.add(event.code);
    if (event.repeat) return;
    if (state === 'title' && (event.code === 'KeyW' || event.code === 'Enter')) resetRun();
    else if (state !== 'title' && event.code === 'KeyR') resetRun();
    else if (state === 'lost' && event.code === 'Enter') resetRun();
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => keys.clear());
  action.addEventListener('click', () => resetRun());

  resetRun('title');
  return {
    simulate,
    drawHud,
    pose: () => ({ state, speed: baseSpeed, lean, visualTilt: visualTiltAt(lean, currentBalanceZone()),
      steps, elapsed, falling, fallSide, weakIntegrity: weakStatus.integrity }),
    stats: () => ({ state, speed: baseSpeed * speedProgression, speedProgression, lean, leanRate, strain, cause, elapsed,
      weakWarning: weakStatus.warning, weakIntegrity: weakStatus.integrity }),
  };
}
