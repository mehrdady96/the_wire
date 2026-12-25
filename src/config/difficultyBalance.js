export const BALANCE_DIFFICULTY_CONFIG = Object.freeze({
  initialZone: .49,
  shrinkRate: .00023,
  minZone: .31,
});

export function balanceZoneAt(distance, config = BALANCE_DIFFICULTY_CONFIG) {
  const { initialZone, shrinkRate, minZone } = config;
  return Math.max(minZone, initialZone * Math.exp(-shrinkRate * Math.max(0, distance)));
}
