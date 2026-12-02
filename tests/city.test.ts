import { describe, expect, it } from 'vitest';
import type { Obstacle, QuadState, Vec3 } from '../src/types';
import { CITY_OBSTACLES, CITY_SPAWN, SITE_OBSTACLES } from '../src/world/city';
import { resolveObstacles } from '../src/world/collision';

function makeQuad(position: Vec3): QuadState {
  return {
    position: { ...position },
    velocity: { x: 0, y: 0, z: 0 },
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

function podiumAtStreet(box: Obstacle): box is Extract<Obstacle, { kind: 'aabb' }> {
  return box.kind === 'aabb' && (box.minY ?? 0) < 1 && box.height > 5 && box.height < 8;
}

describe('other buildings', () => {
  it('leaves the HKU courtyard open and blocks a wing', () => {
    const court = makeQuad({ x: 166.1, y: 4, z: 91.2 });
    resolveObstacles(court);
    expect(court.position.x).toBeCloseTo(166.1, 4);
    expect(court.position.z).toBeCloseTo(91.2, 4);

    const wing = makeQuad({ x: 179, y: 4, z: 91.2 });
    resolveObstacles(wing);
    expect(Math.hypot(wing.position.x - 179, wing.position.z - 91.2)).toBeGreaterThan(0.2);
    expect(SITE_OBSTACLES.length).toBeGreaterThan(20);
  });
});

describe('walled city streets', () => {
  it('spawns in open street, not inside a podium', () => {
    const state = makeQuad(CITY_SPAWN);
    resolveObstacles(state);
    expect(state.position.x).toBeCloseTo(CITY_SPAWN.x, 5);
    expect(state.position.z).toBeCloseTo(CITY_SPAWN.z, 5);
    expect(state.crashed).toBe(false);
  });

  it('blocks the podium at street level and leaves the alley under the tower', () => {
    const podium = CITY_OBSTACLES.find(podiumAtStreet);
    expect(podium).toBeDefined();
    if (!podium || podium.kind !== 'aabb') throw new Error('missing podium');

    const inside = makeQuad({
      x: (podium.minX + podium.maxX) / 2,
      y: 1.4,
      z: (podium.minZ + podium.maxZ) / 2,
    });
    resolveObstacles(inside);
    const moved =
      Math.hypot(inside.position.x - (podium.minX + podium.maxX) / 2, inside.position.z - (podium.minZ + podium.maxZ) / 2) > 0.2;
    expect(moved).toBe(true);

    const tower = CITY_OBSTACLES.find(
      (box) => box.kind === 'aabb' && (box.minY ?? 0) > 5 && box.minX === podium.minX - 0.5,
    );
    if (tower && tower.kind === 'aabb') {
      const under = makeQuad({
        x: tower.minX + 0.2,
        y: 1.4,
        z: (tower.minZ + tower.maxZ) / 2,
      });
      const before = { ...under.position };
      resolveObstacles(under);
      expect(under.position.x).toBeCloseTo(before.x, 4);
      expect(under.position.z).toBeCloseTo(before.z, 4);
    }
  });
});
