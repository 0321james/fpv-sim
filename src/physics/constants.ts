import type { SimConfig, Vec3 } from "../types";

/** Horizontal motor radius is 0.11 m, so |x| = |z|. */
const arm = 0.11 / Math.SQRT2;

/** Body-frame motor positions, meters. Order: FR, RR, RL, FL. */
export const MOTOR_POS: [Vec3, Vec3, Vec3, Vec3] = [
  { x: +arm, y: 0.02, z: -arm },
  { x: +arm, y: 0.02, z: +arm },
  { x: -arm, y: 0.02, z: +arm },
  { x: -arm, y: 0.02, z: -arm },
];

/**
 * +1 is CCW when viewed from above (positive rotation about body +Y).
 * Order matches MOTOR_POS: FR, RR, RL, FL.
 */
export const MOTOR_SPIN = [-1, 1, -1, 1] as const;

/** Physics integrator step, seconds. */
export const FIXED_DT = 0.001;
export const MAX_SUBSTEPS = 20;
/** Frame time above this is clamped before substepping. */
export const MAX_FRAME_DT = 0.05;
/** Body origin height when the skids touch the ground, meters. */
export const SKID_HEIGHT = 0.07;
/** Impact speed at or above this crashes the quad, m/s. */
export const CRASH_IMPACT_SPEED = 8;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/** Fresh config on every call. Nested objects are not shared between calls. */
export function defaultConfig(): SimConfig {
  const kv = 1960;
  const vNom = 22.2;
  const maxThrust = 11;
  const omegaNom = (kv * vNom * 2 * Math.PI) / 60;
  const thrustCoeff = maxThrust / omegaNom ** 2;
  const torqueCoeff = 0.02 * thrustCoeff;

  return {
    quad: {
      mass: 0.62,
      inertia: { x: 0.0035, y: 0.0055, z: 0.0028 },
      drag: { x: 0.03, y: 0.045, z: 0.02 },
      angularDamp: 0.012,
      thrustCoeff,
      torqueCoeff,
      kv,
      vNom,
      // 15 ms keeps the open-loop hover from sinking on the spool-up impulse.
      // A 40 ms lag leaves ~0.6 m/s of downward speed that quadratic drag cannot cancel in 4 s.
      motorTau: 0.015,
      propInertia: 3e-5,
      maxThrust,
      batteryCapacityMah: 1300,
      batteryR: 0.018,
      vFull: 25.2,
      vEmpty: 19.8,
      vStart: 24.6,
      ampsAtFull: 28,
      avionicsAmps: 1.4,
    },
    rates: {
      roll: { rcRate: 1, superRate: 0.70, expo: 0 },
      pitch: { rcRate: 1, superRate: 0.70, expo: 0 },
      yaw: { rcRate: 1, superRate: 0.60, expo: 0 },
    },
    pid: {
      pitch: { kp: 0.10, ki: 0.40, kd: 0.0012, ff: 0.035, iLimit: 0.35 },
      roll: { kp: 0.10, ki: 0.40, kd: 0.0012, ff: 0.035, iLimit: 0.35 },
      yaw: { kp: 0.14, ki: 0.25, kd: 0.0004, ff: 0.03, iLimit: 0.25 },
      angleKp: 9,
      angleLimitRad: (55 * Math.PI) / 180,
      dCutoffHz: 70,
    },
    wind: { x: 0.8, y: 0, z: 0.3 },
    gravity: 9.80665,
  };
}

/**
 * Throttle stick (0..1) that commands hover thrust.
 * totalThrust = stick * 4 * maxThrust, so stick 1 is maxThrust newtons
 * on each motor. Hover is weight / (4 * maxThrust).
 *
 * Loaded voltage is iterated so sag and PWM saturation are checked.
 * If PWM would exceed 1, the stick stays at weight / (4 * maxThrust);
 * the controller clamps electrical PWM.
 */
export function equilibriumHoverThrottle(config: SimConfig): number {
  const quad = config.quad;
  const throttle = (quad.mass * config.gravity) / (4 * quad.maxThrust);

  const omegaNom = (quad.kv * quad.vNom * 2 * Math.PI) / 60;
  const ocv = quad.vStart;
  let V = ocv;

  for (let pass = 0; pass < 8; pass += 1) {
    const T_each = throttle * quad.maxThrust;
    const omegaCmd = Math.sqrt(Math.max(0, T_each / quad.thrustCoeff));
    const pwm = omegaCmd / ((quad.kv * V * 2 * Math.PI) / 60);
    const omegaActual = clamp(pwm, 0, 1) * ((quad.kv * V * 2 * Math.PI) / 60);
    const I =
      4 * quad.ampsAtFull * (omegaActual / omegaNom) ** 2 + quad.avionicsAmps;
    V = clamp(ocv - I * quad.batteryR, 16, quad.vFull);
  }

  return clamp(throttle, 0, 1);
}
