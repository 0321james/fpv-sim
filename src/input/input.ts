import { mapGamepadAxes } from './gamepad';
import { reduceKeyboard } from './keyboard';
import type { InputFrame, Sticks } from '../types';

export { mapGamepadAxes, reduceKeyboard };

const BLOCKS_SCROLL: ReadonlySet<string> = new Set([
  'Space',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
]);

const KEYDOWN_OPTIONS: AddEventListenerOptions = { passive: false };

type PadSample = {
  sticks: Sticks | null;
  b0: boolean;
  b1: boolean;
  b2: boolean;
  b3: boolean;
  b9: boolean;
};

function copySticks(source: Sticks): Sticks {
  return {
    throttle: source.throttle,
    roll: source.roll,
    pitch: source.pitch,
    yaw: source.yaw,
  };
}

function buttonDown(pad: Gamepad, index: number): boolean {
  const button = pad.buttons?.[index];
  return button != null && button.pressed === true;
}

function sampleGamepad(): PadSample {
  const none: PadSample = {
    sticks: null,
    b0: false,
    b1: false,
    b2: false,
    b3: false,
    b9: false,
  };
  try {
    if (typeof navigator.getGamepads !== 'function') return none;
    const pads = navigator.getGamepads();
    if (pads == null) return none;
    for (let i = 0; i < pads.length; i += 1) {
      const pad = pads[i];
      if (pad == null || !pad.connected || pad.mapping !== 'standard') continue;
      return {
        sticks: mapGamepadAxes(Array.from(pad.axes)),
        b0: buttonDown(pad, 0),
        b1: buttonDown(pad, 1),
        b2: buttonDown(pad, 2),
        b3: buttonDown(pad, 3),
        b9: buttonDown(pad, 9),
      };
    }
    return none;
  } catch {
    return none;
  }
}

export function createInput(target: Window): {
  read(dt: number): InputFrame;
  dispose(): void;
  zeroThrottle(): void;
} {
  const held = new Set<string>();
  let sticks: Sticks = { throttle: 0, roll: 0, pitch: 0, yaw: 0 };
  let disposed = false;

  const keyEdge = {
    arm: false,
    reset: false,
    mode: false,
    camera: false,
    help: false,
    pause: false,
  };

  let padArm = false;
  let padArmAlt = false;
  let padReset = false;
  let padMode = false;
  let padCamera = false;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (disposed) return;
    if (BLOCKS_SCROLL.has(event.code)) event.preventDefault();
    // Latch the edge on the keydown itself. A tap that ends before the next
    // frame would otherwise never be visible to read().
    const fresh = !event.repeat && !held.has(event.code);
    held.add(event.code);
    if (!fresh) return;
    if (event.code === 'Space') keyEdge.arm = true;
    else if (event.code === 'KeyR') keyEdge.reset = true;
    else if (event.code === 'KeyM') keyEdge.mode = true;
    else if (event.code === 'KeyC') keyEdge.camera = true;
    else if (event.code === 'KeyH') keyEdge.help = true;
    else if (event.code === 'KeyP') keyEdge.pause = true;
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (disposed) return;
    held.delete(event.code);
  };

  const onBlur = (): void => {
    if (disposed) return;
    held.clear();
  };

  target.addEventListener('keydown', onKeyDown, KEYDOWN_OPTIONS);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);

  const read = (dt: number): InputFrame => {
    sticks = reduceKeyboard(sticks, held, dt);

    const pad = sampleGamepad();

    const armEdge = keyEdge.arm || (pad.b0 && !padArm) || (pad.b9 && !padArmAlt);
    const resetEdge = keyEdge.reset || (pad.b1 && !padReset);
    const modeEdge = keyEdge.mode || (pad.b2 && !padMode);
    const cameraEdge = keyEdge.camera || (pad.b3 && !padCamera);
    const helpEdge = keyEdge.help;
    const pauseEdge = keyEdge.pause;

    keyEdge.arm = false;
    keyEdge.reset = false;
    keyEdge.mode = false;
    keyEdge.camera = false;
    keyEdge.help = false;
    keyEdge.pause = false;
    padArm = pad.b0;
    padArmAlt = pad.b9;
    padReset = pad.b1;
    padMode = pad.b2;
    padCamera = pad.b3;

    if (resetEdge) {
      sticks = {
        throttle: 0,
        roll: sticks.roll,
        pitch: sticks.pitch,
        yaw: sticks.yaw,
      };
    }

    const output = pad.sticks == null ? copySticks(sticks) : copySticks(pad.sticks);

    return {
      sticks: output,
      armEdge,
      resetEdge,
      modeEdge,
      cameraEdge,
      helpEdge,
      pauseEdge,
    };
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    target.removeEventListener('keydown', onKeyDown, KEYDOWN_OPTIONS);
    target.removeEventListener('keyup', onKeyUp);
    target.removeEventListener('blur', onBlur);
  };

  const zeroThrottle = (): void => {
    sticks = {
      throttle: 0,
      roll: sticks.roll,
      pitch: sticks.pitch,
      yaw: sticks.yaw,
    };
  };

  return { read, dispose, zeroThrottle };
}
