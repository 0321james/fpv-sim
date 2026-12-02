// three@0.186 publishes JavaScript only. Declaring the module from this file is
// rejected (TS2665: an untyped JS module cannot be augmented), so the imports
// are explicitly untyped.
// @ts-expect-error three@0.186 has no bundled declarations
import * as THREE from 'three';
// @ts-expect-error addon ships without type declarations
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Obstacle, RenderFrame, SimView } from '../types';
import { insideCity } from '../world/city';
import { LAUNCH, OBSTACLES } from '../world/track';
import { createCity } from './city';
import { createDroneRig } from './drone';
import { createGates, updateGateColors } from './gates';
import { createGround } from './ground';
import { createComposer } from './post';
import { createSky } from './sky';

const SUN_OFFSET = { x: 60, y: 90, z: 30 };
const CHASE_BACK = 2.4;
const CHASE_UP = 0.8;
const CHASE_DAMP = 6;
const MAX_DAMP_DT = 0.05;
const VIB_LIMIT = 0.0028;

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const PROP_SPIN = [-1, 1, -1, 1] as const;

type CylinderObstacle = Extract<Obstacle, { kind: 'cylinder' }>;
type AabbObstacle = Extract<Obstacle, { kind: 'aabb' }>;

/**
 * Synchronous view. The procedural quad is already parented when this returns;
 * the glTF swap happens later inside the rig and never blanks the first frame.
 */
