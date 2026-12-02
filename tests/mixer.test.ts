import { describe, expect, it } from 'vitest';
import { defaultConfig, equilibriumHoverThrottle } from '../src/physics/constants';
import { allocateThrust } from '../src/flight/mixer';

describe('allocateThrust', () => {
  it('torque x=0.3 loads FR+FL more than RR+RL', () => {
    const config = defaultConfig();
    const hoverStick = equilibriumHoverThrottle(config);
    const total = hoverStick * 4 * config.quad.maxThrust;
    const maxThrust = config.quad.maxThrust;
    const [fr, rr, rl, fl] = allocateThrust(config, total, { x: 0.3, y: 0, z: 0 });
    const diag = `FR=${fr} RR=${rr} RL=${rl} FL=${fl} total=${total} maxThrust=${maxThrust}`;
    expect(fr + fl, diag).toBeGreaterThan(rr + rl);
    for (const thrust of [fr, rr, rl, fl]) {
      expect(thrust, diag).toBeGreaterThanOrEqual(0);
      expect(thrust, diag).toBeLessThanOrEqual(maxThrust);
    }
  });

  it('torque z=-0.3 loads RL+FL more than FR+RR', () => {
    const config = defaultConfig();
    const hoverStick = equilibriumHoverThrottle(config);
    const total = hoverStick * 4 * config.quad.maxThrust;
    const maxThrust = config.quad.maxThrust;
    const [fr, rr, rl, fl] = allocateThrust(config, total, { x: 0, y: 0, z: -0.3 });
    const diag = `FR=${fr} RR=${rr} RL=${rl} FL=${fl} total=${total} maxThrust=${maxThrust}`;
    expect(rl + fl, diag).toBeGreaterThan(fr + rr);
    for (const thrust of [fr, rr, rl, fl]) {
      expect(thrust, diag).toBeGreaterThanOrEqual(0);
      expect(thrust, diag).toBeLessThanOrEqual(maxThrust);
    }
  });
});
