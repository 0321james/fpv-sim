// three@0.186 publishes JavaScript only. Declaring the module from this file is
// rejected (TS2665: an untyped JS module cannot be augmented), so the imports
// are explicitly untyped.
// @ts-expect-error three@0.186 has no bundled declarations
import * as THREE from 'three';
// @ts-expect-error addon ships without type declarations
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { publicAsset } from '../assets';

export interface DroneRig {
  /** Stable outer group. The scene poses this, never an inner glTF root. */
  group: THREE.Group;
  /** FR, RR, RL, FL. Contents are replaced in place when a valid glb arrives. */
  props: THREE.Object3D[];
  /** Local shaft axis. Fallback props spin on Y until meta says otherwise. */
  propAxis: 'x' | 'y' | 'z';
}

const PROP_IDS = ['PropFR', 'PropRR', 'PropRL', 'PropFL'] as const;
type PropId = (typeof PROP_IDS)[number];

const HUB_Y = 0.02;
const PROP_Y = 0.033;

/**
 * Build a visible quad immediately. The glTF load is best-effort and must not
 * leave the group empty if it fails or if a prop node is missing.
 */
export function createDroneRig(): DroneRig {
  const group = new THREE.Group();
  group.name = 'drone';
  const fallback = buildFallback();
  group.add(fallback.root);
  const rig: DroneRig = {
    group,
    props: fallback.props,
    propAxis: 'y',
  };
  void loadGlb(rig, fallback.root);
  return rig;
}

function hubLayout(): { id: PropId; x: number; z: number }[] {
  const s = 0.11 / Math.sqrt(2);
  return [
    { id: 'PropFR', x: s, z: -s },
    { id: 'PropRR', x: s, z: s },
    { id: 'PropRL', x: -s, z: s },
    { id: 'PropFL', x: -s, z: -s },
  ];
}

