export const BALANCE_DIFFICULTY_CONFIG = Object.freeze({
  initialZone: .34,
  shrinkRate: .00022,
  minZone: .22,
  maxVisualTilt: .42,
  driftStrength: .59,
  driftVariation: .35,
});

export function balanceZoneAt(distance, config = BALANCE_DIFFICULTY_CONFIG) {
  const { initialZone, shrinkRate, minZone } = config;
  return Math.max(minZone, initialZone * Math.exp(-shrinkRate * Math.max(0, distance)));
}

export function visualTiltAt(lean, zone, config = BALANCE_DIFFICULTY_CONFIG) {
  return zone > 0 ? Math.max(-1, Math.min(1, lean / zone)) * config.maxVisualTilt : 0;
}

export function balanceDriftAt(elapsed, config = BALANCE_DIFFICULTY_CONFIG) {
  const { driftStrength, driftVariation } = config;
  const phase = .83 * elapsed + .55 + driftVariation * Math.sin(.47 * elapsed);
  return driftStrength * (.78 * Math.sin(phase) + .22 * Math.sin(2.31 * elapsed + 1.2));
}
