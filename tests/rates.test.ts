import { describe, expect, it } from 'vitest';
import { betaflightRateDeg } from '../src/flight/rates';

describe('betaflightRateDeg', () => {
  it('betaflightRateDeg(1, 1, 0, 0) is 200 deg/s', () => {
    expect(betaflightRateDeg(1, 1, 0, 0)).toBeCloseTo(200, 6);
  });

  it('betaflightRateDeg(1, 1, 0.7, 0) is 200/0.3 deg/s', () => {
    expect(betaflightRateDeg(1, 1, 0.7, 0)).toBeCloseTo(200 / 0.3, 4);
  });

  it('betaflightRateDeg(-0.5, 1, 0, 0) is -100 deg/s', () => {
    expect(betaflightRateDeg(-0.5, 1, 0, 0)).toBeCloseTo(-100, 6);
  });

  it('expo does not change the full-stick endpoint', () => {
    expect(betaflightRateDeg(1, 1, 0, 0.7)).toBeCloseTo(betaflightRateDeg(1, 1, 0, 0), 6);
    expect(betaflightRateDeg(1, 1, 0.7, 0.4)).toBeCloseTo(betaflightRateDeg(1, 1, 0.7, 0), 6);
  });
});
