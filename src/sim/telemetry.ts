import type { QuadState, RaceState, SimConfig, Sticks, Telemetry, Vec3, ViewSettings } from '../types';
import { attitudeDegrees } from '../physics/math';

const RAD_PER_SEC_TO_RPM = 60 / (2 * Math.PI);

function hypot(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

/**
 * Specific force in g. Kinematic acceleration includes gravity, so hover
 * (acceleration near zero) is about 1. A zero gravity config has no g to scale by.
 */
function gForceOf(acceleration: Vec3, gravity: number): number {
  if (gravity === 0) return 0;
  return Math.hypot(acceleration.x, acceleration.y + gravity, acceleration.z) / gravity;
}

export function buildTelemetry(
  state: QuadState,
  config: SimConfig,
  view: ViewSettings,
  sticks: Sticks,
  race: RaceState,
  gateCount: number,
  message: string,
): Telemetry {
  const { roll, pitch } = attitudeDegrees(state.orientation);
  const motorRpm: [number, number, number, number] = [
    state.motorOmega[0] * RAD_PER_SEC_TO_RPM,
    state.motorOmega[1] * RAD_PER_SEC_TO_RPM,
    state.motorOmega[2] * RAD_PER_SEC_TO_RPM,
    state.motorOmega[3] * RAD_PER_SEC_TO_RPM,
  ];

  return {
    mode: view.acro ? 'ACRO' : 'ANGLE',
    armed: state.armed,
    crashed: state.crashed,
    paused: view.paused,
    voltage: state.batteryVoltage,
    mahUsed: state.mahUsed,
    capacityMah: config.quad.batteryCapacityMah,
    throttle: sticks.throttle,
    speed: hypot(state.velocity),
    altitude: state.position.y,
    gForce: gForceOf(state.acceleration, config.gravity),
    rollDeg: roll,
    pitchDeg: pitch,
    motorRpm,
    lap: race.completedLaps,
    gate: race.nextGate,
    gateCount,
    lapTime: race.started ? state.time - race.lapStart : 0,
    lastLap: race.lastLap,
    bestLap: race.bestLap,
    camera: view.camera,
    message,
  };
}
