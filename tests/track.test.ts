import { describe, expect, it } from 'vitest';
import { SKID_HEIGHT } from '../src/physics/constants';
import type { Gate, Vec3 } from '../src/types';
import {
  GATES,
  LAUNCH,
  OBSTACLES,
  crossesGate,
  gateForward,
  gateRight,
  initialRace,
  updateRace,
} from '../src/world/track';

/** Segment through the gate center along forward. `rightShift` slides it along gate right. */
function throughCenter(gate: Gate, rightShift = 0): { prev: Vec3; curr: Vec3 } {
  const forward = gateForward(gate);
  const right = gateRight(gate);
  const center = gate.position;
  return {
    prev: {
      x: center.x - forward.x + right.x * rightShift,
      y: center.y,
      z: center.z - forward.z + right.z * rightShift,
    },
    curr: {
      x: center.x + forward.x + right.x * rightShift,
      y: center.y,
      z: center.z + forward.z + right.z * rightShift,
    },
  };
}

describe('track', () => {
  it('spawns on the skids at the launch pad', () => {
    expect(LAUNCH.x).toBe(0);
    expect(LAUNCH.z).toBe(50);
    expect(LAUNCH.y).toBe(SKID_HEIGHT);
  });

  it('lays out at least ten gates, nose toward -Z, with the specified openings', () => {
    expect(GATES.length).toBeGreaterThanOrEqual(10);
    expect(Math.abs(GATES[0].yaw)).toBeLessThan(1e-6);

    for (const gate of GATES) {
      expect(gate.height).toBe(3);
    }
    expect(GATES[0].width).toBe(5);
    expect(GATES[GATES.length - 1].width).toBe(5);
    for (let index = 1; index < GATES.length - 1; index += 1) {
      expect(GATES[index].width).toBe(4);
    }
  });

  it('accepts a forward center crossing and rejects a wide miss and a backward pass', () => {
    const turnedIndex = GATES.findIndex((gate, index) => index > 0 && Math.abs(gate.yaw) > 1e-6);
    expect(turnedIndex).toBeGreaterThan(0);

    const samples = [GATES[0], GATES[turnedIndex]];
    for (const gate of samples) {
      const through = throughCenter(gate);
      expect(crossesGate(through.prev, through.curr, gate)).toBe(true);

      const miss = throughCenter(gate, gate.width / 2 + 0.75);
      expect(crossesGate(miss.prev, miss.curr, gate)).toBe(false);

      expect(crossesGate(through.curr, through.prev, gate)).toBe(false);
    }
  });

  it('counts a lap only after the full loop and keeps the faster best', () => {
    const race = initialRace();

    const start = throughCenter(GATES[0]);
    updateRace(race, start.prev, start.curr, 10);
    expect(race.started).toBe(true);
    expect(race.completedLaps).toBe(0);
    expect(race.bestLap).toBe(0);
    expect(race.lastLap).toBe(0);
    expect(race.nextGate).toBe(1);

    const early = throughCenter(GATES[0]);
    updateRace(race, early.prev, early.curr, 15);
    expect(race.completedLaps).toBe(0);
    expect(race.bestLap).toBe(0);

    for (let index = 1; index <= 9; index += 1) {
      const segment = throughCenter(GATES[index]);
      updateRace(race, segment.prev, segment.curr, 20 + index * 5);
    }
    expect(race.nextGate).toBe(0);
    expect(race.completedLaps).toBe(0);

    const finish = throughCenter(GATES[0]);
    updateRace(race, finish.prev, finish.curr, 100);
    expect(race.completedLaps).toBe(1);
    expect(race.bestLap).toBeGreaterThan(0);
    expect(race.lastLap).toBeCloseTo(90);

    for (let index = 1; index <= 9; index += 1) {
      const segment = throughCenter(GATES[index]);
      updateRace(race, segment.prev, segment.curr, 100 + index * 3);
    }
    const faster = throughCenter(GATES[0]);
    updateRace(race, faster.prev, faster.curr, 140);
    expect(race.completedLaps).toBe(2);
    expect(race.bestLap, 'faster lap, not 90').toBeCloseTo(40);
  });

  it('places 80 trees, 12 rocks, and 20 gate posts', () => {
    let trees = 0;
    let rocks = 0;
    let posts = 0;
    for (const obstacle of OBSTACLES) {
      if (obstacle.kind === 'aabb') {
        rocks += 1;
      } else if (obstacle.radius >= 0.4) {
        trees += 1;
      } else if (obstacle.radius < 0.2) {
        posts += 1;
      }
    }
    expect(trees).toBe(80);
    expect(rocks).toBe(12);
    expect(posts).toBe(20);
  });
});
