// @ts-ignore three@0.186.1 ships JavaScript without declaration files.
import * as THREE from "three";
import { GATES, LAUNCH } from "../world/track";

const FIELD_METERS = 400;
const TEXTURE_SIZE = 2048;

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

function hash2(x: number, y: number): number {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function clampByte(value: number): number {
  const clamped = value < 0 ? 0 : value > 255 ? 255 : value;
  return clamped | 0;
}

/**
 * PlaneGeometry UV (u, v) with flipY: canvas (0, 0) is world (-200, +200) in xz.
 * u = worldX/400 + 0.5, v = -worldZ/400 + 0.5, pixelY = (1 - v) * size.
 */
function worldToPixel(x: number, z: number, size: number): { x: number; y: number } {
  const u = x / FIELD_METERS + 0.5;
  const v = -z / FIELD_METERS + 0.5;
  return { x: u * size, y: (1 - v) * size };
}

function paintGround(ctx: CanvasRenderingContext2D, size: number): void {
  const rand = mulberry32(0x6a55);
  const metersToPixels = size / FIELD_METERS;

  ctx.fillStyle = "#3f6b34";
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 240; i += 1) {
    const roll = rand();
    const light = roll > 0.42;
    ctx.fillStyle = light ? "#5d8a45" : "#243f22";
    ctx.globalAlpha = 0.22 + rand() * 0.55;
    const meters = roll > 0.72 ? 10 + rand() * 28 : 1.2 + rand() * 7;
    const rx = meters * metersToPixels * (0.65 + rand() * 0.7);
    const ry = meters * metersToPixels * (0.65 + rand() * 0.7);
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const image = ctx.getImageData(0, 0, size, size);
  const data = image.data;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const delta = (hash2(x, y) - 0.5) * 16;
      const index = (y * size + x) * 4;
      data[index] = clampByte(data[index] + delta);
      data[index + 1] = clampByte(data[index + 1] + delta);
      data[index + 2] = clampByte(data[index + 2] + delta * 0.65);
    }
  }
  ctx.putImageData(image, 0, 0);

  const course = [{ x: LAUNCH.x, z: LAUNCH.z }];
  for (const gate of GATES) {
    course.push({ x: gate.position.x, z: gate.position.z });
  }
  if (GATES.length > 0) {
    course.push({ x: GATES[0].position.x, z: GATES[0].position.z });
  }

  if (course.length > 1) {
    ctx.strokeStyle = "#b89a6a";
    ctx.lineWidth = 3.5 * metersToPixels;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    const first = worldToPixel(course[0].x, course[0].z, size);
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < course.length; i += 1) {
      const point = worldToPixel(course[i].x, course[i].z, size);
      ctx.lineTo(point.x, point.y);
    }
    ctx.stroke();
  }

  const pad = worldToPixel(LAUNCH.x, LAUNCH.z, size);
  ctx.fillStyle = "#9aa0a6";
  ctx.beginPath();
  ctx.arc(pad.x, pad.y, 4.5 * metersToPixels, 0, Math.PI * 2);
  ctx.fill();
}

export function createGround(): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Could not create the ground canvas.");
  }
  paintGround(ctx, TEXTURE_SIZE);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = true;
  texture.needsUpdate = true;

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.95,
    metalness: 0,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_METERS, FIELD_METERS), material);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, 0);
  ground.receiveShadow = true;
  ground.castShadow = false;
  return ground;
}
