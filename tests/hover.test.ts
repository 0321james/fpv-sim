import { describe, expect, it } from 'vitest';
import { attitudeDegrees } from '../src/physics/math';
import { defaultConfig, equilibriumHoverThrottle } from '../src/physics/constants';
import { createInitialState } from '../src/physics/quad';
import { stepSimulation } from '../src/sim/step';

function allFinite(...numbers: number[]): boolean {
  for (const value of numbers) {
    if (!Number.isFinite(value)) return false;
  }
  return true;
}

describe('hover', () => {
  it('holds near the spawn height on equilibrium throttle', () => {
    const config = defaultConfig();
    const state = createInitialState({ x: 0, y: 3, z: 0 });
    state.armed = true;
    const sticks = {
      throttle: equilibriumHoverThrottle(config),
      roll: 0,
      pitch: 0,
      yaw: 0,
    };

    for (let step = 0; step < 4000; step += 1) {
      stepSimulation(state, sticks, true, 0.001, config);
    }

    const attitude = attitudeDegrees(state.orientation);
    const y = state.position.y;
    const x = state.position.x;
    const z = state.position.z;
    const diag =
      `y=${y} x=${x} z=${z} roll=${attitude.roll} pitch=${attitude.pitch} ` +
      `crashed=${state.crashed} batteryVoltage=${state.batteryVoltage}`;

    expect(state.crashed, diag).toBe(false);
    expect(Math.abs(y - 3), diag).toBeLessThan(1.2);
    expect(Math.abs(x), diag).toBeLessThan(1.5);
    expect(Math.abs(z), diag).toBeLessThan(1.5);
    expect(Math.abs(attitude.roll), diag).toBeLessThan(15);
    expect(Math.abs(attitude.pitch), diag).toBeLessThan(15);
    expect(
      allFinite(y, x, z, attitude.roll, attitude.pitch, state.batteryVoltage),
      diag,
    ).toBe(true);
  });
});