function buildFallback(): { root: THREE.Group; props: THREE.Object3D[] } {
  const root = new THREE.Group();
  root.name = 'fallback-quad';

  const carbon = new THREE.MeshStandardMaterial({
    color: 0x2a2a2e,
    metalness: 0.5,
    roughness: 0.4,
  });
  const motorMetal = new THREE.MeshStandardMaterial({
    color: 0x8e949c,
    metalness: 0.78,
    roughness: 0.32,
  });
  const plastic = new THREE.MeshStandardMaterial({
    color: 0x1a1a1e,
    metalness: 0.04,
    roughness: 0.55,
  });
  const batteryMat = new THREE.MeshStandardMaterial({
    color: 0x2c2a28,
    metalness: 0.02,
    roughness: 0.86,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xe2b434,
    metalness: 0.05,
    roughness: 0.5,
  });
  const frontLed = new THREE.MeshStandardMaterial({
    color: 0xe8e8ea,
    emissive: 0xffffff,
    emissiveIntensity: 3,
    metalness: 0.1,
    roughness: 0.35,
  });
  const rearLed = new THREE.MeshStandardMaterial({
    color: 0x1f8a3e,
    emissive: 0x3dff78,
    emissiveIntensity: 2.6,
    metalness: 0.05,
    roughness: 0.4,
  });

  const plateGeo = new THREE.BoxGeometry(0.046, 0.004, 0.09);
  const bottom = new THREE.Mesh(plateGeo, carbon);
  bottom.position.y = 0.008;
  const top = new THREE.Mesh(plateGeo, carbon);
  top.position.y = 0.022;
  root.add(bottom, top);

  // X arms. +Y rotation sends local +Z toward +X+Z (RR/FL). -Y sends it toward -X+Z (FR/RL).
  const armGeo = new THREE.BoxGeometry(0.012, 0.006, 0.25);
  const armRr = new THREE.Mesh(armGeo, carbon);
  armRr.position.y = 0.016;
  armRr.rotation.y = Math.PI / 4;
  const armFr = new THREE.Mesh(armGeo, carbon);
  armFr.position.y = 0.016;
  armFr.rotation.y = -Math.PI / 4;
  root.add(armRr, armFr);

  const motorGeo = new THREE.CylinderGeometry(0.014, 0.015, 0.02, 16);
  const bellGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.006, 16);
  const bladeGeo = new THREE.BoxGeometry(0.011, 0.0016, 0.058);
  bladeGeo.translate(0, 0, 0.034);
  const hubGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.004, 12);
  const ledGeo = new THREE.SphereGeometry(0.0045, 10, 8);

  const props: THREE.Object3D[] = [];
  for (const hub of hubLayout()) {
    const motor = new THREE.Mesh(motorGeo, motorMetal);
    motor.position.set(hub.x, HUB_Y, hub.z);
    const bell = new THREE.Mesh(bellGeo, motorMetal);
    bell.position.set(hub.x, HUB_Y + 0.008, hub.z);
    root.add(motor, bell);

    // Origin is the shaft. Blades are children, so spinning this does not orbit.
    const prop = new THREE.Group();
    prop.name = hub.id;
    prop.position.set(hub.x, PROP_Y, hub.z);
    for (let blade = 0; blade < 3; blade += 1) {
      const mesh = new THREE.Mesh(bladeGeo, plastic);
      mesh.rotation.y = (blade * Math.PI * 2) / 3;
      prop.add(mesh);
    }
    prop.add(new THREE.Mesh(hubGeo, plastic));
    root.add(prop);
    props.push(prop);
  }

  const battery = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.014, 0.022), batteryMat);
  battery.position.set(0, 0.033, 0.002);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.002, 0.007), stripeMat);
  stripe.position.set(0, 0.041, 0.002);
  root.add(battery, stripe);

  // Cage sits behind the FPV eye (0, 0.04, -0.08) and is open toward -Z.
  const postGeo = new THREE.BoxGeometry(0.004, 0.028, 0.004);
  const leftPost = new THREE.Mesh(postGeo, carbon);
  leftPost.position.set(-0.016, 0.034, -0.052);
  const rightPost = new THREE.Mesh(postGeo, carbon);
  rightPost.position.set(0.016, 0.034, -0.052);
  const cageBar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.004, 0.004), carbon);
  cageBar.position.set(0, 0.046, -0.052);
  const cageLip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, 0.004), carbon);
  cageLip.position.set(0, 0.028, -0.044);
  const lens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.007, 0.01, 12),
    plastic,
  );
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 0.038, -0.06);
  root.add(leftPost, rightPost, cageBar, cageLip, lens);

  const noseLed = new THREE.Mesh(ledGeo, frontLed);
  noseLed.position.set(0, 0.024, -0.048);
  noseLed.castShadow = false;
  const tailLed = new THREE.Mesh(ledGeo, rearLed);
  tailLed.position.set(0, 0.024, 0.05);
  tailLed.castShadow = false;
  root.add(noseLed, tailLed);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.055, 6), plastic);
  antenna.position.set(0, 0.052, 0.028);
  root.add(antenna);

  root.traverse((obj: THREE.Object3D) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });
  noseLed.castShadow = false;
  tailLed.castShadow = false;

  return { root, props };
}

async function loadGlb(rig: DroneRig, fallback: THREE.Object3D): Promise<void> {
  try {
    const loader = new GLTFLoader();
    const gltfPromise =
      typeof loader.loadAsync === 'function'
        ? loader.loadAsync(publicAsset('/models/drone.glb'))
        : awaitLoad(loader, publicAsset('/models/drone.glb'));
    const [gltf, axis] = await Promise.all([gltfPromise, fetchPropAxis()]);
    const root = gltf?.scene;
    if (!root) return;
    if (rig.group.userData.disposed === true) {
      disposeHierarchy(root);
      return;
    }
    adoptLoaded(rig, fallback, root, axis);
  } catch {
    // Keep the procedural quad.
  }
}

