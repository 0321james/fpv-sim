import type { Sticks } from '../types';

const THROTTLE_RATE = 0.55;
const SLEW_PER_SECOND = 8;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function stepSeconds(dt: number): number {
  return Number.isFinite(dt) && dt >= 0 ? dt : 0;
}

function axisTarget(held: ReadonlySet<string>, negative: string, positive: string): number {
  const negativeHeld = held.has(negative);
  const positiveHeld = held.has(positive);
  if (negativeHeld === positiveHeld) return 0;
  return positiveHeld ? 1 : -1;
}

function slew(current: number, target: number, dt: number): number {
  const gap = target - current;
  const maxStep = SLEW_PER_SECOND * dt;
  if (Math.abs(gap) <= maxStep) return target;
  return current + Math.sign(gap) * maxStep;
}

export function reduceKeyboard(prev: Sticks, held: ReadonlySet<string>, dt: number): Sticks {
  const step = stepSeconds(dt);
  let throttleDelta = 0;
  if (held.has('KeyW')) throttleDelta += THROTTLE_RATE * step;
  if (held.has('KeyS')) throttleDelta -= THROTTLE_RATE * step;

  return {
    throttle: clamp(prev.throttle + throttleDelta, 0, 1),
    roll: slew(prev.roll, axisTarget(held, 'ArrowLeft', 'ArrowRight'), step),
    // ArrowUp is nose-down, so the pitch target is -1.
    pitch: slew(prev.pitch, axisTarget(held, 'ArrowUp', 'ArrowDown'), step),
    yaw: slew(prev.yaw, axisTarget(held, 'KeyA', 'KeyD'), step),
  };
}
