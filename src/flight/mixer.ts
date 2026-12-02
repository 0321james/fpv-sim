import { MOTOR_POS, MOTOR_SPIN } from '../physics/constants'
import { clamp } from '../physics/math'
import type { SimConfig, Vec3 } from '../types'

/** Below this, an arm or yaw column cannot be inverted. Drop that demand. */
const SINGULAR = 1e-9

/**
 * Motor thrusts in newtons, order FR, RR, RL, FL.
 *
 * Solves M * [T0, T1, T2, T3]^T = [Tsum, τx, τy, τz]^T for the locked X:
 *   Tsum: 1, 1, 1, 1
 *   τx:   -z_i          (positive τx is nose up)
 *   τy:   -spin_i * (torqueCoeff / thrustCoeff)
 *   τz:   x_i           (positive τz is right wing up)
 *
 * Closed form with a = MOTOR_POS[0].x and c = torqueCoeff / thrustCoeff:
 *   FR = (T + tx/a + ty/c + tz/a) / 4
 *   RR = (T - tx/a - ty/c + tz/a) / 4
 *   RL = (T - tx/a + ty/c - tz/a) / 4
 *   FL = (T + tx/a - ty/c - tz/a) / 4
 * A near-zero c drops the ty terms. A near-zero a drops the tx and tz terms.
 * Airmode then shifts, and maps the thrust span onto [0, maxThrust] if the set still leaves that window.
 */
export function allocateThrust(
  config: SimConfig,
  totalThrust: number,
  torque: Vec3,
): [number, number, number, number] {
  return desaturate(solveAllocation(config, totalThrust, torque), config.quad.maxThrust)
}

function solveAllocation(
  config: SimConfig,
  totalThrust: number,
  torque: Vec3,
): [number, number, number, number] {
  const arm = MOTOR_POS[0].x
  const ratio = config.quad.torqueCoeff / config.quad.thrustCoeff
  const c = Number.isFinite(ratio) ? ratio : 0
  const useArm = Number.isFinite(arm) && Math.abs(arm) > SINGULAR
  const useYaw = Math.abs(c) > SINGULAR
  const tx = useArm ? torque.x / arm : 0
  const tz = useArm ? torque.z / arm : 0
  const ty = useYaw ? torque.y / c : 0

  const motor = (index: 0 | 1 | 2 | 3): number => {
    // Signs are the normalized columns of M: -z/a, -spin, x/a.
    let mix = totalThrust
    if (useArm) {
      mix += (-MOTOR_POS[index].z / arm) * tx
      mix += (MOTOR_POS[index].x / arm) * tz
    }
    if (useYaw) mix += -MOTOR_SPIN[index] * ty
    return mix / 4
  }

  return [motor(0), motor(1), motor(2), motor(3)]
}

/**
 * Keep every motor inside [0, max] while spending authority on torque first.
 * 1. Shift up by -min if any motor is negative (preserves torque).
 * 2. Shift down by (peak - max) if any motor is above max.
 * 3. If the window is still too small, map [min, max] onto [0, max]
 *    so the lowest motor is 0 and the highest is max.
 */
function desaturate(
  thrusts: readonly [number, number, number, number],
  max: number,
): [number, number, number, number] {
  const v = [thrusts[0], thrusts[1], thrusts[2], thrusts[3]]

  let min = v[0]
  for (let i = 1; i < 4; i++) if (v[i] < min) min = v[i]
  if (min < 0) {
    const shift = -min
    for (let i = 0; i < 4; i++) v[i] += shift
  }

  let peak = v[0]
  for (let i = 1; i < 4; i++) if (v[i] > peak) peak = v[i]
  if (peak > max) {
    const shift = peak - max
    for (let i = 0; i < 4; i++) v[i] -= shift
  }

  let outside = false
  for (let i = 0; i < 4; i++) {
    if (v[i] < 0 || v[i] > max) outside = true
  }
  if (!outside) return [v[0], v[1], v[2], v[3]]

  let lo = v[0]
  let hi = v[0]
  for (let i = 1; i < 4; i++) {
    if (v[i] < lo) lo = v[i]
    if (v[i] > hi) hi = v[i]
  }
  const span = hi - lo
  if (span <= SINGULAR || max <= 0) {
    const flat = clamp(v[0], 0, max)
    return [flat, flat, flat, flat]
  }

  const k = max / span
  return [
    clamp((v[0] - lo) * k, 0, max),
    clamp((v[1] - lo) * k, 0, max),
    clamp((v[2] - lo) * k, 0, max),
    clamp((v[3] - lo) * k, 0, max),
  ]
}
