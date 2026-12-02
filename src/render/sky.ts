// @ts-ignore three@0.186.1 ships JavaScript without declaration files.
import * as THREE from "three";

const SUN_DIRECTION = new THREE.Vector3(60, 90, 30).normalize();

const vertexShader = /* glsl */ `
  varying vec3 vWorldDir;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldDir = worldPosition.xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;

  varying vec3 vWorldDir;

  void main() {
    float len2 = max(dot(vWorldDir, vWorldDir), 1e-6);
    vec3 dir = vWorldDir * inversesqrt(len2);
    float sunLen2 = max(dot(uSunDir, uSunDir), 1e-6);
    vec3 sunDir = uSunDir * inversesqrt(sunLen2);

    float zenithMix = smoothstep(0.0, 0.62, dir.y);
    vec3 color = mix(uHorizon, uZenith, zenithMix);

    float below = smoothstep(0.0, 0.4, -dir.y);
    color = mix(color, uHorizon * vec3(0.78, 0.72, 0.66), below);

    float sunDot = dot(dir, sunDir);
    float glow = pow(max(sunDot, 0.0), 280.0);
    float disc = smoothstep(0.9995, 0.9999, sunDot);
    color = mix(color, uSunColor, clamp(glow, 0.0, 1.0) * 0.8);
    color += uSunColor * disc * 0.65;

    gl_FragColor = vec4(color, 1.0);
  }
`;

/** World-locked sky dome. Not parented to the camera, so the horizon stays put. */
export function createSky(): THREE.Object3D {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uHorizon: { value: new THREE.Color("#e7c4a1") },
      uZenith: { value: new THREE.Color("#2f6cb5") },
      uSunColor: { value: new THREE.Color("#fff4d2") },
      uSunDir: { value: SUN_DIRECTION },
    },
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  material.fog = false;

  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 64, 32), material);
  sky.position.set(0, 0, 0);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  sky.castShadow = false;
  sky.receiveShadow = false;
  return sky;
}

// @ts-ignore Ambient stand-in. A resolving untyped JS module cannot be augmented (TS2665).
declare module "three" {
  export class Vector2 {
    constructor(x?: number, y?: number);
    x: number;
    y: number;
    set(x: number, y: number): this;
  }
  export class Vector3 {
    constructor(x?: number, y?: number, z?: number);
    x: number;
    y: number;
    z: number;
    set(x: number, y: number, z: number): this;
    normalize(): this;
  }
  export class Euler {
    x: number;
    y: number;
    z: number;
  }
  export class Color {
    constructor(color?: string | number);
    r: number;
    g: number;
    b: number;
    setHex(hex: number): this;
  }
  export class Object3D {
    position: Vector3;
    rotation: Euler;
    parent: Object3D | null;
    frustumCulled: boolean;
    renderOrder: number;
    castShadow: boolean;
    receiveShadow: boolean;
    add(...objects: Object3D[]): this;
  }
  export class BufferGeometry {
    dispose(): void;
  }
  export class SphereGeometry extends BufferGeometry {
    constructor(radius?: number, widthSegments?: number, heightSegments?: number);
  }
  export class PlaneGeometry extends BufferGeometry {
    constructor(width?: number, height?: number);
  }
  export class BoxGeometry extends BufferGeometry {
    constructor(width?: number, height?: number, depth?: number);
  }
  export class Material {
    fog: boolean;
    side: number;
    depthWrite: boolean;
    depthTest: boolean;
    transparent: boolean;
    opacity: number;
    dispose(): void;
  }
  export class ShaderMaterial extends Material {
    constructor(parameters?: object);
    uniforms: Record<string, { value: unknown }>;
  }
  export class MeshStandardMaterial extends Material {
    constructor(parameters?: object);
    color: Color;
    emissive: Color;
    emissiveIntensity: number;
    roughness: number;
    metalness: number;
    map: Texture | null;
  }
  export class Mesh extends Object3D {
    constructor(geometry?: BufferGeometry, material?: Material | Material[]);
    geometry: BufferGeometry;
    material: Material | Material[];
  }
  export class Group extends Object3D {
    constructor();
  }
  export class PointLight extends Object3D {
    constructor(color?: number | string, intensity?: number, distance?: number, decay?: number);
    color: Color;
    intensity: number;
    distance: number;
    decay: number;
    castShadow: boolean;
  }
  export class Texture {
    colorSpace: string;
    flipY: boolean;
    needsUpdate: boolean;
    dispose(): void;
  }
  export class CanvasTexture extends Texture {
    constructor(canvas: HTMLCanvasElement);
  }
  export const BackSide: number;
  export const DoubleSide: number;
  export const SRGBColorSpace: string;
}
