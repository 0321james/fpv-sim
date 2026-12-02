// @ts-ignore three@0.186.1 ships JavaScript without declaration files.
import * as THREE from "three";
import { GATES } from "../world/track";

const NEXT_COLOR = 0x14f1ff;
const NEXT_INTENSITY = 2.2;
const OTHER_COLOR = 0xff6a00;
const OTHER_INTENSITY = 1.1;

interface GateLook {
  group: THREE.Group;
  frame: THREE.MeshStandardMaterial;
  sheet: THREE.MeshStandardMaterial;
  lightY: number;
}

const looks: GateLook[] = [];
let glow: THREE.PointLight | null = null;

function clampGateIndex(nextIndex: number, count: number): number {
  if (count <= 0) return 0;
  if (nextIndex === Infinity) return count - 1;
  if (!Number.isFinite(nextIndex)) return 0;
  const index = Math.trunc(nextIndex);
  if (index < 0) return 0;
  if (index >= count) return count - 1;
  return index;
}

function applyColor(material: THREE.MeshStandardMaterial, color: number, intensity: number): void {
  material.color.setHex(color);
  material.emissive.setHex(color);
  material.emissiveIntensity = intensity;
}

export function updateGateColors(nextIndex: number): void {
  const count = looks.length;
  if (count === 0 || glow === null) return;
  const active = clampGateIndex(nextIndex, count);
  for (let i = 0; i < count; i += 1) {
    const color = i === active ? NEXT_COLOR : OTHER_COLOR;
    const intensity = i === active ? NEXT_INTENSITY : OTHER_INTENSITY;
    applyColor(looks[i].frame, color, intensity);
    applyColor(looks[i].sheet, color, intensity);
  }
  const current = looks[active];
  current.group.add(glow);
  glow.position.set(0, current.lightY, 0);
}

export function createGates(): THREE.Group {
  looks.length = 0;
  const root = new THREE.Group();
  root.name = "gates";

  glow = new THREE.PointLight(0x8ff6ff, 12, 16, 2);
  glow.color.setHex(0x8ff6ff);
  glow.intensity = 12;
  glow.distance = 16;
  glow.decay = 2;
  glow.castShadow = false;

  for (let i = 0; i < GATES.length; i += 1) {
    const gate = GATES[i];
    const group = new THREE.Group();
    group.name = `gate-${i}`;
    group.position.set(gate.position.x, 0, gate.position.z);
    // rotation.y = -yaw sends local -Z along gate forward (sin yaw, 0, -cos yaw).
    group.rotation.y = -gate.yaw;

    const centerY = gate.position.y;
    const top = centerY + gate.height / 2;
    const thickness = i === 0 ? 0.18 : 0.14;
    const halfWidth = gate.width / 2;

    const frame = new THREE.MeshStandardMaterial({
      color: OTHER_COLOR,
      emissive: OTHER_COLOR,
      emissiveIntensity: OTHER_INTENSITY,
      roughness: 0.42,
      metalness: 0,
    });
    const sheetMaterial = new THREE.MeshStandardMaterial({
      color: OTHER_COLOR,
      emissive: OTHER_COLOR,
      emissiveIntensity: OTHER_INTENSITY,
      roughness: 0.25,
      metalness: 0,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const postGeometry = new THREE.BoxGeometry(thickness, Math.max(top, 0.01), thickness);
    const left = new THREE.Mesh(postGeometry, frame);
    left.position.set(-halfWidth, top / 2, 0);
    left.castShadow = true;
    left.receiveShadow = true;
    const right = new THREE.Mesh(postGeometry, frame);
    right.position.set(halfWidth, top / 2, 0);
    right.castShadow = true;
    right.receiveShadow = true;

    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(gate.width + thickness, thickness, thickness),
      frame,
    );
    bar.position.set(0, top, 0);
    bar.castShadow = true;
    bar.receiveShadow = true;

    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(gate.width, gate.height), sheetMaterial);
    sheet.position.set(0, centerY, 0);
    sheet.castShadow = false;
    sheet.receiveShadow = false;

    group.add(left, right, bar, sheet);
    root.add(group);
    looks.push({
      group,
      frame,
      sheet: sheetMaterial,
      lightY: top + thickness / 2 + 0.25,
    });
  }

  updateGateColors(0);
  return root;
}
