import type { QuadParams, QuadState, SimConfig, Sticks, Vec3 } from "../types";
import { controlMotors } from "../flight/controller";
import {
  CRASH_IMPACT_SPEED,
  MOTOR_POS,
  MOTOR_SPIN,
  SKID_HEIGHT,
} from "../physics/constants";
import {
  add,
  bodyAxes,
  cross,
  integrateQuaternion,
  length,
  quatIdentity,
  quatNormalize,
  rotateBodyToWorld,
  rotateWorldToBody,
  scale,
  sub,
} from "../physics/math";
import { angularAcceleration } from "../physics/quad";

/** `as const` spin tuple has no numeric index signature under strict. */
const SPIN: readonly number[] = MOTOR_SPIN;

/**
 * Clamp to [lo, hi]. A non-finite input or a non-finite result becomes `lo`
 * when that bound is finite, otherwise 0. Battery voltage must stay a number.
 */
function clamp(value: number, lo: number, hi: number): number {
  const fallback = Number.isFinite(lo) ? lo : 0;
  if (!Number.isFinite(value)) return fallback;
  const clamped = Math.min(hi, Math.max(lo, value));
  return Number.isFinite(clamped) ? clamped : fallback;
}

function zeroVec(): Vec3 {
  return { x: 0, y: 0, z: 0 };
}

function dynamicsFinite(state: QuadState): boolean {
  const position = state.position;
  const velocity = state.velocity;
  const orientation = state.orientation;
  const angularVelocity = state.angularVelocity;
  const motorOmega = state.motorOmega;
  const iTerm = state.iTerm;
  const prevGyro = state.prevGyro;
  const dGyro = state.dGyro;
  const acceleration = state.acceleration;
  return (
    Number.isFinite(position.x) &&
    Number.isFinite(position.y) &&
    Number.isFinite(position.z) &&
    Number.isFinite(velocity.x) &&
    Number.isFinite(velocity.y) &&
    Number.isFinite(velocity.z) &&
    Number.isFinite(orientation.w) &&
    Number.isFinite(orientation.x) &&
    Number.isFinite(orientation.y) &&
    Number.isFinite(orientation.z) &&
    Number.isFinite(angularVelocity.x) &&
    Number.isFinite(angularVelocity.y) &&
    Number.isFinite(angularVelocity.z) &&
    Number.isFinite(motorOmega[0]) &&
    Number.isFinite(motorOmega[1]) &&
    Number.isFinite(motorOmega[2]) &&
    Number.isFinite(motorOmega[3]) &&
    Number.isFinite(state.batteryOcv) &&
    Number.isFinite(state.batteryVoltage) &&
    Number.isFinite(state.mahUsed) &&
    Number.isFinite(state.time) &&
    Number.isFinite(iTerm.x) &&
    Number.isFinite(iTerm.y) &&
    Number.isFinite(iTerm.z) &&
    Number.isFinite(prevGyro.x) &&
    Number.isFinite(prevGyro.y) &&
    Number.isFinite(prevGyro.z) &&
    Number.isFinite(dGyro.x) &&
    Number.isFinite(dGyro.y) &&
    Number.isFinite(dGyro.z) &&
    Number.isFinite(acceleration.x) &&
    Number.isFinite(acceleration.y) &&
    Number.isFinite(acceleration.z)
  );
}

function scrubNonFinite(state: QuadState, quad: QuadParams): void {
  if (dynamicsFinite(state)) return;

  state.crashed = true;
  state.armed = false;
  state.velocity = zeroVec();
  state.angularVelocity = zeroVec();
  state.acceleration = zeroVec();
  state.motorOmega = [0, 0, 0, 0];
  state.iTerm = zeroVec();
  state.prevGyro = zeroVec();
  state.dGyro = zeroVec();

  const orientation = state.orientation;
  const orientationFinite =
    Number.isFinite(orientation.w) &&
    Number.isFinite(orientation.x) &&
    Number.isFinite(orientation.y) &&
    Number.isFinite(orientation.z);
  const orientationNorm = Math.hypot(
    orientation.w,
    orientation.x,
    orientation.y,
    orientation.z,
  );
  if (!orientationFinite || !(orientationNorm >= 1e-8)) {
    state.orientation = quatIdentity();
  } else {
    state.orientation = quatNormalize(orientation);
  }

  if (
    !Number.isFinite(state.position.x) ||
    !Number.isFinite(state.position.y) ||
    !Number.isFinite(state.position.z)
  ) {
    state.position = { x: 0, y: SKID_HEIGHT, z: 0 };
  }

  const mahBad = !Number.isFinite(state.mahUsed);
  if (
    !Number.isFinite(state.batteryOcv) ||
    !Number.isFinite(state.batteryVoltage) ||
    mahBad
  ) {
    state.batteryOcv = quad.vStart;
    state.batteryVoltage = quad.vStart;
    if (mahBad) state.mahUsed = 0;
  }

  if (!Number.isFinite(state.time)) state.time = 0;
}

/**
 * One dynamics step of size `dt`. Does not subdivide. Invalid `dt` skips
 * integration and still scrubs non-finite state. Crashed quads stay crashed.
 */
