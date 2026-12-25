export const PERCEIVED_SPEED_CONFIG = {
  environmentSpeedScale: 1.65,
  cameraFovBase: 57,
  cameraFovBoost: 10,
  cameraFovMaxSpeed: 8.3,
};

export function computeCameraFov(speed, config = PERCEIVED_SPEED_CONFIG) {
  const fraction = config.cameraFovMaxSpeed > 0
    ? Math.min(1, Math.abs(speed) / config.cameraFovMaxSpeed)
    : 0;
  return config.cameraFovBase + config.cameraFovBoost * fraction;
}
