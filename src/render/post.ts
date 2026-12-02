// @ts-ignore three@0.186.1 ships JavaScript without declaration files.
import * as THREE from "three";
// @ts-ignore Addon path is JavaScript; types are declared below.
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
// @ts-ignore Addon path is JavaScript; types are declared below.
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
// @ts-ignore Addon path is JavaScript; types are declared below.
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
// @ts-ignore Addon path is JavaScript; types are declared below.
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
// @ts-ignore Addon path is JavaScript; types are declared below.
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

/**
 * CopyShader in three 0.186 is GLSL1-style (texture2D / gl_FragColor / varying).
 * ShaderMaterial rewrites those to GLSL3; this pass matches that source style.
 * Corner vignette settles at 0.78 (above the 0.75 floor). Edge chroma is ~0.004 UV.
 */
const GradeShader = {
  name: "VignetteAberration",
  uniforms: {
    tDiffuse: { value: null },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;

    varying vec2 vUv;

    void main() {
      vec2 uv = clamp(vUv, 0.0, 1.0);
      vec2 centered = uv - vec2(0.5);
      float r2 = dot(centered, centered);

      float edge = smoothstep(0.16, 0.50, r2);
      vec2 shift = centered * (edge * 0.0055);
      vec2 uvR = clamp(uv + shift, 0.0, 1.0);
      vec2 uvB = clamp(uv - shift, 0.0, 1.0);

      float r = texture2D(tDiffuse, uvR).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uvB).b;
      float a = texture2D(tDiffuse, uv).a;

      float vig = mix(1.0, 0.78, smoothstep(0.10, 0.50, r2));
      vig = clamp(vig, 0.75, 1.0);

      gl_FragColor = vec4(vec3(r, g, b) * vig, a);
    }
  `,
};

export interface PostPipeline {
  composer: {
    render(deltaTime?: number): void;
    setSize(width: number, height: number): void;
    dispose(): void;
    addPass(pass: unknown): void;
  };
  renderPass: {
    camera: object;
  };
}

export function createComposer(renderer: object, scene: object, camera: object): PostPipeline {
  const composer = new EffectComposer(renderer as never);
  const renderPass = new RenderPass(scene as never, camera as never);
  composer.addPass(renderPass);

  const size = new THREE.Vector2(1, 1);
  const sized = renderer as { getSize?: (target: THREE.Vector2) => THREE.Vector2 };
  if (typeof sized.getSize === "function") {
    sized.getSize(size);
  }
  if (!(size.x > 0)) size.x = 1;
  if (!(size.y > 0)) size.y = 1;

  const bloom = new UnrealBloomPass(size, 0.22, 0.35, 0.85);
  bloom.strength = 0.22;
  bloom.radius = 0.35;
  bloom.threshold = 0.85;
  composer.addPass(bloom);

  composer.addPass(new ShaderPass(GradeShader, "tDiffuse"));
  composer.addPass(new OutputPass());

  return { composer, renderPass };
}

// @ts-ignore Ambient stand-in. A resolving untyped JS module cannot be augmented (TS2665).
declare module "three/addons/postprocessing/EffectComposer.js" {
  export class EffectComposer {
    constructor(renderer: object);
    addPass(pass: object): void;
    render(deltaTime?: number): void;
    setSize(width: number, height: number): void;
    dispose(): void;
  }
}

// @ts-ignore Ambient stand-in. A resolving untyped JS module cannot be augmented (TS2665).
declare module "three/addons/postprocessing/RenderPass.js" {
  export class RenderPass {
    constructor(scene: object, camera: object);
    camera: object;
    scene: object;
  }
}

// @ts-ignore Ambient stand-in. A resolving untyped JS module cannot be augmented (TS2665).
declare module "three/addons/postprocessing/UnrealBloomPass.js" {
  export class UnrealBloomPass {
    constructor(resolution: object, strength?: number, radius?: number, threshold?: number);
    strength: number;
    radius: number;
    threshold: number;
  }
}

// @ts-ignore Ambient stand-in. A resolving untyped JS module cannot be augmented (TS2665).
declare module "three/addons/postprocessing/OutputPass.js" {
  export class OutputPass {
    constructor();
  }
}

// @ts-ignore Ambient stand-in. A resolving untyped JS module cannot be augmented (TS2665).
declare module "three/addons/postprocessing/ShaderPass.js" {
  export class ShaderPass {
    constructor(shader: object, textureID?: string);
  }
}
