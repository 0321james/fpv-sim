import type { QuadState, RaceState, Sticks, ViewSettings } from '../types';
import { createMotorAudio } from '../audio/motors';
import { createInput } from '../input/input';
import { FIXED_DT, MAX_FRAME_DT, MAX_SUBSTEPS, defaultConfig } from '../physics/constants';
import { cloneVec } from '../physics/math';
import { createInitialState } from '../physics/quad';
import { createView } from '../render/scene';
import { createMenu } from '../ui/menu';
import { drawOsd } from '../ui/osd';
import { CITY_SPAWN } from '../world/city';
import { GATES, initialRace, updateRace } from '../world/track';
import { resolveObstacles } from '../world/collision';
import { stepSimulation } from './step';
import { buildTelemetry } from './telemetry';

let started = false;

export function startSim(): void {
  if (started) return;

  const viewCanvas = document.querySelector('#view');
  const osd = document.querySelector('#osd');
  const ui = document.querySelector('#ui');
  if (!(viewCanvas instanceof HTMLCanvasElement)) {
    throw new Error('Missing #view canvas');
  }
  if (!(osd instanceof HTMLCanvasElement)) {
    throw new Error('Missing #osd canvas');
  }
  if (!(ui instanceof HTMLElement)) {
    throw new Error('Missing #ui element');
  }
  const ctx = osd.getContext('2d');
  if (!ctx) throw new Error('OSD 2D context unavailable');

  started = true;

  const simView = createView(viewCanvas);
  const audio = createMotorAudio();
  const input = createInput(window);

  const view: ViewSettings = {
    fovDeg: 105,
    tiltDeg: 25,
    camera: 'fpv',
    acro: false,
    showHelp: true,
    paused: false,
  };

  let state: QuadState = createInitialState(CITY_SPAWN);
  const config = defaultConfig();
  let race: RaceState = initialRace();
  let accumulator = 0;
  let lowerThrottleUntil = 0;
  let sticks: Sticks = { throttle: 0, roll: 0, pitch: 0, yaw: 0 };

  const toggleMode = (): void => {
    view.acro = !view.acro;
  };

  const toggleCamera = (): void => {
    view.camera = view.camera === 'fpv' ? 'chase' : 'fpv';
  };

  const arm = (): void => {
    if (state.armed) {
      state.armed = false;
      return;
    }
    if (state.crashed) return;
    if (sticks.throttle > 0.08) {
      lowerThrottleUntil = performance.now() + 2000;
      return;
    }
    state.armed = true;
    lowerThrottleUntil = 0;
  };

  const reset = (): void => {
    state = createInitialState(CITY_SPAWN);
    race = initialRace();
    input.zeroThrottle();
    if (!state.crashed) state.armed = false;
    lowerThrottleUntil = 0;
  };

  const menu = createMenu(ui, config, view, { arm, reset, toggleMode, toggleCamera });

  const resumeAudio = (): void => {
    audio.resume();
  };
  window.addEventListener('click', resumeAudio);
  window.addEventListener('keydown', resumeAudio);

  let last = performance.now();

  const onFrame = (now: number): void => {
    const frameDt = Math.max(0, (now - last) / 1000);
    last = now;
    const inputDt = Math.min(frameDt, MAX_FRAME_DT);
    const inputFrame = input.read(inputDt);
    sticks = inputFrame.sticks;

    if (inputFrame.pauseEdge) view.paused = !view.paused;
    if (inputFrame.helpEdge) view.showHelp = !view.showHelp;
    if (inputFrame.modeEdge) toggleMode();
    if (inputFrame.cameraEdge) toggleCamera();
    if (inputFrame.resetEdge) reset();
    if (inputFrame.armEdge) arm();

    if (!view.paused) {
      accumulator = Math.min(MAX_FRAME_DT, accumulator + frameDt);
      let steps = 0;
      while (accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
        const prev = cloneVec(state.position);
        stepSimulation(state, sticks, view.acro, FIXED_DT, config);
        resolveObstacles(state);
        if (!state.crashed) updateRace(race, prev, state.position, state.time);
        accumulator -= FIXED_DT;
        steps += 1;
      }
    }

    // Sample after the step so a crash or sag this frame matches the drawn state.
    // LOWER THROTTLE stays ahead of DISARMED so a rejected arm remains visible.
    let message = '';
    if (state.crashed) message = 'CRASHED  ·  R RESET';
    else if (performance.now() < lowerThrottleUntil) message = 'LOWER THROTTLE';
    else if (!state.armed) message = 'DISARMED';
    else if (view.paused) message = 'PAUSED';
    else if (state.batteryVoltage < 21) message = 'LOW BATTERY';

    const telem = buildTelemetry(state, config, view, sticks, race, GATES.length, message);

    const cssWidth = osd.clientWidth || window.innerWidth;
    const cssHeight = osd.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const backingWidth = Math.round(cssWidth * dpr);
    const backingHeight = Math.round(cssHeight * dpr);
    if (osd.width !== backingWidth) osd.width = backingWidth;
    if (osd.height !== backingHeight) osd.height = backingHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawOsd(ctx, cssWidth, cssHeight, telem, sticks);
    simView.resize();
    simView.update({
      state,
      telemetry: telem,
      dt: frameDt,
      fovDeg: view.fovDeg,
      tiltDeg: view.tiltDeg,
    });
    audio.update(state, sticks.throttle);
    menu.sync(telem);

    requestAnimationFrame(onFrame);
  };

  requestAnimationFrame(onFrame);
}