export function stepSimulation(
  state: QuadState,
  sticks: Sticks,
  acro: boolean,
  dt: number,
  config: SimConfig,
): void {
  if (Number.isFinite(dt) && dt > 0) {
    // 1. Motor commands. Crashed stays zero even if the controller disagrees.
    let pwm = controlMotors(state, sticks, acro, dt, config);
    if (state.crashed) pwm = [0, 0, 0, 0];

    const quad = config.quad;
    const voltage =
      Number.isFinite(state.batteryVoltage) && state.batteryVoltage > 0
        ? state.batteryVoltage
        : quad.vStart;
    // Prop-gyro and angular damping use this snapshot, not the updated rate.
    const omega0: Vec3 = {
      x: state.angularVelocity.x,
      y: state.angularVelocity.y,
      z: state.angularVelocity.z,
    };

    // 2. Spool, thrust, offset torque, reaction yaw, prop gyro, rate damping.
    let forceBody: Vec3 = { x: 0, y: 0, z: 0 };
    let torque: Vec3 = { x: 0, y: 0, z: 0 };

    for (let i = 0; i < 4; i += 1) {
      const omegaCmd = (pwm[i] * quad.kv * voltage * 2 * Math.PI) / 60;
      let w =
        state.motorOmega[i] +
        (omegaCmd - state.motorOmega[i]) *
          (1 - Math.exp(-dt / quad.motorTau));
      if (!Number.isFinite(w) || w < 0) w = 0;
      state.motorOmega[i] = w;

      const thrust = quad.thrustCoeff * w * w;
      const force: Vec3 = { x: 0, y: thrust, z: 0 };
      forceBody = add(forceBody, force);
      // r × (0, T, 0): τx = -z T, τz = x T.
      torque = add(torque, cross(MOTOR_POS[i], force));

      const spin = SPIN[i] ?? 0;
      torque.y += -spin * quad.torqueCoeff * w * w;

      const ly = spin * quad.propInertia * w;
      torque.x += omega0.z * ly;
      torque.z += -omega0.x * ly;
    }

    torque = add(torque, scale(omega0, -quad.angularDamp));

    // 3. Quadratic drag in the body frame, then both forces in world.
    const airVelocityWorld = sub(state.velocity, config.wind);
    const airVelocityBody = rotateWorldToBody(state.orientation, airVelocityWorld);
    const speed = length(airVelocityBody);
    const dragBody: Vec3 = {
      x: -quad.drag.x * airVelocityBody.x * speed,
      y: -quad.drag.y * airVelocityBody.y * speed,
      z: -quad.drag.z * airVelocityBody.z * speed,
    };
    const dragWorld = rotateBodyToWorld(state.orientation, dragBody);
    const thrustWorld = rotateBodyToWorld(state.orientation, forceBody);

    // 4. Gravity is part of the free acceleration, before the ground constraint.
    const weight: Vec3 = { x: 0, y: -config.gravity * quad.mass, z: 0 };
    const totalWorldForce = add(add(thrustWorld, dragWorld), weight);
    const acceleration = scale(totalWorldForce, 1 / quad.mass);
    state.acceleration = acceleration;

    // 5–6. Euler α from the total torque, then semi-implicit Euler.
    const alpha = angularAcceleration(omega0, torque, quad.inertia);
    state.angularVelocity = add(omega0, scale(alpha, dt));
    state.velocity = add(state.velocity, scale(acceleration, dt));
    state.orientation = integrateQuaternion(
      state.orientation,
      state.angularVelocity,
      dt,
    );
    state.position = add(state.position, scale(state.velocity, dt));

    // 7. Battery uses the spooled ω. Open-circuit voltage starts at vStart.
    const omegaNom = (quad.kv * quad.vNom * 2 * Math.PI) / 60;
    let current = quad.avionicsAmps;
    for (let i = 0; i < 4; i += 1) {
      const spinning = !(pwm[i] <= 1e-6 && state.motorOmega[i] < 1e-3);
      if (spinning) {
        const ratio = state.motorOmega[i] / omegaNom;
        current += quad.ampsAtFull * ratio * ratio;
      }
    }
    const capacity = quad.batteryCapacityMah;
    const usedFrac =
      capacity > 0 ? Math.min(1, Math.max(0, state.mahUsed / capacity)) : 0;
    const openCircuit =
      quad.vStart + (quad.vEmpty - quad.vStart) * usedFrac;
    state.batteryOcv = openCircuit;
    state.batteryVoltage = clamp(
      openCircuit - current * quad.batteryR,
      16,
      quad.vFull,
    );
    state.mahUsed = state.mahUsed + current * dt * (1000 / 3600);

    // 8. Ground plane. Rate damping here never runs in the air.
    if (state.position.y < SKID_HEIGHT) {
      const impact = -state.velocity.y;
      const upY = bodyAxes(state.orientation).up.y;
      if (impact > CRASH_IMPACT_SPEED || upY < 0.15) {
        state.crashed = true;
        state.armed = false;
      }
      state.position.y = SKID_HEIGHT;
      if (state.velocity.y < 0) state.velocity.y = 0;
      state.velocity.x *= Math.exp(-dt * 8);
      state.velocity.z *= Math.exp(-dt * 8);
      if (sticks.throttle < 0.15) {
        state.angularVelocity = scale(
          state.angularVelocity,
          Math.exp(-dt * 10),
        );
      }
    }

    // 9. Crashed bodies are not frozen; motors were already commanded to 0.
    // 10. Clock.
    state.time += dt;
  }

  // 11. Non-finite scrub. Does not clear an existing crash.
  scrubNonFinite(state, config.quad);
}
