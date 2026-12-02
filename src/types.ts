/**
 * Coordinate contract. Do not change.
 *
 * World and body axes: X right, Y up, Z back. The nose points toward -Z.
 * A Three.js camera looks down its local -Z, so an unrotated camera on the
 * quad looks forward.
 *
 * `orientation` rotates body vectors into world.
 *
 * Body rates are radians/second, right-handed about the body axes:
 *   +angularVelocity.x  nose up
 *   +angularVelocity.y  nose LEFT
 *   +angularVelocity.z  right wing UP
 * Pilot stick signs are different from body-rate signs:
 *   pitch stick +1 (nose up) commands +ωx
 *   yaw stick +1 (nose right) commands −ωy
 *   roll stick +1 (right wing down) commands −ωz
 *
 * Motors, in order: 0 front-right, 1 rear-right, 2 rear-left, 3 front-left.
 * MOTOR_SPIN +1 means the rotor spins CCW when viewed from above
 * (positive rotation about body +Y).
 * Reaction yaw torque on the body is `-spin * torqueCoeff * ω²`.
 * Each motor's thrust force is along body +Y.
 * Offset torque is `r × (0, T, 0)`, so `τx = -z * T` and `τz = x * T`.
 * Positive τx raises the nose. Positive τz raises the right wing.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  w: number;
  x: number;
  y: number;
  z: number;
}

export interface QuadParams {
  mass: number;
  /** Principal inertia about body X, Y, Z, in kg·m². */
  inertia: Vec3;
  /** Quadratic drag coeffs in body axes. Force = -c * v * |v|. */
  drag: Vec3;
  /** Linear angular damping, N·m / (rad/s). */
  angularDamp: number;
  /** Thrust newtons = thrustCoeff * ω². ω is rad/s. */
  thrustCoeff: number;
  /** Yaw reaction scale. τy = -spin * torqueCoeff * ω². */
  torqueCoeff: number;
  /** Unloaded motor RPM per volt. */
  kv: number;
  /** Reference voltage used when choosing thrustCoeff. Dynamics use loaded volts. */
  vNom: number;
  /** Motor + prop spool time constant, seconds. */
  motorTau: number;
  /** Spinning inertia of one propeller + bell, kg·m². */
  propInertia: number;
  /** Max static thrust of one motor at vNom, newtons. */
  maxThrust: number;
  batteryCapacityMah: number;
  /** Internal resistance, ohms. */
  batteryR: number;
  vFull: number;
  vEmpty: number;
  /** Open-circuit voltage at spawn. */
  vStart: number;
  /** Per-motor current at the unloaded vNom RPM, amps. Current scales with (ω/ωNom)². */
  ampsAtFull: number;
  avionicsAmps: number;
}

export interface AxisRates {
  /** Classic Betaflight RC rate. 1.0 → 200 deg/s at full stick when super rate is 0. */
  rcRate: number;
  /** Classic Betaflight super rate, 0..0.95. */
  superRate: number;
  /** Cubic expo, 0..1. */
  expo: number;
}

export interface RatesConfig {
  roll: AxisRates;
  pitch: AxisRates;
  yaw: AxisRates;
}

export interface AxisGains {
  /** N·m per rad/s of rate error. */
  kp: number;
  /** N·m per rad of integrated rate error. */
  ki: number;
  /** N·m per rad/s² of filtered gyro derivative. */
  kd: number;
  /** N·m per rad/s of rate setpoint (feedforward). */
  ff: number;
  /** Absolute integrator clamp, N·m. */
  iLimit: number;
}

export interface PidConfig {
  pitch: AxisGains;
  yaw: AxisGains;
  roll: AxisGains;
  /** Angle-mode gain, 1/s. Maps radians of angle error to a rad/s rate setpoint. */
  angleKp: number;
  angleLimitRad: number;
  /** D-term low-pass cutoff, Hz. */
  dCutoffHz: number;
}

export interface SimConfig {
  quad: QuadParams;
  rates: RatesConfig;
  pid: PidConfig;
  /** Steady world-frame wind, m/s. */
  wind: Vec3;
  gravity: number;
}

export interface QuadState {
  position: Vec3;
  velocity: Vec3;
  orientation: Quat;
  angularVelocity: Vec3;
  /** rad/s, order FR, RR, RL, FL. */
  motorOmega: [number, number, number, number];
  batteryOcv: number;
  batteryVoltage: number;
  mahUsed: number;
  armed: boolean;
  crashed: boolean;
  time: number;
  /** PID integrator in N·m, about body X/Y/Z (same signs as angularVelocity). */
  iTerm: Vec3;
  prevGyro: Vec3;
  /** Filtered gyro derivative, rad/s². */
  dGyro: Vec3;
  /** Kinematic world acceleration from the last step, m/s². Includes gravity. */
  acceleration: Vec3;
}

export interface Sticks {
  /** 0..1, 0 is idle. */
  throttle: number;
  /** -1..1, right wing down is positive. */
  roll: number;
  /** -1..1, nose up is positive. */
  pitch: number;
  /** -1..1, nose right is positive. */
  yaw: number;
}

export interface InputFrame {
  sticks: Sticks;
  armEdge: boolean;
  resetEdge: boolean;
  modeEdge: boolean;
  cameraEdge: boolean;
  helpEdge: boolean;
  pauseEdge: boolean;
}

export type CameraMode = 'fpv' | 'chase';

export interface ViewSettings {
  fovDeg: number;
  tiltDeg: number;
  camera: CameraMode;
  /** False is angle mode (self-level). True is acro / rate mode. */
  acro: boolean;
  showHelp: boolean;
  paused: boolean;
}

export interface Telemetry {
  mode: 'ACRO' | 'ANGLE';
  armed: boolean;
  crashed: boolean;
  paused: boolean;
  voltage: number;
  mahUsed: number;
  capacityMah: number;
  throttle: number;
  speed: number;
  altitude: number;
  /** Specific force magnitude in g. Hover is about 1. */
  gForce: number;
  /** Right wing down is positive, degrees. */
  rollDeg: number;
  /** Nose up is positive, degrees. */
  pitchDeg: number;
  motorRpm: [number, number, number, number];
  /** Completed laps. */
  lap: number;
  /** Next gate index, 0-based. */
  gate: number;
  gateCount: number;
  /** Seconds into the current lap. 0 before the first gate. */
  lapTime: number;
  /** 0 if no lap has been completed. */
  lastLap: number;
  /** 0 if no lap has been completed. */
  bestLap: number;
  camera: CameraMode;
  message: string;
}

export interface Gate {
  position: Vec3;
  /**
   * Heading of travel through the gate.
   * 0 flies toward -Z. Positive yaw turns toward +X.
   * Forward vector: (sin(yaw), 0, -cos(yaw)).
   */
  yaw: number;
  width: number;
  height: number;
}

export type Obstacle =
  | { kind: 'cylinder'; x: number; z: number; radius: number; height: number }
  | {
      kind: 'aabb';
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
      /** Vertical start. Omitted boxes rise from below the ground. */
      minY?: number;
      height: number;
    };

export interface RaceState {
  nextGate: number;
  started: boolean;
  completedLaps: number;
  lapStart: number;
  lastLap: number;
  bestLap: number;
}

export interface RenderFrame {
  state: QuadState;
  telemetry: Telemetry;
  dt: number;
  fovDeg: number;
  tiltDeg: number;
}

export interface SimView {
  update(frame: RenderFrame): void;
  resize(): void;
  dispose(): void;
}