export function createView(canvas: HTMLCanvasElement): SimView {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Shadow flags before any caster is added. DirectionalLight intensity in this
  // build is a unitless strength (the class example uses 0.5), not lux.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0xb7cbe0, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc3b7a8, 0.0035);
  scene.background = null;

  const fpv = new THREE.PerspectiveCamera(105, 1, 0.02, 4000);
  fpv.name = 'fpv';
  fpv.position.set(0, 0.04, -0.08);
  fpv.rotation.order = 'XYZ';

  const chase = new THREE.PerspectiveCamera(62, 1, 0.08, 4000);
  chase.name = 'chase';
  chase.fov = 62;

  const sun = new THREE.DirectionalLight(0xfff3df, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.02;
  const shadowCam = sun.shadow.camera;
  shadowCam.left = -45;
  shadowCam.right = 45;
  shadowCam.top = 45;
  shadowCam.bottom = -45;
  const sunReach = Math.hypot(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z);
  shadowCam.near = Math.max(1, sunReach - 70);
  shadowCam.far = sunReach + 80;
  shadowCam.updateProjectionMatrix();
  sun.position.set(LAUNCH.x + SUN_OFFSET.x, LAUNCH.y + SUN_OFFSET.y, LAUNCH.z + SUN_OFFSET.z);
  sun.target.position.set(LAUNCH.x, LAUNCH.y, LAUNCH.z);
  scene.add(sun);
  scene.add(sun.target);
  sun.target.updateMatrixWorld();

  const hemi = new THREE.HemisphereLight(0xb9d4ee, 0x3d4a28, 0.55);
  scene.add(hemi);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envTarget = pmrem.fromScene(room, 0.04);
  scene.environment = envTarget.texture;
  if ('environmentIntensity' in scene) scene.environmentIntensity = 0.85;
  disposeHierarchy(room);

  const sky = createSky();
  sky.castShadow = false;
  sky.receiveShadow = false;
  sky.traverse((obj: THREE.Object3D) => {
    obj.castShadow = false;
    obj.receiveShadow = false;
  });
  scene.add(sky);

  const ground = createGround();
  ground.receiveShadow = true;
  ground.castShadow = false;
  scene.add(ground);

  scene.add(createGates());
  scene.add(createCity());

  const owned = addScenery(scene);

  const rig = createDroneRig();
  scene.add(rig.group);
  rig.group.add(fpv);
  scene.add(chase);

  const initial = viewSize(canvas);
  renderer.setPixelRatio(initial.pixelRatio);
  renderer.setSize(initial.width, initial.height, false);
  const { composer, renderPass } = createComposer(renderer, scene, fpv);

  const bodyBack = new THREE.Vector3();
  const bodyUp = new THREE.Vector3();
  const chaseDesired = new THREE.Vector3();
  const chaseState = { ready: false };
  let disposed = false;
  let sized = { width: 0, height: 0, pixelRatio: 0 };

  const resize = (): void => {
    if (disposed) return;
    const next = viewSize(canvas);
    if (
      next.width === sized.width &&
      next.height === sized.height &&
      next.pixelRatio === sized.pixelRatio
    ) {
      return;
    }
    sized = next;
    const aspect = next.width / next.height;
    renderer.setPixelRatio(next.pixelRatio);
    renderer.setSize(next.width, next.height, false);
    const sizedComposer = composer as { setPixelRatio?: (pixelRatio: number) => void };
    if (typeof sizedComposer.setPixelRatio === 'function') sizedComposer.setPixelRatio(next.pixelRatio);
    composer.setSize(next.width, next.height);
    fpv.aspect = aspect;
    fpv.updateProjectionMatrix();
    chase.aspect = aspect;
    chase.updateProjectionMatrix();
  };

  const update = (frame: RenderFrame): void => {
    if (disposed) return;
    const { state, telemetry, dt } = frame;
    rig.group.position.set(state.position.x, state.position.y, state.position.z);
    // Quat is stored wxyz. Three.js Quaternion.set is xyzw.
    rig.group.quaternion.set(
      state.orientation.x,
      state.orientation.y,
      state.orientation.z,
      state.orientation.w,
    );

    const axis = rig.propAxis === 'x' ? AXIS_X : rig.propAxis === 'z' ? AXIS_Z : AXIS_Y;
    if (Number.isFinite(dt)) {
      for (let i = 0; i < rig.props.length; i += 1) {
        const omega = state.motorOmega[i];
        const prop = rig.props[i];
        if (!prop || !Number.isFinite(omega)) continue;
        const spin = i >= 0 && i < PROP_SPIN.length ? PROP_SPIN[i] : 1;
        prop.rotateOnAxis(axis, spin * omega * dt);
      }
    }

    poseFpv(fpv, frame);
    poseChase(chase, state.position, rig.group.quaternion, dt, bodyBack, bodyUp, chaseDesired, chaseState);

    renderPass.camera = telemetry.camera === 'chase' ? chase : fpv;

    if (
      Number.isFinite(state.position.x) &&
      Number.isFinite(state.position.y) &&
      Number.isFinite(state.position.z)
    ) {
      sun.position.set(
        state.position.x + SUN_OFFSET.x,
        state.position.y + SUN_OFFSET.y,
        state.position.z + SUN_OFFSET.z,
      );
      sun.target.position.set(state.position.x, state.position.y, state.position.z);
      sun.target.updateMatrixWorld();
    }

    updateGateColors(telemetry.gate);
    composer.render();
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    rig.group.userData.disposed = true;
    try {
      composer.dispose();
    } catch {
      // Already disposed.
    }
    scene.environment = null;
    try {
      envTarget.texture?.dispose();
    } catch {
      // Already disposed.
    }
    try {
      envTarget.dispose();
    } catch {
      // Already disposed.
    }
    try {
      pmrem.dispose();
    } catch {
      // Already disposed.
    }
    disposeGroundTexture(ground);
    for (const root of owned) disposeHierarchy(root);
    disposeHierarchy(rig.group);
    try {
      renderer.dispose();
    } catch {
      // Already disposed.
    }
  };

  resize();
  return { update, resize, dispose };
}

function viewSize(canvas: HTMLCanvasElement): { width: number; height: number; pixelRatio: number } {
  const fallbackW = typeof window !== 'undefined' ? window.innerWidth : 0;
  const fallbackH = typeof window !== 'undefined' ? window.innerHeight : 0;
  const width = Math.max(1, canvas.clientWidth || fallbackW || 1);
  const height = Math.max(1, canvas.clientHeight || fallbackH || 1);
  const device = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
  const pixelRatio = Math.min(Number.isFinite(device) && device > 0 ? device : 1, 1.5);
  return { width, height, pixelRatio };
}

function poseFpv(fpv: THREE.PerspectiveCamera, frame: RenderFrame): void {
  const time = Number.isFinite(frame.state.time) ? frame.state.time : 0;
  const throttle = Number.isFinite(frame.telemetry.throttle)
    ? Math.min(1, Math.max(0, frame.telemetry.throttle))
    : 0;
  const amp = Math.min(VIB_LIMIT, 0.0007 + throttle * 0.002);
  const tiltDeg = Number.isFinite(frame.tiltDeg) ? frame.tiltDeg : 0;
  fpv.position.set(0, 0.04, -0.08);
  // Positive X looks up. Set the whole euler so vibration does not accumulate.
  fpv.rotation.set(
    (tiltDeg * Math.PI) / 180 + shake(Math.sin(time * 71.3) * amp),
    shake(Math.sin(time * 54.7 + 1.2) * amp * 0.65),
    shake(Math.sin(time * 88.1 + 0.4) * amp * 0.45),
  );
  if (Number.isFinite(frame.fovDeg) && frame.fovDeg > 0 && fpv.fov !== frame.fovDeg) {
    fpv.fov = frame.fovDeg;
    fpv.updateProjectionMatrix();
  }
}

function shake(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(VIB_LIMIT, Math.max(-VIB_LIMIT, value));
}

function poseChase(
  chase: THREE.PerspectiveCamera,
  position: { x: number; y: number; z: number },
  quaternion: THREE.Quaternion,
  dt: number,
  bodyBack: THREE.Vector3,
  bodyUp: THREE.Vector3,
  desired: THREE.Vector3,
  state: { ready: boolean },
): void {
  const tight = insideCity(position.x, position.z);
  const back = tight ? 0.85 : CHASE_BACK;
  const up = tight ? 0.35 : CHASE_UP;
  bodyBack.set(0, 0, 1).applyQuaternion(quaternion);
  bodyUp.set(0, 1, 0).applyQuaternion(quaternion);
  desired.set(position.x, position.y, position.z);
  desired.addScaledVector(bodyBack, back);
  desired.addScaledVector(bodyUp, up);
  const finitePose =
    Number.isFinite(desired.x) &&
    Number.isFinite(desired.y) &&
    Number.isFinite(desired.z) &&
    Number.isFinite(position.x) &&
    Number.isFinite(position.y) &&
    Number.isFinite(position.z);
  if (!finitePose) return;
  if (!state.ready) {
    chase.position.copy(desired);
    state.ready = true;
  } else if (Number.isFinite(dt) && dt > 0) {
    const visualDt = Math.min(dt, MAX_DAMP_DT);
    const k = 1 - Math.exp(-CHASE_DAMP * visualDt);
    chase.position.lerp(desired, k);
  }
  chase.lookAt(position.x, position.y, position.z);
  if (chase.fov !== 62) {
    chase.fov = 62;
    chase.updateProjectionMatrix();
  }
}

function addScenery(scene: THREE.Scene): THREE.Object3D[] {
  const trees = OBSTACLES.filter(
    (obstacle: Obstacle): obstacle is CylinderObstacle =>
      obstacle.kind === 'cylinder' && obstacle.radius > 0.2 && !insideCity(obstacle.x, obstacle.z),
  );
  const rocks = OBSTACLES.filter(
    (obstacle: Obstacle): obstacle is AabbObstacle =>
      obstacle.kind === 'aabb' &&
      !insideCity((obstacle.minX + obstacle.maxX) * 0.5, (obstacle.minZ + obstacle.maxZ) * 0.5),
  );
  const owned: THREE.Object3D[] = [];
  if (trees.length > 0) {
    owned.push(buildTrunks(trees), buildCanopies(trees));
  }
  if (rocks.length > 0) owned.push(buildRocks(rocks));
  owned.push(buildMountains(), buildLaunchPad());
  for (const obj of owned) scene.add(obj);
  return owned;
}

function buildTrunks(trees: CylinderObstacle[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.85, 1, 1, 6),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 }),
    trees.length,
  );
  mesh.name = 'trunks';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const trunk = new THREE.Color(0x5a4030);
  const dark = trunk.clone().multiplyScalar(0.78);
  const light = trunk.clone().lerp(new THREE.Color(0x8d6a48), 0.45);
  paintInstances(mesh, trees.length, (i, dummy, color) => {
    const tree = trees[i];
    const trunkRadius = 0.1 + tree.radius * 0.12;
    const trunkHeight = tree.height * 0.42;
    dummy.position.set(tree.x, trunkHeight * 0.5, tree.z);
    dummy.rotation.set(0, hashUnit(i + 11) * Math.PI * 2, 0);
    dummy.scale.set(trunkRadius, trunkHeight, trunkRadius);
    color.lerpColors(dark, light, hashUnit(i));
  });
  return mesh;
}

