import type { Sticks, Telemetry } from '../types';

const FONT = 'ui-monospace, SFMono-Regular, Menlo, monospace';
const WHITE = '#ffffff';
const LOW_VOLTAGE = '#ff4d4d';
const SHADOW = 'rgba(0,0,0,0.9)';
const MARGIN = 16;
const DATA = 13;
const LEAD = 18;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function finite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** mm:ss.ss. 65.2 seconds → 01:05.20. */
function formatClock(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const totalCs = Math.round(safe * 100);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  return `${pad2(mins)}:${pad2(secs)}.${pad2(cs)}`;
}

/** A record of 0 means that lap has not been flown. */
function formatRecord(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.--';
  return formatClock(seconds);
}

function fillTextStyled(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  weight: 600 | 700,
  color: string,
  align: CanvasTextAlign,
  baseline: CanvasTextBaseline,
): void {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.shadowColor = SHADOW;
  ctx.shadowBlur = 4;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillText(text, x, y);
}

/**
 * Fixed aircraft symbol, moving horizon.
 * Canvas rotation is clockwise, and rollDeg > 0 means right wing down,
 * so the horizon is rotated by -rollDeg (its right side rises).
 * Pitch is applied in that rolled frame: positive pitchDeg (nose up)
 * is +canvas Y, which is down the screen when the wings are level.
 */
