import { describe, expect, it } from 'vitest';
import {
  attitudeDegrees,
  bodyForward,
  integrateQuaternion,
  quatIdentity,
} from '../src/physics/math';

describe('quaternion integration', () => {
  it('ω=(1,0,0) dt=0.1 pitches between 4 and 8 degrees with |roll| < 1', () => {
    const q = integrateQuaternion(quatIdentity(), { x: 1, y: 0, z: 0 }, 0.1);
    const attitude = attitudeDegrees(q);
    expect(attitude.pitch).toBeGreaterThan(4);
    expect(attitude.pitch).toBeLessThan(8);
    expect(Math.abs(attitude.roll)).toBeLessThan(1);
  });

  it('ω=(0,1,0) dt=0.1 points body forward toward -X', () => {
    const q = integrateQuaternion(quatIdentity(), { x: 0, y: 1, z: 0 }, 0.1);
    expect(bodyForward(q).x).toBeLessThan(-0.05);
  });

  it('ω=(0,0,-1) dt=0.1 rolls more than 4 degrees', () => {
    const q = integrateQuaternion(quatIdentity(), { x: 0, y: 0, z: -1 }, 0.1);
    expect(attitudeDegrees(q).roll).toBeGreaterThan(4);
  });
});