function awaitLoad(loader: GLTFLoader, url: string): Promise<{ scene: THREE.Object3D }> {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

async function fetchPropAxis(): Promise<'x' | 'y' | 'z'> {
  try {
    const response = await fetch(publicAsset('/models/drone.meta.json'));
    if (!response.ok) return 'y';
    const data: unknown = await response.json();
    if (typeof data !== 'object' || data === null) return 'y';
    const axis = (data as { propAxis?: unknown }).propAxis;
    if (axis === 'x' || axis === 'y' || axis === 'z') return axis;
    return 'y';
  } catch {
    return 'y';
  }
}

function adoptLoaded(
  rig: DroneRig,
  fallback: THREE.Object3D,
  root: THREE.Object3D,
  axis: 'x' | 'y' | 'z',
): void {
  stripCamerasAndLights(root);
  const found = findProps(root);
  if (found.some((node) => node === null)) {
    disposeHierarchy(root);
    return;
  }
  fitToQuadSize(root);
  root.traverse((obj: THREE.Object3D) => {
    if (obj.isMesh) obj.castShadow = true;
  });
  if (rig.group.userData.disposed === true) {
    disposeHierarchy(root);
    return;
  }
  rig.group.remove(fallback);
  for (let i = 0; i < 4; i += 1) {
    const node = found[i];
    if (node) rig.props[i] = node;
  }
  rig.propAxis = axis;
  rig.group.add(root);
  disposeHierarchy(fallback);
}

function stripCamerasAndLights(root: THREE.Object3D): void {
  const drop: THREE.Object3D[] = [];
  root.traverse((obj: THREE.Object3D) => {
    if (obj === root) return;
    if (obj.isCamera || obj.isLight) drop.push(obj);
  });
  for (const obj of drop) obj.parent?.remove(obj);
}

function findProps(root: THREE.Object3D): (THREE.Object3D | null)[] {
  const buckets = new Map<PropId, THREE.Object3D[]>();
  for (const id of PROP_IDS) buckets.set(id, []);
  root.traverse((obj: THREE.Object3D) => {
    const matched = new Set<PropId>();
    for (const raw of candidateNames(obj)) {
      const id = canonicalProp(raw);
      if (id) matched.add(id);
    }
    for (const id of matched) buckets.get(id)?.push(obj);
  });
  return PROP_IDS.map((id) => rootMost(buckets.get(id) ?? []));
}

function candidateNames(obj: THREE.Object3D): string[] {
  const names: string[] = [];
  if (typeof obj.name === 'string' && obj.name.length > 0) names.push(obj.name);
  const stored = obj.userData?.name;
  if (typeof stored === 'string' && stored.length > 0 && stored !== obj.name) names.push(stored);
  return names;
}

/** Strip Blender ".001" suffixes and the glTF unique-name form "PropFR_1" / "PropFR001". */
function canonicalProp(raw: string): PropId | null {
  let name = raw.trim();
  let previous = '';
  while (name !== previous) {
    previous = name;
    name = name.replace(/\.\d+$/, '').replace(/_\d+$/, '');
  }
  for (const id of PROP_IDS) {
    if (name === id || name.endsWith(id)) return id;
  }
  for (const id of PROP_IDS) {
    if (name.startsWith(id) && /^\d+$/.test(name.slice(id.length))) return id;
  }
  return null;
}

function rootMost(nodes: THREE.Object3D[]): THREE.Object3D | null {
  if (nodes.length === 0) return null;
  let best = nodes[0];
  let bestDepth = depthOf(best);
  for (let i = 1; i < nodes.length; i += 1) {
    const depth = depthOf(nodes[i]);
    if (depth < bestDepth) {
      best = nodes[i];
      bestDepth = depth;
    }
  }
  return best;
}

function depthOf(obj: THREE.Object3D): number {
  let depth = 0;
  let parent = obj.parent;
  while (parent) {
    depth += 1;
    parent = parent.parent;
  }
  return depth;
}

function fitToQuadSize(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(maxDim) || maxDim === 0) return;
  if (maxDim > 5 || maxDim < 0.05) {
    root.scale.multiplyScalar(0.28 / maxDim);
    root.updateMatrixWorld(true);
  }
}

function disposeHierarchy(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((obj: THREE.Object3D) => {
    if (obj.geometry) geometries.add(obj.geometry);
    const material = obj.material;
    if (Array.isArray(material)) {
      for (const entry of material) {
        if (entry) materials.add(entry);
      }
    } else if (material) {
      materials.add(material);
    }
  });
  for (const geometry of geometries) {
    try {
      geometry.dispose();
    } catch {
      // Already disposed.
    }
  }
  for (const material of materials) {
    try {
      material.dispose();
    } catch {
      // Already disposed.
    }
  }
}
