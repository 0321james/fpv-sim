import type { AxisGains } from '../types'

export interface AxisTorqueInput {
  /** rad/s, setpoint - gyro. */
  error: number
  /** rad/s. */
  setpoint: number
  /** rad/s measured. */
  gyro: number
  prevGyro: number
  /** Previous filtered derivative, rad/s². */
  dGyro: number
  /** N·m. See QuadState.iTerm. */
  iTerm: number
  dt: number
  gains: AxisGains
  cutoffHz: number
  allowIntegrate: boolean
}

export interface AxisTorqueOutput {
  /** N·m. */
  torque: number
  iTerm: number
  dGyro: number
  prevGyro: number
}

/**
 * One-axis rate PID. Derivative is taken on the measured gyro, not on error.
 * No hidden state: the caller passes and stores iTerm, dGyro, and prevGyro.
 *
 * iTerm is stored in newton-metres. ki (N·m per rad of integrated rate error)
 * is applied once, while accumulating. The output uses iTerm itself, not ki*iTerm.
 * iLimit is N·m, so clamping iTerm clamps the I contribution directly.
 */
export function axisTorque(input: AxisTorqueInput): AxisTorqueOutput {
  const dt = input.dt
  const rawD = dt > 1e-9 ? (input.gyro - input.prevGyro) / dt : 0
  const rc = 1 / (2 * Math.PI * Math.max(1e-6, input.cutoffHz))
  const alpha = dt > 0 ? dt / (dt + rc) : 1
  const dGyro = input.dGyro + alpha * (rawD - input.dGyro)
  const prevGyro = input.gyro

  let iTerm = input.iTerm
  if (input.allowIntegrate && dt > 0) {
    iTerm = iTerm + input.gains.ki * input.error * dt
  }
  const limit = input.gains.iLimit
  if (iTerm > limit) iTerm = limit
  if (iTerm < -limit) iTerm = -limit

  const torque =
    input.gains.kp * input.error +
    iTerm -
    input.gains.kd * dGyro +
    input.gains.ff * input.setpoint

  return { torque, iTerm, dGyro, prevGyro }
}
