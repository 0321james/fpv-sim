import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/physics/constants';
import { createInitialState } from '../src/physics/quad';
import { stepSimulation } from '../src/sim/step';

function allFinite(...numbers: number[]): boolean {
  for (const value of numbers) {
    if (!Number.isFinite(value)) return false;
  }
  return true;
}

describe('battery', () => {
  it('full throttle for 10s draws a bounded charge and sags', { timeout: 60000 }, () => {
    const config = defaultConfig();
    const state = createInitialState({ x: 0, y: 10, z: 0 });
    state.armed = true;
    const sticks = { throttle: 1, roll: 0, pitch: 0, yaw: 0 };

    for (let step = 0; step < 10000; step += 1) {
      stepSimulation(state, sticks, true, 0.001, config);
    }

    const diag = `mahUsed=${state.mahUsed} batteryVoltage=${state.batteryVoltage}`;
    expect(state.mahUsed, diag).toBeGreaterThan(80);
    expect(state.mahUsed, diag).toBeLessThan(500);
    expect(state.batteryVoltage, diag).toBeLessThan(config.quad.vStart);
    expect(allFinite(state.mahUsed, state.batteryVoltage), diag).toBe(true);
  });
});