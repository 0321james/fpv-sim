// @ts-expect-error three@0.186 has no bundled declarations
import * as THREE from 'three';
// @ts-expect-error addon ships without type declarations
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
// @ts-expect-error addon ships without type declarations
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { publicAsset } from '../assets';
import { CITY_OFFSET, EXTRA_SITES } from '../world/city';

/** Mid-tones from the Blender procedural concrete. The glTF export dropped those node graphs. */
const TINT: Record<string, number> = {
  Concrete: 0x73685e,
  'Concrete Cream': 0xcdbfb0,
  'Concrete Stain': 0x463f3a,
  Court: 0xd8c8bb,
  'Metal Railing': 0x2c3032,
  'Roof Metal': 0xc3cacf,
  'Site Earth': 0x877257,
  'Site Road': 0x3c3b38,
  'Water Tank': 0x887f75,
};

function tintCityMaterial(material: THREE.Material): void {
  const standard = material as THREE.MeshStandardMaterial;
  if (!standard.isMeshStandardMaterial) return;
  const hex = TINT[standard.name];
  if (hex !== undefined) standard.color.setHex(hex);
  standard.emissive.setHex(0x000000);
  standard.emissiveIntensity = 0;
}

/**
 * Loads the walled city. The group is empty until the glTF arrives, so the
 * first frame still renders the sky and the street collision is already live.
 */
export function createCity(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'kwc';

  const draco = new DRACOLoader();
  draco.setDecoderPath(publicAsset('/draco/'));
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  const place = (url: string, offset: { x: number; y: number; z: number }, name: string) => {
    loader.load(
      url,
      (gltf: { scene: THREE.Group }) => {
        const root = gltf.scene;
        root.name = name;
        root.position.set(offset.x, offset.y, offset.z);
        root.traverse((obj: THREE.Object3D) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = false;
          mesh.receiveShadow = true;
          mesh.frustumCulled = true;
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const material of materials) tintCityMaterial(material);
        });
        group.add(root);
      },
      undefined,
      (error: unknown) => {
        console.error(name + ' failed to load', error);
      },
    );
  };
  place(publicAsset('/models/kwc.glb'), CITY_OFFSET, 'kwc-root');
  for (const site of EXTRA_SITES) place(publicAsset(site.file), site.offset, site.id);

  return group;
}
