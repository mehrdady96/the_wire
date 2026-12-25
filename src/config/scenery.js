export const SCENERY_CONFIG = {
  sceneryDensity: 2,
};

export function sceneryPerSide(basePerSide, sceneryDensity) {
  const count = Math.round(basePerSide * sceneryDensity);
  if (!Number.isFinite(sceneryDensity) || sceneryDensity < 0 || !Number.isSafeInteger(count * 2)) {
    throw new RangeError('Scenery density must describe a non-negative safe integer prop count');
  }
  return count;
}
