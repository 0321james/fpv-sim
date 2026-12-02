import type { QuadState, Vec3 } from "../types";

/**
 * Spawn state. Battery voltages are defaultConfig().quad.vStart (24.6 V).
 * Literal keeps this module from importing constants.ts.
 */
export function createInitialState(position: Vec3): QuadState {
  return {
    position: { x: position.x, y: position.y, z: position.z },
    velocity: { x: 0, y: 0, z: 0 },
    orientation: { w: 1, x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    motorOmega: [0, 0, 0, 0],
    batteryOcv: 24.6,
    batteryVoltage: 24.6,
    mahUsed: 0,
    armed: false,
    crashed: false,
    time: 0,
    iTerm: { x: 0, y: 0, z: 0 },
    prevGyro: { x: 0, y: 0, z: 0 },
    dGyro: { x: 0, y: 0, z: 0 },
    acceleration: { x: 0, y: 0, z: 0 },
  };
}

/**
 * Euler's equation on principal axes, rad/s².
 * αx = (τx - (Iz - Iy) wy wz) / Ix
 * αy = (τy - (Ix - Iz) wz wx) / Iy
 * αz = (τz - (Iy - Ix) wx wy) / Iz
 */
export function angularAcceleration(omega: Vec3, torque: Vec3, inertia: Vec3): Vec3 {
  const wx = omega.x;
  const wy = omega.y;
  const wz = omega.z;
  const Ix = inertia.x;
  const Iy = inertia.y;
  const Iz = inertia.z;

  return {
    x: (torque.x - (Iz - Iy) * wy * wz) / Ix,
    y: (torque.y - (Ix - Iz) * wz * wx) / Iy,
    z: (torque.z - (Iy - Ix) * wx * wy) / Iz,
  };
}
