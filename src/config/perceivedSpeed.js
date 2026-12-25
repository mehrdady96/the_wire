import { PLAYER_SPEED_CONFIG } from './playerSpeed.js';

export const PERCEIVED_SPEED_CONFIG = {
  environmentSpeedScale: 3.3,
  cameraFovBase: 57,
  cameraFovBoost: 10,
  cameraFovMaxSpeed: PLAYER_SPEED_CONFIG.maxForwardSpeed,
};

export function computeCameraFov(speed, config = PERCEIVED_SPEED_CONFIG) {
  const fraction = config.cameraFovMaxSpeed > 0
    ? Math.min(1, Math.abs(speed) / config.cameraFovMaxSpeed)
    : 0;
  return config.cameraFovBase + config.cameraFovBoost * fraction;
}
