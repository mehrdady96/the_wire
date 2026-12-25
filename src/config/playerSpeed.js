export const PLAYER_SPEED_MULTIPLIER = 1.5;

export function createPlayerSpeedProfile(multiplier = PLAYER_SPEED_MULTIPLIER) {
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    throw new RangeError('Player speed multiplier must be positive and finite');
  }
  return {
    multiplier,
    cruiseSpeed: 4.2 * multiplier,
    reverseCap: 4.2 * multiplier,
    maxForwardSpeed: 8.3 * multiplier,
    overspeedThreshold: 5.9 * multiplier,
    highSpeedSwayStrength: 1,
    slowStrainThreshold: 2.4 * multiplier,
    accel: 3.3 * multiplier,
    brake: 5.6 * multiplier,
    coast: 2.1 * multiplier,
  };
}

export const PLAYER_SPEED_CONFIG = createPlayerSpeedProfile();

export function overspeedExcess(pace, config = PLAYER_SPEED_CONFIG) {
  return Math.max(0, (pace - config.overspeedThreshold) / config.multiplier);
}