function buildCanopies(trees: CylinderObstacle[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 7),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0 }),
    trees.length,
  );
  mesh.name = 'canopies';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const dark = new THREE.Color(0x1d4a28);
  const light = new THREE.Color(0x3f7a38);
  paintInstances(mesh, trees.length, (i, dummy, color) => {
    const tree = trees[i];
    const canopyHeight = tree.height * 0.72;
    const centerY = tree.height - canopyHeight * 0.5;
    dummy.position.set(tree.x, centerY, tree.z);
    dummy.rotation.set(0, hashUnit(i + 19) * Math.PI * 2, 0);
    dummy.scale.set(tree.radius, canopyHeight, tree.radius);
    color.lerpColors(dark, light, hashUnit(i + 3));
  });
  return mesh;
}

function buildRocks(rocks: AabbObstacle[]): THREE.InstancedMesh {
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  rockGeo.computeBoundingBox();
  const rockBox = rockGeo.boundingBox;
  const extent = rockBox ? Math.max(Math.abs(rockBox.min.y), Math.abs(rockBox.max.y)) : 1;
  const mesh = new THREE.InstancedMesh(
    rockGeo,
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    }),
    rocks.length,
  );
  mesh.name = 'rocks';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const dark = new THREE.Color(0x6b5e52);
  const light = new THREE.Color(0x8e7d6c);
  paintInstances(mesh, rocks.length, (i, dummy, color) => {
    const rock = rocks[i];
    const halfW = Math.max(0.05, (rock.maxX - rock.minX) * 0.5);
    const halfD = Math.max(0.05, (rock.maxZ - rock.minZ) * 0.5);
    const halfH = Math.max(0.05, rock.height * 0.5);
    dummy.position.set((rock.minX + rock.maxX) * 0.5, halfH, (rock.minZ + rock.maxZ) * 0.5);
    dummy.rotation.set(0, hashUnit(i + 29) * Math.PI * 2, 0);
    dummy.scale.set(halfW / extent, halfH / extent, halfD / extent);
    color.lerpColors(dark, light, hashUnit(i + 5));
  });
  return mesh;
}

