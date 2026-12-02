import type { Sticks } from '../types';

const DEADZONE = 0.1;
const DEADZONE_SCALE = 0.9;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readAxis(axes: number[], index: number): number {
  if (!Array.isArray(axes) || index >= axes.length) return 0;
  const value = axes[index];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function deadzone(value: number): number {
  const magnitude = Math.abs(value);
  if (magnitude < DEADZONE) return 0;
  const scaled = Math.sign(value) * ((magnitude - DEADZONE) / DEADZONE_SCALE);
  return clamp(scaled, -1, 1);
}

export function mapGamepadAxes(axes: number[]): Sticks {
  const yaw = deadzone(readAxis(axes, 0));
  const roll = deadzone(readAxis(axes, 2));
  // Forward stick is axis -1, which is nose-down.
  const pitch = deadzone(readAxis(axes, 3));
  const throttle = clamp((-readAxis(axes, 1) + 1) / 2, 0, 1);
  return { throttle, roll, pitch, yaw };
}
