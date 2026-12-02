import type { AxisGains, QuadState, SimConfig, Sticks } from '../types'
import { attitudeDegrees, clamp } from '../physics/math'
import { axisTorque } from './pid'
import { stickToRateRad } from './rates'
import { allocateThrust } from './mixer'

/**
 * True when the previous mix pinned every motor high or every motor low.
 * Keyed by state identity so QuadState stays free of extra fields.
 * The first call for a state integrates.
 */
const previousHardSaturation = new WeakMap<QuadState, boolean>()

/**
 * Body-rate PID and X mixer. Returns motor PWM in [0, 1], order FR, RR, RL, FL.
 * Mutates only state.iTerm, state.prevGyro, and state.dGyro.
 */
export function controlMotors(
  state: QuadState,
  sticks: Sticks,
  acro: boolean,
  dt: number,
  config: SimConfig,
): [number, number, number, number] {
  const step = Number.isFinite(dt) ? dt : 0

  if (!state.armed || state.crashed) {
    if (step > 0) {
      const factor = Math.exp(-step * 8)
      decay(state.iTerm, factor)
      decay(state.dGyro, factor)
    }
    // Fresh gyro sample so the next armed frame does not spike D.
    state.prevGyro.x = state.angularVelocity.x
    state.prevGyro.y = state.angularVelocity.y
    state.prevGyro.z = state.angularVelocity.z
    return [0, 0, 0, 0]
  }

  // Body signs: +ωx nose up, +ωy nose left, +ωz right wing up.
  // Stick signs: pitch + nose up, yaw + nose right, roll + right wing down.
  let setpointX = stickToRateRad(sticks.pitch, config.rates.pitch)
  let setpointY = -stickToRateRad(sticks.yaw, config.rates.yaw)
  let setpointZ = -stickToRateRad(sticks.roll, config.rates.roll)

  if (!acro) {
    const att = attitudeDegrees(state.orientation)
    const pitchRad = (att.pitch * Math.PI) / 180
    const rollRad = (att.roll * Math.PI) / 180
    const angleLimit = config.pid.angleLimitRad
    const angleKp = config.pid.angleKp
    // Full-stick Betaflight rate is the clamp. Pitch/roll super 0.7 is 200/0.3 deg/s.
    const maxRatePitch = Math.abs(stickToRateRad(1, config.rates.pitch))
    const maxRateRoll = Math.abs(stickToRateRad(1, config.rates.roll))

    const pitchError = sticks.pitch * angleLimit - pitchRad
    setpointX = clamp(angleKp * pitchError, -maxRatePitch, maxRatePitch)

    // attitude roll is already right-wing-down. Body +Z is right-wing-up, so negate.
    const rollError = sticks.roll * angleLimit - rollRad
    setpointZ = -clamp(angleKp * rollError, -maxRateRoll, maxRateRoll)
  }

  const allowIntegrate = previousHardSaturation.get(state) !== true
  const cutoffHz = config.pid.dCutoffHz
  const torqueX = runAxis(state, 'x', setpointX, config.pid.pitch, step, cutoffHz, allowIntegrate)
  const torqueY = runAxis(state, 'y', setpointY, config.pid.yaw, step, cutoffHz, allowIntegrate)
  const torqueZ = runAxis(state, 'z', setpointZ, config.pid.roll, step, cutoffHz, allowIntegrate)

  // Throttle is a fraction of maxThrust. Hover (~0.138) commands mass*g newtons total.
  const totalThrust = sticks.throttle * 4 * config.quad.maxThrust
  const thrusts = allocateThrust(config, totalThrust, { x: torqueX, y: torqueY, z: torqueZ })

  const battery = state.batteryVoltage
  const voltage = Number.isFinite(battery) && battery > 0 ? battery : config.quad.vStart
  const denom = (config.quad.kv * voltage * 2 * Math.PI) / 60
  const pwm: [number, number, number, number] = [
    thrustToPwm(thrusts[0], config.quad.thrustCoeff, denom),
    thrustToPwm(thrusts[1], config.quad.thrustCoeff, denom),
    thrustToPwm(thrusts[2], config.quad.thrustCoeff, denom),
    thrustToPwm(thrusts[3], config.quad.thrustCoeff, denom),
  ]

  const hardHigh = pwm[0] >= 0.999 && pwm[1] >= 0.999 && pwm[2] >= 0.999 && pwm[3] >= 0.999
  const hardLow = pwm[0] <= 0.001 && pwm[1] <= 0.001 && pwm[2] <= 0.001 && pwm[3] <= 0.001
  previousHardSaturation.set(state, hardHigh || hardLow)

  return pwm
}

function decay(v: { x: number; y: number; z: number }, factor: number): void {
  v.x *= factor
  v.y *= factor
  v.z *= factor
}

function runAxis(
  state: QuadState,
  axis: 'x' | 'y' | 'z',
  setpoint: number,
  gains: AxisGains,
  dt: number,
  cutoffHz: number,
  allowIntegrate: boolean,
): number {
  const gyro = state.angularVelocity[axis]
  const out = axisTorque({
    error: setpoint - gyro,
    setpoint,
    gyro,
    prevGyro: state.prevGyro[axis],
    dGyro: state.dGyro[axis],
    iTerm: state.iTerm[axis],
    dt,
    gains,
    cutoffHz,
    allowIntegrate,
  })
  state.iTerm[axis] = out.iTerm
  state.dGyro[axis] = out.dGyro
  state.prevGyro[axis] = out.prevGyro
  return out.torque
}

function thrustToPwm(thrust: number, thrustCoeff: number, denom: number): number {
  if (!Number.isFinite(denom) || denom === 0) return 0
  const omega = Math.sqrt(Math.max(0, thrust / thrustCoeff))
  const raw = omega / denom
  if (!Number.isFinite(raw)) return raw > 0 ? 1 : 0
  return clamp(raw, 0, 1)
}