function buildMountains(): THREE.InstancedMesh {
  const count = 20;
  const mesh = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 5),
    new THREE.MeshStandardMaterial({
      color: 0x6d7c8b,
      roughness: 1,
      metalness: 0,
      flatShading: true,
    }),
    count,
  );
  mesh.name = 'mountains';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const dark = new THREE.Color(0xc5c5c5);
  const light = new THREE.Color(0xffffff);
  paintInstances(mesh, count, (i, dummy, color) => {
    const angle = (i / count) * Math.PI * 2 + hashUnit(i) * 0.25;
    const ring = 214 + hashUnit(i + 3) * 18;
    let base = 26 + hashUnit(i + 5) * 14;
    if (ring - base < 192) base = ring - 192;
    const height = 42 + hashUnit(i + 9) * 50;
    dummy.position.set(Math.cos(angle) * ring, height * 0.5, Math.sin(angle) * ring);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(base, height, base);
    color.lerpColors(dark, light, hashUnit(i + 7));
  });
  return mesh;
}

function buildLaunchPad(): THREE.Mesh {
  const pad = new THREE.Mesh(
    new THREE.TorusGeometry(4.35, 0.035, 8, 48),
    new THREE.MeshStandardMaterial({ color: 0xc5ccd2, roughness: 0.42, metalness: 0.25 }),
  );
  pad.name = 'launch-pad';
  pad.rotation.x = Math.PI / 2;
  pad.position.set(LAUNCH.x, 0.04, LAUNCH.z);
  pad.receiveShadow = true;
  pad.castShadow = false;
  return pad;
}

function paintInstances(
  mesh: THREE.InstancedMesh,
  count: number,
  place: (index: number, dummy: THREE.Object3D, color: THREE.Color) => void,
): void {
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < count; i += 1) {
    dummy.position.set(0, 0, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    place(i, dummy, color);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

function hashUnit(index: number): number {
  let n = Math.imul(index + 1, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  n ^= n >>> 13;
  return (n >>> 0) / 4294967296;
}

function disposeGroundTexture(ground: THREE.Mesh): void {
  const materials = Array.isArray(ground.material) ? ground.material : [ground.material];
  for (const material of materials) {
    try {
      material?.map?.dispose();
    } catch {
      // Already disposed.
    }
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
