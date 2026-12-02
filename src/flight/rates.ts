import type { AxisRates } from '../types'

/**
 * Classic Betaflight cubic expo.
 * `command = stick * (|stick|² * expo + (1 - expo))`.
 * Full-stick endpoints stay at ±1 for any expo.
 */
export function applyExpo(stick: number, expo: number): number {
  const command = stick * (Math.abs(stick) ** 2 * expo + (1 - expo))
  return command
}

/**
 * Classic Betaflight rate curve. Returns degrees per second.
 * rcRate above 2 picks up the legacy 14.54 increment.
 * Super rate boosts the curve as `1 / max(0.01, 1 - |command| * superRate)`.
 */
export function betaflightRateDeg(
  stick: number,
  rcRate: number,
  superRate: number,
  expo: number,
): number {
  const command = applyExpo(stick, expo)
  let rate = rcRate
  if (rate > 2) rate += (rate - 2) * 14.54
  let angleRate = 200 * rate * command
  if (superRate !== 0) {
    angleRate *= 1 / Math.max(0.01, 1 - Math.abs(command) * superRate)
  }
  return angleRate
}

/** Stick deflection to a rate setpoint, radians per second. */
export function stickToRateRad(stick: number, axis: AxisRates): number {
  return betaflightRateDeg(stick, axis.rcRate, axis.superRate, axis.expo) * (Math.PI / 180)
}
