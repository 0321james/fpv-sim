import type { SimConfig, Telemetry, ViewSettings } from '../types';

const ANGLE_COPY =
  'You start in Kowloon Walled City. HKU, St. Joseph’s, and the resort hotel are north of it. Angle mode self-levels.';

interface SliderSpec {
  label: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  decimals: number;
  apply: (value: number) => void;
}

type KeyChunk = string | { readonly key: string };

function owningDocument(root: HTMLElement): Document | null {
  try {
    const owned = root.ownerDocument;
    if (owned !== null && typeof owned.createElement === 'function') return owned;
    if (typeof document !== 'undefined') return document;
    return null;
  } catch {
    return null;
  }
}

function formatSlider(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return decimals <= 0 ? '0' : (0).toFixed(decimals);
  if (decimals <= 0) return String(Math.round(value));
  return value.toFixed(decimals);
}

function addSlider(doc: Document, spec: SliderSpec): HTMLDivElement {
  const row = doc.createElement('div');
  row.className = 'row';

  const label = doc.createElement('span');
  label.textContent = spec.label;

  const value = doc.createElement('span');
  value.className = 'value';
  value.textContent = formatSlider(spec.initial, spec.decimals);

  const input = doc.createElement('input');
  input.type = 'range';
  input.min = String(spec.min);
  input.max = String(spec.max);
  input.step = String(spec.step);
  input.value = String(spec.initial);
  input.setAttribute('aria-label', spec.label);
  input.addEventListener('input', () => {
    const raw = Number(input.value);
    if (!Number.isFinite(raw)) return;
    const next = spec.decimals <= 0 ? Math.round(raw) : raw;
    spec.apply(next);
    value.textContent = formatSlider(next, spec.decimals);
  });

  row.append(label, value, input);
  return row;
}

function makeButton(doc: Document, label: string, onClick: () => void): HTMLButtonElement {
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

function appendChunks(parent: HTMLElement, doc: Document, chunks: readonly KeyChunk[]): void {
  for (const chunk of chunks) {
    if (typeof chunk === 'string') {
      parent.append(doc.createTextNode(chunk));
      continue;
    }
    const kbd = doc.createElement('kbd');
    kbd.textContent = chunk.key;
    parent.append(kbd);
  }
}

function buildKeys(doc: Document): HTMLDivElement {
  const keys = doc.createElement('div');
  keys.className = 'keys';
  appendChunks(keys, doc, [
    { key: 'W' },
    '/',
    { key: 'S' },
    ' throttle  ',
    { key: 'A' },
    '/',
    { key: 'D' },
    ' yaw  ',
    { key: '↑' },
    { key: '↓' },
    { key: '←' },
    { key: '→' },
    ' arrows pitch/roll',
  ]);
  keys.append(doc.createElement('br'));
  appendChunks(keys, doc, [
    { key: 'Space' },
    ' arm  ',
    { key: 'R' },
    ' reset  ',
    { key: 'M' },
    ' acro/angle  ',
    { key: 'C' },
    ' camera  ',
    { key: 'H' },
    ' hide this panel  ',
    { key: 'P' },
    ' pause',
  ]);
  keys.append(doc.createElement('br'));
  appendChunks(keys, doc, [
    'Gamepad mode 2: left stick throttle/yaw, right stick pitch/roll, ',
    { key: 'A' },
    ' arm, ',
    { key: 'B' },
    ' reset, ',
    { key: 'X' },
    ' mode, ',
    { key: 'Y' },
    ' camera.',
  ]);
  return keys;
}

export function createMenu(
  root: HTMLElement,
  config: SimConfig,
  view: ViewSettings,
  handlers: {
    arm(): void;
    reset(): void;
    toggleMode(): void;
    toggleCamera(): void;
  },
): { sync(telem: Telemetry): void } {
  const applyHelp = (): void => {
    root.classList.toggle('hidden', !view.showHelp);
  };

  const doc = owningDocument(root);
  if (doc === null) {
    applyHelp();
    return {
      sync(): void {
        applyHelp();
      },
    };
  }

  const panel = doc.createElement('div');
  panel.className = 'panel';

  const title = doc.createElement('h1');
  title.textContent = 'FPV SIM';

  const sub = doc.createElement('p');
  sub.className = 'sub';
  sub.textContent = ANGLE_COPY;

  // One slider writes every axis on the same rates object the sim loop holds.
  const sliders: SliderSpec[] = [
    {
      label: 'RC rate',
      min: 0.4,
      max: 2.2,
      step: 0.01,
      initial: config.rates.roll.rcRate,
      decimals: 2,
      apply: (value) => {
        config.rates.roll.rcRate = value;
        config.rates.pitch.rcRate = value;
        config.rates.yaw.rcRate = value;
      },
    },
    {
      label: 'Super rate',
      min: 0,
      max: 0.9,
      step: 0.01,
      initial: config.rates.roll.superRate,
      decimals: 2,
      apply: (value) => {
        config.rates.roll.superRate = value;
        config.rates.pitch.superRate = value;
        config.rates.yaw.superRate = Math.max(0, value - 0.1);
      },
    },
    {
      label: 'Expo',
      min: 0,
      max: 1,
      step: 0.01,
      initial: config.rates.roll.expo,
      decimals: 2,
      apply: (value) => {
        config.rates.roll.expo = value;
        config.rates.pitch.expo = value;
        config.rates.yaw.expo = value;
      },
    },
    {
      label: 'FOV',
      min: 70,
      max: 140,
      step: 1,
      initial: view.fovDeg,
      decimals: 0,
      apply: (value) => {
        view.fovDeg = value;
      },
    },
    {
      label: 'Camera tilt',
      min: 0,
      max: 45,
      step: 1,
      initial: view.tiltDeg,
      decimals: 0,
      apply: (value) => {
        view.tiltDeg = value;
      },
    },
  ];

  const buttons = doc.createElement('div');
  buttons.className = 'btns';
  const armButton = makeButton(doc, 'Disarmed', () => {
    handlers.arm();
  });
  const resetButton = makeButton(doc, 'Reset', () => {
    handlers.reset();
  });
  const modeButton = makeButton(doc, view.acro ? 'Acro' : 'Angle', () => {
    handlers.toggleMode();
  });
  const cameraButton = makeButton(doc, view.camera === 'chase' ? 'Chase' : 'FPV', () => {
    handlers.toggleCamera();
  });
  buttons.append(armButton, resetButton, modeButton, cameraButton);

  panel.append(title, sub);
  for (const spec of sliders) panel.append(addSlider(doc, spec));
  panel.append(buttons, buildKeys(doc));
  root.append(panel);
  applyHelp();

  return {
    sync(telem: Telemetry): void {
      armButton.textContent = telem.armed ? 'Armed' : 'Disarmed';
      resetButton.textContent = 'Reset';
      modeButton.textContent = telem.mode === 'ACRO' ? 'Acro' : 'Angle';
      cameraButton.textContent = telem.camera === 'chase' ? 'Chase' : 'FPV';
      applyHelp();
    },
  };
}
