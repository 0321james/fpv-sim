import type { Gate, Obstacle, RaceState, Vec3 } from "../types";
import { SKID_HEIGHT } from "../physics/constants";

/** World spawn. Skids on the ground, nose toward -Z. */
export const LAUNCH: Vec3 = { x: 0, y: SKID_HEIGHT, z: 50 };

const GATE_HEIGHT = 3;
const GATE_CENTERS: readonly Vec3[] = [
  { x: 0, y: 3.6, z: 18 },
  { x: 0, y: 5.2, z: -8 },
  { x: 26, y: 7, z: -36 },
  { x: 50, y: 8.5, z: -70 },
  { x: 34, y: 11.5, z: -104 },
  { x: -6, y: 8, z: -120 },
  { x: -46, y: 6.2, z: -98 },
  { x: -64, y: 4.6, z: -54 },
  { x: -42, y: 3.8, z: -14 },
  { x: -16, y: 3.4, z: 32 },
];

/** Incoming heading from the previous center (LAUNCH for gate 0). */
function headingYaw(from: Vec3, to: Vec3): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return Math.atan2(dx, -dz);
}

export const GATES: Gate[] = GATE_CENTERS.map((position, index) => {
  const from = index === 0 ? LAUNCH : GATE_CENTERS[index - 1];
  const width = index === 0 || index === GATE_CENTERS.length - 1 ? 5 : 4;
  return {
    position,
    yaw: headingYaw(from, position),
    width,
    height: GATE_HEIGHT,
  };
});

