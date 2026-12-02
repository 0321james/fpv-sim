import { describe, expect, it } from 'vitest';
import type { QuadState, Vec3 } from '../src/types';
import { resolveObstacles } from '../src/world/collision';
import { OBSTACLES } from '../src/world/track';

const QUAD_RADIUS = 0.26;

function makeQuad(position: Vec3, velocity: Vec3): QuadState {
  return {
    position,
    velocity,
    orientation: { w: 1, x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    motorOmega: [0, 0, 0, 0],
    batteryOcv: 24.6,
    batteryVoltage: 24.6,
    mahUsed: 0,
    armed: true,
    crashed: false,
    time: 0,
    iTerm: { x: 0, y: 0, z: 0 },
    prevGyro: { x: 0, y: 0, z: 0 },
    dGyro: { x: 0, y: 0, z: 0 },
    acceleration: { x: 0, y: 0, z: 0 },
  };
}

function treeCylinder(): { x: number; z: number; radius: number; height: number } {
  const tree = OBSTACLES.find(
    (obstacle) => obstacle.kind === 'cylinder' && obstacle.radius >= 0.4,
  );
  expect(tree).toBeDefined();
  if (tree === undefined || tree.kind !== 'cylinder') {
    throw new Error('expected a tree cylinder with radius >= 0.4');
  }
  return tree;
}

function horizontalDistance(position: Vec3, tree: { x: number; z: number }): number {
  return Math.hypot(position.x - tree.x, position.z - tree.z);
}

function expectFiniteMotion(state: QuadState): void {
  expect(Number.isFinite(state.position.x)).toBe(true);
  expect(Number.isFinite(state.position.y)).toBe(true);
  expect(Number.isFinite(state.position.z)).toBe(true);
  expect(Number.isFinite(state.velocity.x)).toBe(true);
  expect(Number.isFinite(state.velocity.y)).toBe(true);
  expect(Number.isFinite(state.velocity.z)).toBe(true);
}

describe('resolveObstacles', () => {
  it('pushes a quad out of a tree and crashes when inward speed is above 6', () => {
    const tree = treeCylinder();
    expect(tree.height).toBeGreaterThan(1);
    const limit = tree.radius + QUAD_RADIUS;
    const state = makeQuad(
      { x: tree.x + (limit - 0.05), y: 1, z: tree.z },
      { x: -7, y: 0, z: 0 },
    );

    resolveObstacles(state);

    expect(horizontalDistance(state.position, tree)).toBeGreaterThanOrEqual(limit - 1e-4);
    expect(state.crashed).toBe(true);
    expect(state.armed).toBe(false);
    expectFiniteMotion(state);
  });

  it('does not crash when inward speed is exactly 6', () => {
    const tree = treeCylinder();
    const limit = tree.radius + QUAD_RADIUS;
    const state = makeQuad(
      { x: tree.x + (limit - 0.05), y: 1, z: tree.z },
      { x: -6, y: 0, z: 0 },
    );

    resolveObstacles(state);

    expect(state.crashed).toBe(false);
  });

  it('pushes a quad off the tree axis without NaN when velocity is zero', () => {
    const tree = treeCylinder();
    const limit = tree.radius + QUAD_RADIUS;
    const state = makeQuad({ x: tree.x, y: 1, z: tree.z }, { x: 0, y: 0, z: 0 });

    resolveObstacles(state);

    expectFiniteMotion(state);
    expect(Number.isNaN(state.position.x)).toBe(false);
    expect(Number.isNaN(state.position.z)).toBe(false);
    expect(horizontalDistance(state.position, tree)).toBeGreaterThanOrEqual(limit - 1e-4);
    expect(state.crashed).toBe(false);
  });
});
