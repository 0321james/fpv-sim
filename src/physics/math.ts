import type { Quat, Vec3 } from "../types";

/** Length below which a vector or quaternion is treated as zero. */
const TINY = 1e-12;

const RAD_TO_DEG = 180 / Math.PI;

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

/** Right-handed cross product. */
export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function length(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function cloneVec(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

export function clamp(x: number, min: number, max: number): number {
  if (x < min) return min;
  if (x > max) return max;
  return x;
}

export function quatIdentity(): Quat {
  return { w: 1, x: 0, y: 0, z: 0 };
}

export function quatNormalize(q: Quat): Quat {
  const n = Math.hypot(q.w, q.x, q.y, q.z);
  if (n < TINY) return quatIdentity();
  return { w: q.w / n, x: q.x / n, y: q.y / n, z: q.z / n };
}

/** Hamilton product a ⊗ b. Apply a, then b. */
export function quatMul(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

function quatConjugate(q: Quat): Quat {
  return { w: q.w, x: -q.x, y: -q.y, z: -q.z };
}

/** Unit axis, half-angle. A near-zero axis yields identity. */
export function quatFromAxisAngle(axis: Vec3, angleRad: number): Quat {
  const mag = length(axis);
  if (mag < TINY) return quatIdentity();
  const half = angleRad * 0.5;
  const s = Math.sin(half) / mag;
  return {
    w: Math.cos(half),
    x: axis.x * s,
    y: axis.y * s,
    z: axis.z * s,
  };
}

/**
 * Exponential map of qDot = 0.5 * q ⊗ Ω.
 * Body rates right-multiply: q rotates body into world, so q ← q ⊗ dq.
 */
export function integrateQuaternion(q: Quat, omegaBody: Vec3, dt: number): Quat {
  const mag = length(omegaBody);
  if (mag < TINY || dt === 0) return quatNormalize(q);
  const half = 0.5 * mag * dt;
  const s = Math.sin(half) / mag;
  const dq: Quat = {
    w: Math.cos(half),
    x: omegaBody.x * s,
    y: omegaBody.y * s,
    z: omegaBody.z * s,
  };
  return quatNormalize(quatMul(q, dq));
}

/** Rotate a body vector into world: q ⊗ (0, v) ⊗ q*. q is assumed unit. */
export function rotateBodyToWorld(q: Quat, v: Vec3): Vec3 {
  const p: Quat = { w: 0, x: v.x, y: v.y, z: v.z };
  const r = quatMul(quatMul(q, p), quatConjugate(q));
  return { x: r.x, y: r.y, z: r.z };
}

/** Rotate a world vector into body: q* ⊗ (0, v) ⊗ q. q is assumed unit. */
export function rotateWorldToBody(q: Quat, v: Vec3): Vec3 {
  const p: Quat = { w: 0, x: v.x, y: v.y, z: v.z };
  const r = quatMul(quatMul(quatConjugate(q), p), q);
  return { x: r.x, y: r.y, z: r.z };
}

/** Body +X, +Y, +Z expressed in world. Identity is right, up, back. */
export function bodyAxes(q: Quat): { right: Vec3; up: Vec3; back: Vec3 } {
  return {
    right: rotateBodyToWorld(q, { x: 1, y: 0, z: 0 }),
    up: rotateBodyToWorld(q, { x: 0, y: 1, z: 0 }),
    back: rotateBodyToWorld(q, { x: 0, y: 0, z: 1 }),
  };
}

/** Body −Z in world. Identity is (0, 0, −1). */
export function bodyForward(q: Quat): Vec3 {
  return scale(rotateBodyToWorld(q, { x: 0, y: 0, z: 1 }), -1);
}

/**
 * Roll is right-wing-down positive. Pitch is nose-up positive. Degrees.
 */
export function attitudeDegrees(q: Quat): { roll: number; pitch: number } {
  const { right, up, back } = bodyAxes(q);
  const forward = scale(back, -1);
  return {
    roll: Math.atan2(-right.y, up.y) * RAD_TO_DEG,
    pitch: Math.atan2(forward.y, Math.hypot(forward.x, forward.z)) * RAD_TO_DEG,
  };
}
