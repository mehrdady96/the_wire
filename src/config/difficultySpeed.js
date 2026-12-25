export const DIFFICULTY_SPEED_CONFIG = {
  initialMultiplier: 1,
  growthRate: .00027,
  maxMultiplier: 2,
};

export function speedProgressionAt(distance, config = DIFFICULTY_SPEED_CONFIG) {
  const { initialMultiplier, growthRate, maxMultiplier } = config;
  return Math.min(maxMultiplier, initialMultiplier * Math.exp(growthRate * Math.max(0, distance)));
}