function drawHorizon(
  ctx: CanvasRenderingContext2D,
  cssWidth: number,
  cssHeight: number,
  telem: Telemetry,
): void {
  const pixelsPerDegree = cssHeight / 180;
  const pitchPx = clamp(
    finite(telem.pitchDeg) * pixelsPerDegree,
    -cssHeight * 0.42,
    cssHeight * 0.42,
  );
  const rollDeg = finite(telem.rollDeg);

  ctx.save();
  ctx.translate(cssWidth / 2, cssHeight / 2);
  ctx.rotate((-rollDeg * Math.PI) / 180);
  ctx.translate(0, pitchPx);

  ctx.lineWidth = 1.5;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = WHITE;
  ctx.beginPath();
  const half = Math.max(36, Math.min(cssWidth, cssHeight) * 0.42);
  const gap = Math.min(28, half * 0.45);
  ctx.moveTo(-half, 0);
  ctx.lineTo(-gap, 0);
  ctx.moveTo(gap, 0);
  ctx.lineTo(half, 0);
  const cap = 7;
  ctx.moveTo(-half, -cap);
  ctx.lineTo(-half, cap);
  ctx.moveTo(half, -cap);
  ctx.lineTo(half, cap);
  ctx.stroke();

  ctx.beginPath();
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  const ticks: ReadonlyArray<readonly [number, number]> = [
    [10, 16],
    [20, 30],
    [30, 12],
  ];
  for (const [deg, halfTick] of ticks) {
    const offset = deg * pixelsPerDegree;
    ctx.moveTo(-halfTick, -offset);
    ctx.lineTo(halfTick, -offset);
    ctx.moveTo(-halfTick, offset);
    ctx.lineTo(halfTick, offset);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCrosshair(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  const gap = 6;
  const arm = 13;
  const tick = 4;
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = WHITE;
  ctx.beginPath();
  ctx.moveTo(cx - gap - arm, cy);
  ctx.lineTo(cx - gap, cy);
  ctx.moveTo(cx + gap, cy);
  ctx.lineTo(cx + gap + arm, cy);
  ctx.moveTo(cx, cy - gap - arm);
  ctx.lineTo(cx, cy - gap);
  ctx.moveTo(cx, cy + gap);
  ctx.lineTo(cx, cy + gap + arm);
  ctx.moveTo(cx - gap - arm, cy - tick);
  ctx.lineTo(cx - gap - arm, cy + tick);
  ctx.moveTo(cx + gap + arm, cy - tick);
  ctx.lineTo(cx + gap + arm, cy + tick);
  ctx.moveTo(cx - tick, cy - gap - arm);
  ctx.lineTo(cx + tick, cy - gap - arm);
  ctx.moveTo(cx - tick, cy + gap + arm);
  ctx.lineTo(cx + tick, cy + gap + arm);
  ctx.stroke();
  ctx.restore();
}

function drawThrottle(
  ctx: CanvasRenderingContext2D,
  cssWidth: number,
  cssHeight: number,
  throttle: number,
): void {
  const level = clamp(finite(throttle), 0, 1);
  const textTop = cssHeight - MARGIN - LEAD * 3 - 8;
  let barH = Math.min(120, Math.max(48, cssHeight * 0.18));
  let y = (cssHeight - barH) / 2;
  if (y + barH > textTop) {
    barH = Math.max(32, textTop - MARGIN);
    y = MARGIN;
  }
  const barW = 10;
  if (barH < 32 || cssWidth < barW + MARGIN * 2) return;

  const x = MARGIN;
  ctx.save();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = WHITE;
  ctx.strokeRect(x, y, barW, barH);
  const inset = 2;
  const innerW = barW - inset * 2;
  const innerH = barH - inset * 2;
  const fillH = innerH * level;
  if (fillH > 0 && innerW > 0) {
    ctx.fillStyle = WHITE;
    ctx.fillRect(x + inset, y + inset + (innerH - fillH), innerW, fillH);
  }
  ctx.restore();

  fillTextStyled(ctx, 'THR', x + barW + 6, y + barH / 2, DATA, 600, WHITE, 'left', 'middle');
}

function drawTimer(ctx: CanvasRenderingContext2D, cssWidth: number, lapTime: number): void {
  fillTextStyled(ctx, formatClock(lapTime), cssWidth / 2, MARGIN, 22, 700, WHITE, 'center', 'top');
}

function drawRace(ctx: CanvasRenderingContext2D, cssWidth: number, telem: Telemetry): void {
  const lines = [
    `LAP ${telem.lap}`,
    `BEST ${formatRecord(telem.bestLap)}`,
    `LAST ${formatRecord(telem.lastLap)}`,
    `GATE ${telem.gate + 1}/${telem.gateCount}`,
  ];
  for (let i = 0; i < lines.length; i += 1) {
    fillTextStyled(ctx, lines[i], cssWidth - MARGIN, MARGIN + i * LEAD, DATA, 600, WHITE, 'right', 'top');
  }
}

function drawBattery(ctx: CanvasRenderingContext2D, cssHeight: number, telem: Telemetry): void {
  const voltage = finite(telem.voltage);
  const used = Math.round(finite(telem.mahUsed));
  const capacity = finite(telem.capacityMah);
  const lines: Array<{ text: string; color: string }> = [
    { text: `${voltage.toFixed(1)}V`, color: voltage < 21 ? LOW_VOLTAGE : WHITE },
    { text: `${used} mAh`, color: WHITE },
  ];
  if (capacity > 0) {
    const left = Math.max(0, Math.round(capacity - finite(telem.mahUsed)));
    lines.push({ text: `${left} left`, color: WHITE });
  }
  for (let i = 0; i < lines.length; i += 1) {
    const row = lines[i];
    const y = cssHeight - MARGIN - (lines.length - 1 - i) * LEAD;
    fillTextStyled(ctx, row.text, MARGIN, y, DATA, 600, row.color, 'left', 'bottom');
  }
}

function drawStatus(
  ctx: CanvasRenderingContext2D,
  cssWidth: number,
  cssHeight: number,
  telem: Telemetry,
): void {
  const lines = [
    telem.mode,
    telem.camera === 'chase' ? 'CHASE' : 'FPV',
    telem.armed ? 'ARMED' : 'DISARMED',
  ];
  for (let i = 0; i < lines.length; i += 1) {
    const y = cssHeight - MARGIN - (lines.length - 1 - i) * LEAD;
    fillTextStyled(ctx, lines[i], cssWidth - MARGIN, y, DATA, 600, WHITE, 'right', 'bottom');
  }
}

function drawMessage(
  ctx: CanvasRenderingContext2D,
  cssWidth: number,
  cssHeight: number,
  message: string,
): void {
  const lines = message.split('\n');
  const leading = 40;
  const origin = cssHeight * 0.42 - ((lines.length - 1) * leading) / 2;
  for (let i = 0; i < lines.length; i += 1) {
    fillTextStyled(
      ctx,
      lines[i],
      cssWidth / 2,
      origin + i * leading,
      32,
      700,
      WHITE,
      'center',
      'middle',
    );
  }
}

export function drawOsd(
  ctx: CanvasRenderingContext2D,
  cssWidth: number,
  cssHeight: number,
  telem: Telemetry,
  sticks: Sticks,
): void {
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  if (!(cssWidth > 0) || !(cssHeight > 0)) return;

  ctx.save();
  try {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    drawHorizon(ctx, cssWidth, cssHeight, telem);
    drawCrosshair(ctx, cssWidth / 2, cssHeight / 2);
    drawThrottle(ctx, cssWidth, cssHeight, sticks.throttle);
    drawRace(ctx, cssWidth, telem);
    drawBattery(ctx, cssHeight, telem);
    drawStatus(ctx, cssWidth, cssHeight, telem);
    drawTimer(ctx, cssWidth, telem.lapTime);
    if (typeof telem.message === 'string' && telem.message !== '') {
      drawMessage(ctx, cssWidth, cssHeight, telem.message);
    }
  } finally {
    ctx.restore();
  }
}