/** Unit forward. Yaw 0 is (0, 0, -1). */
export function gateForward(gate: Gate): Vec3 {
  const yaw = gate.yaw;
  return { x: Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
}

/** Unit right, forward × up. Yaw 0 is +X. */
export function gateRight(gate: Gate): Vec3 {
  const forward = gateForward(gate);
  return { x: -forward.z, y: 0, z: forward.x };
}

function finite(value: number): boolean {
  return Number.isFinite(value);
}

function finiteVec(v: Vec3): boolean {
  return finite(v.x) && finite(v.y) && finite(v.z);
}

/**
 * True when the segment crosses the gate plane along forward and the hit
 * lies in the opening. Backward crossings and a start on the plane are false.
 */
export function crossesGate(prev: Vec3, curr: Vec3, gate: Gate): boolean {
  if (!finiteVec(prev) || !finiteVec(curr) || !finiteVec(gate.position)) return false;
  if (!finite(gate.yaw) || !finite(gate.width) || !finite(gate.height)) return false;

  const forward = gateForward(gate);
  const right = gateRight(gate);
  const center = gate.position;
  const d0 = (prev.x - center.x) * forward.x + (prev.z - center.z) * forward.z;
  const d1 = (curr.x - center.x) * forward.x + (curr.z - center.z) * forward.z;
  if (!(d0 < 0 && d1 >= 0)) return false;

  const t = d0 / (d0 - d1);
  const hitX = prev.x + (curr.x - prev.x) * t;
  const hitY = prev.y + (curr.y - prev.y) * t;
  const hitZ = prev.z + (curr.z - prev.z) * t;
  const rightOffset = (hitX - center.x) * right.x + (hitY - center.y) * right.y + (hitZ - center.z) * right.z;
  const upOffset = hitY - center.y;
  return Math.abs(rightOffset) <= gate.width / 2 && Math.abs(upOffset) <= gate.height / 2;
}

export function initialRace(): RaceState {
  return {
    nextGate: 0,
    started: false,
    completedLaps: 0,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
  };
}

/** Advance only when the expected gate is crossed. Mutates `race`. */
export function updateRace(race: RaceState, prev: Vec3, curr: Vec3, time: number): void {
  const index = race.nextGate;
  const gate = GATES[index];
  if (gate === undefined) return;
  if (!crossesGate(prev, curr, gate)) return;

  if (index === 0 && !race.started) {
    race.started = true;
    race.lapStart = time;
    race.nextGate = 1;
    return;
  }

  if (index === 0 && race.started) {
    const lastLap = time - race.lapStart;
    race.lastLap = lastLap;
    race.bestLap = race.bestLap === 0 ? lastLap : Math.min(race.bestLap, lastLap);
    race.completedLaps += 1;
    race.lapStart = time;
    race.nextGate = 1;
    return;
  }

  race.nextGate = index + 1;
  if (race.nextGate >= GATES.length) race.nextGate = 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Segment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

function courseSegments(): Segment[] {
  const points: { x: number; z: number }[] = [{ x: LAUNCH.x, z: LAUNCH.z }];
  for (let i = 0; i < GATES.length; i += 1) {
    points.push({ x: GATES[i].position.x, z: GATES[i].position.z });
  }
  const segments: Segment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    segments.push({
      ax: points[i].x,
      az: points[i].z,
      bx: points[i + 1].x,
      bz: points[i + 1].z,
    });
  }
  const last = GATES[GATES.length - 1].position;
  const first = GATES[0].position;
  segments.push({ ax: last.x, az: last.z, bx: first.x, bz: first.z });
  return segments;
}

/** XZ distance from a point to a segment, with t clamped to [0, 1]. */
function segmentDistance(px: number, pz: number, seg: Segment): number {
  const abx = seg.bx - seg.ax;
  const abz = seg.bz - seg.az;
  const len2 = abx * abx + abz * abz;
  let t = 0;
  if (len2 > 0) {
    t = ((px - seg.ax) * abx + (pz - seg.az) * abz) / len2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const dx = px - (seg.ax + abx * t);
  const dz = pz - (seg.az + abz * t);
  return Math.hypot(dx, dz);
}

const LAUNCH_CLEAR = 8;
const GATE_CLEAR = 6;
const PATH_CLEAR = 5;
const MOUNTAIN_RADIUS = 185;
const SAMPLE_X0 = -110;
const SAMPLE_X1 = 100;
const SAMPLE_Z0 = -170;
const SAMPLE_Z1 = 110;
const ATTEMPT_BATCH = 8000;
const WIDEN_M = 10;
const TREE_COUNT = 80;
const ROCK_COUNT = 12;

function sampleRect(attempt: number): { x0: number; x1: number; z0: number; z1: number } {
  const grow = Math.floor(attempt / ATTEMPT_BATCH) * WIDEN_M;
  return {
    x0: SAMPLE_X0 - grow,
    x1: SAMPLE_X1 + grow,
    z0: SAMPLE_Z0 - grow,
    z1: SAMPLE_Z1 + grow,
  };
}

function courseRejected(x: number, z: number, segments: Segment[]): boolean {
  if (Math.hypot(x - LAUNCH.x, z - LAUNCH.z) < LAUNCH_CLEAR) return true;
  if (Math.hypot(x, z) > MOUNTAIN_RADIUS) return true;
  for (let i = 0; i < GATES.length; i += 1) {
    const center = GATES[i].position;
    if (Math.hypot(x - center.x, z - center.z) < GATE_CLEAR) return true;
  }
  for (let i = 0; i < segments.length; i += 1) {
    if (segmentDistance(x, z, segments[i]) < PATH_CLEAR) return true;
  }
  return false;
}

interface Tree {
  x: number;
  z: number;
  radius: number;
  height: number;
}

function placeTrees(rand: () => number, segments: Segment[]): Tree[] {
  const trees: Tree[] = [];
  let attempt = 0;
  while (trees.length < TREE_COUNT) {
    if (attempt >= ATTEMPT_BATCH * 20) {
      throw new Error(`placed ${trees.length} trees`);
    }
    const rect = sampleRect(attempt);
    const x = rect.x0 + rand() * (rect.x1 - rect.x0);
    const z = rect.z0 + rand() * (rect.z1 - rect.z0);
    const radius = 0.4 + rand() * (1.1 - 0.4);
    const height = 7 + rand() * (14 - 7);
    attempt += 1;
    if (courseRejected(x, z, segments)) continue;
    let crowded = false;
    for (let i = 0; i < trees.length; i += 1) {
      if (Math.hypot(x - trees[i].x, z - trees[i].z) < 2) {
        crowded = true;
        break;
      }
    }
    if (crowded) continue;
    trees.push({ x, z, radius, height });
  }
  return trees;
}

function placeRocks(rand: () => number, segments: Segment[], trees: Tree[]): Obstacle[] {
  const rocks: Obstacle[] = [];
  const centers: { x: number; z: number }[] = [];
  let attempt = 0;
  while (rocks.length < ROCK_COUNT) {
    if (attempt >= ATTEMPT_BATCH * 20) {
      throw new Error(`placed ${rocks.length} rocks`);
    }
    const rect = sampleRect(attempt);
    const x = rect.x0 + rand() * (rect.x1 - rect.x0);
    const z = rect.z0 + rand() * (rect.z1 - rect.z0);
    const footprint = 1 + rand() * (1.5 - 1);
    const height = 0.6 + rand() * (1.5 - 0.6);
    attempt += 1;
    if (courseRejected(x, z, segments)) continue;
    let crowded = false;
    for (let i = 0; i < trees.length; i += 1) {
      const dist = Math.hypot(x - trees[i].x, z - trees[i].z);
      if (dist < 2 || dist < trees[i].radius + 1) {
        crowded = true;
        break;
      }
    }
    if (crowded) continue;
    for (let i = 0; i < centers.length; i += 1) {
      if (Math.hypot(x - centers[i].x, z - centers[i].z) < 2) {
        crowded = true;
        break;
      }
    }
    if (crowded) continue;
    const half = footprint / 2;
    rocks.push({
      kind: "aabb",
      minX: x - half,
      maxX: x + half,
      minZ: z - half,
      maxZ: z + half,
      height,
    });
    centers.push({ x, z });
  }
  return rocks;
}

function buildObstacles(): Obstacle[] {
  const obstacles: Obstacle[] = [];
  for (let i = 0; i < GATES.length; i += 1) {
    const gate = GATES[i];
    const right = gateRight(gate);
    const offset = gate.width / 2 + 0.2;
    const height = gate.position.y + gate.height / 2;
    const cx = gate.position.x;
    const cz = gate.position.z;
    obstacles.push({
      kind: "cylinder",
      x: cx + right.x * offset,
      z: cz + right.z * offset,
      radius: 0.14,
      height,
    });
    obstacles.push({
      kind: "cylinder",
      x: cx - right.x * offset,
      z: cz - right.z * offset,
      radius: 0.14,
      height,
    });
  }

  const segments = courseSegments();
  const rand = mulberry32(0xf7a11);
  const trees = placeTrees(rand, segments);
  for (let i = 0; i < trees.length; i += 1) {
    const tree = trees[i];
    obstacles.push({
      kind: "cylinder",
      x: tree.x,
      z: tree.z,
      radius: tree.radius,
      height: tree.height,
    });
  }
  const rocks = placeRocks(rand, segments, trees);
  for (let i = 0; i < rocks.length; i += 1) obstacles.push(rocks[i]);
  return obstacles;
}

export const OBSTACLES: Obstacle[] = buildObstacles();
