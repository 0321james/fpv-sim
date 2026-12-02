import { describe, expect, it } from 'vitest';
import type { QuadState } from '../src/types';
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

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function numericFields(state: QuadState): Array<[string, number]> {
  return [
    ['position.x', state.position.x],
    ['position.y', state.position.y],
    ['position.z', state.position.z],
    ['velocity.x', state.velocity.x],
    ['velocity.y', state.velocity.y],
    ['velocity.z', state.velocity.z],
    ['orientation.w', state.orientation.w],
    ['orientation.x', state.orientation.x],
    ['orientation.y', state.orientation.y],
    ['orientation.z', state.orientation.z],
    ['angularVelocity.x', state.angularVelocity.x],
    ['angularVelocity.y', state.angularVelocity.y],
    ['angularVelocity.z', state.angularVelocity.z],
    ['motorOmega[0]', state.motorOmega[0]],
    ['motorOmega[1]', state.motorOmega[1]],
    ['motorOmega[2]', state.motorOmega[2]],
    ['motorOmega[3]', state.motorOmega[3]],
    ['batteryOcv', state.batteryOcv],
    ['batteryVoltage', state.batteryVoltage],
    ['mahUsed', state.mahUsed],
    ['time', state.time],
    ['iTerm.x', state.iTerm.x],
    ['iTerm.y', state.iTerm.y],
    ['iTerm.z', state.iTerm.z],
    ['prevGyro.x', state.prevGyro.x],
    ['prevGyro.y', state.prevGyro.y],
    ['prevGyro.z', state.prevGyro.z],
    ['dGyro.x', state.dGyro.x],
    ['dGyro.y', state.dGyro.y],
    ['dGyro.z', state.dGyro.z],
    ['acceleration.x', state.acceleration.x],
    ['acceleration.y', state.acceleration.y],
    ['acceleration.z', state.acceleration.z],
  ];
}

describe('dynamics', () => {
  it('drop', () => {
    const config = defaultConfig();
    const state = createInitialState({ x: 0, y: 2, z: 0 });
    state.armed = false;
    state.crashed = false;
    const sticks = { throttle: 0, roll: 0, pitch: 0, yaw: 0 };

    for (let step = 0; step < 3000; step += 1) {
      stepSimulation(state, sticks, true, 0.001, config);
    }

    const y = state.position.y;
    const vy = state.velocity.y;
    const diag = `y=${y} velocity.y=${vy} crashed=${state.crashed}`;
    expect(allFinite(y, vy), diag).toBe(true);
    expect(y, diag).toBeLessThan(0.2);
    expect(y, diag).toBeGreaterThan(-0.01);
    expect(Math.abs(vy), diag).toBeLessThan(0.5);
    expect(state.crashed, diag).toBe(false);
  });

  it('stress', { timeout: 60000 }, () => {
    const config = defaultConfig();
    const state = createInitialState({ x: 0, y: 8, z: 0 });
    state.armed = true;
    const rnd = mulberry32(0x5eed);
    const omegaCap =
      (config.quad.kv * config.quad.vFull * 2 * Math.PI) / 60 + 1;

    for (let step = 0; step < 20000; step += 1) {
      const sticks = {
        throttle: 0.25 + 0.6 * rnd(),
        roll: rnd() * 2 - 1,
        pitch: rnd() * 2 - 1,
        yaw: rnd() * 2 - 1,
      };
      stepSimulation(state, sticks, true, 0.001, config);

      const bad = numericFields(state).filter(([, value]) => !Number.isFinite(value));
      if (bad.length > 0) {
        expect.fail(
          `step ${step} non-finite: ${bad.map(([name, value]) => `${name}=${value}`).join(', ')}`,
        );
      }
      for (let i = 0; i < 4; i += 1) {
        const omega = state.motorOmega[i];
        if (omega < 0 || omega > omegaCap) {
          expect.fail(
            `step ${step} motorOmega[${i}]=${omega} outside [0, ${omegaCap}]`,
          );
        }
      }
    }
  });

  it('flip', () => {
    const config = defaultConfig();
    const state = createInitialState({ x: 0, y: 15, z: 0 });
    state.armed = true;
    const throttle = equilibriumHoverThrottle(config);
    let maxAbsPitch = 0;

    for (let step = 0; step < 450; step += 1) {
      stepSimulation(
        state,
        { throttle, roll: 0, pitch: 1, yaw: 0 },
        true,
        0.001,
        config,
      );
      maxAbsPitch = Math.max(maxAbsPitch, Math.abs(attitudeDegrees(state.orientation).pitch));
    }
    for (let step = 0; step < 450; step += 1) {
      stepSimulation(
        state,
        { throttle, roll: 0, pitch: -1, yaw: 0 },
        true,
        0.001,
        config,
      );
      maxAbsPitch = Math.max(maxAbsPitch, Math.abs(attitudeDegrees(state.orientation).pitch));
    }

    const y = state.position.y;
    const values = numericFields(state).map(([, value]) => value);
    const diag = `max |pitch|=${maxAbsPitch} y=${y}`;
    expect(allFinite(...values), diag).toBe(true);
    expect(y, diag).toBeGreaterThan(1);
    expect(maxAbsPitch, diag).toBeGreaterThan(60);
  });
});
