import type { Obstacle, QuadState } from "../types";
import { CITY_OBSTACLES, SITE_OBSTACLES, insideCity } from "./city";
import { OBSTACLES } from "./track";

const QUAD_RADIUS = 0.26;
const CRASH_INWARD_SPEED = 6;
const AXIS_EPSILON = 1e-8;

function finite(value: number): boolean {
  return Number.isFinite(value);
}

/** Drop the inward XZ component. Crash only when inward speed is strictly above 6. */
function respond(state: QuadState, nx: number, nz: number): void {
  const vn = state.velocity.x * nx + state.velocity.z * nz;
  if (-vn > CRASH_INWARD_SPEED) {
    state.crashed = true;
    state.armed = false;
  }
  if (vn < 0) {
    state.velocity.x -= vn * nx;
    state.velocity.z -= vn * nz;
  }
}

function resolveCylinder(state: QuadState, obs: Extract<Obstacle, { kind: "cylinder" }>): void {
  if (!(state.position.y < obs.height)) return;
  if (!finite(obs.x) || !finite(obs.z) || !finite(obs.radius) || !finite(obs.height)) return;

  const dx = state.position.x - obs.x;
  const dz = state.position.z - obs.z;
  const dist = Math.hypot(dx, dz);
  const limit = obs.radius + QUAD_RADIUS;
  if (!(dist < limit)) return;

  let nx = 1;
  let nz = 0;
  if (dist > AXIS_EPSILON) {
    nx = dx / dist;
    nz = dz / dist;
  }

  const nextX = obs.x + nx * limit;
  const nextZ = obs.z + nz * limit;
  if (!finite(nextX) || !finite(nextZ)) return;
  state.position.x = nextX;
  state.position.z = nextZ;
  respond(state, nx, nz);
}

function inVerticalRange(y: number, minY: number | undefined, height: number): boolean {
  if (!(y < height)) return false;
  if (minY !== undefined && y < minY) return false;
  return true;
}

function resolveAabb(state: QuadState, obs: Extract<Obstacle, { kind: "aabb" }>): void {
  if (!inVerticalRange(state.position.y, obs.minY, obs.height)) return;
  if (
    !finite(obs.minX) ||
    !finite(obs.maxX) ||
    !finite(obs.minZ) ||
    !finite(obs.maxZ) ||
    !finite(obs.height)
  ) {
    return;
  }

  const px = state.position.x;
  const pz = state.position.z;
  const closestX = Math.min(obs.maxX, Math.max(obs.minX, px));
  const closestZ = Math.min(obs.maxZ, Math.max(obs.minZ, pz));
  const dx = px - closestX;
  const dz = pz - closestZ;
  const dist = Math.hypot(dx, dz);

  let nx = 0;
  let nz = 0;
  let push = 0;

  if (dist === 0) {
    const dNegX = px - obs.minX;
    const dPosX = obs.maxX - px;
    const dNegZ = pz - obs.minZ;
    const dPosZ = obs.maxZ - pz;
    let best = dNegX;
    nx = -1;
    nz = 0;
    if (dPosX < best) {
      best = dPosX;
      nx = 1;
      nz = 0;
    }
    if (dNegZ < best) {
      best = dNegZ;
      nx = 0;
      nz = -1;
    }
    if (dPosZ < best) {
      best = dPosZ;
      nx = 0;
      nz = 1;
    }
    push = best + QUAD_RADIUS;
  } else if (dist < QUAD_RADIUS) {
    nx = dx / dist;
    nz = dz / dist;
    push = QUAD_RADIUS - dist;
  } else {
    return;
  }

  const nextX = px + nx * push;
  const nextZ = pz + nz * push;
  if (!finite(nextX) || !finite(nextZ) || !finite(nx) || !finite(nz)) return;
  state.position.x = nextX;
  state.position.z = nextZ;
  respond(state, nx, nz);
}

/** One XZ pass. Does not touch Y or the ground plane. */
export function resolveObstacles(state: QuadState): void {
  const position = state.position;
  const velocity = state.velocity;
  if (!finite(position.x) || !finite(position.y) || !finite(position.z)) return;
  if (!finite(velocity.x) || !finite(velocity.y) || !finite(velocity.z)) return;

  for (let i = 0; i < OBSTACLES.length; i += 1) {
    const obstacle = OBSTACLES[i];
    if (obstacle.kind === "cylinder") {
      if (insideCity(obstacle.x, obstacle.z)) continue;
      resolveCylinder(state, obstacle);
    } else {
      const cx = (obstacle.minX + obstacle.maxX) * 0.5;
      const cz = (obstacle.minZ + obstacle.maxZ) * 0.5;
      if (insideCity(cx, cz)) continue;
      resolveAabb(state, obstacle);
    }
  }
  const solids = CITY_OBSTACLES.concat(SITE_OBSTACLES);
  for (let i = 0; i < solids.length; i += 1) {
    const obstacle = solids[i];
    if (obstacle.kind === "cylinder") resolveCylinder(state, obstacle);
    else resolveAabb(state, obstacle);
  }
}
