import { describe, expect, it } from 'vitest';
import { createInput, mapGamepadAxes as mapGamepadAxesFromInput, reduceKeyboard as reduceKeyboardFromInput } from '../src/input/input';
import { mapGamepadAxes } from '../src/input/gamepad';
import { reduceKeyboard } from '../src/input/keyboard';
import type { Sticks } from '../src/types';

const ZEROS: Sticks = { throttle: 0, roll: 0, pitch: 0, yaw: 0 };

describe('mapGamepadAxes', () => {
  it('maps stick-down (axis 1 = 1) to throttle 0', () => {
    expect(mapGamepadAxes([0, 1, 0, 0]).throttle).toBe(0);
  });

  it('maps stick-up (axis 1 = -1) to throttle 1', () => {
    expect(mapGamepadAxes([0, -1, 0, 0]).throttle).toBe(1);
  });

  it('maps full right roll (axis 2 = 1) close to 1', () => {
    expect(mapGamepadAxes([0, 0, 1, 0]).roll).toBeCloseTo(1, 5);
  });

  it('maps full nose-down pitch (axis 3 = -1) close to -1', () => {
    expect(mapGamepadAxes([0, 0, 0, -1]).pitch).toBeCloseTo(-1, 5);
  });

  it('maps full right yaw (axis 0 = 1) close to 1', () => {
    expect(mapGamepadAxes([1, 0, 0, 0]).yaw).toBeCloseTo(1, 5);
  });

  it('zeros roll inside the stick deadzone (axis 2 = 0.05)', () => {
    expect(mapGamepadAxes([0, 0, 0.05, 0]).roll).toBe(0);
  });

  it('maps a centered stick to throttle 0.5 with no throttle deadzone', () => {
    expect(mapGamepadAxes([0, 0, 0, 0]).throttle).toBe(0.5);
  });
});

describe('input re-exports', () => {
  it('re-exports the same mapGamepadAxes and reduceKeyboard functions', () => {
    expect(mapGamepadAxesFromInput).toBe(mapGamepadAxes);
    expect(reduceKeyboardFromInput).toBe(reduceKeyboard);
  });
});

describe('reduceKeyboard', () => {
  it('raises throttle toward 0.55 per second on KeyW and leaves the other axes at 0', () => {
    const next = reduceKeyboard(ZEROS, new Set(['KeyW']), 1);
    expect(next.throttle).toBeCloseTo(0.55, 5);
    expect(next.roll).toBe(0);
    expect(next.pitch).toBe(0);
    expect(next.yaw).toBe(0);
  });

  it('pitches nose-down to -1 when ArrowUp is held for 1 second', () => {
    const next = reduceKeyboard(ZEROS, new Set(['ArrowUp']), 1);
    expect(next.pitch).toBeCloseTo(-1, 5);
  });

  it('keeps throttle and zeros roll, pitch, and yaw when no keys are held', () => {
    const next = reduceKeyboard(
      { throttle: 0.4, roll: 1, pitch: -1, yaw: 1 },
      new Set<string>(),
      1,
    );
    expect(next.throttle).toBe(0.4);
    expect(next.roll).toBe(0);
    expect(next.pitch).toBe(0);
    expect(next.yaw).toBe(0);
  });

  it('slews roll at 8 units per second on ArrowRight', () => {
    const next = reduceKeyboard(ZEROS, new Set(['ArrowRight']), 0.05);
    expect(next.roll).toBeCloseTo(0.4, 5);
    expect(next.pitch).toBe(0);
    expect(next.yaw).toBe(0);
  });
});

describe('createInput', () => {
  it('arms on a space tap that is released before the next read', () => {
    const listeners = new Map<string, Set<(event: KeyboardEvent) => void>>();
    const target = {
      addEventListener(type: string, fn: (event: KeyboardEvent) => void) {
        let set = listeners.get(type);
        if (!set) {
          set = new Set();
          listeners.set(type, set);
        }
        set.add(fn);
      },
      removeEventListener(type: string, fn: (event: KeyboardEvent) => void) {
        listeners.get(type)?.delete(fn);
      },
    };
    const dispatch = (type: string, code: string) => {
      const event = { code, repeat: false, preventDefault() {} } as KeyboardEvent;
      for (const fn of listeners.get(type) ?? []) fn(event);
    };
    const input = createInput(target as unknown as Window);
    dispatch('keydown', 'Space');
    dispatch('keyup', 'Space');
    expect(input.read(0.016).armEdge).toBe(true);
    expect(input.read(0.016).armEdge).toBe(false);
    input.dispose();
  });
});
