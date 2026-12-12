import * as THREE from 'three';

/** A standard material at or above this metalness counts as metal. */
const METAL_THRESHOLD = 0.5;

/** Give each metal material under `root` the environment map, so it reflects
 * the environment. Metal shows almost only what it reflects, so without one it
 * renders dark. Other materials keep no environment map: on them it would add
 * diffuse light that the scene's lights already give, and cost a lookup per pixel. */
export function reflectEnvironment(root: THREE.Object3D, environment: THREE.Texture) {
  root.traverse(child => {
    const material = (child as THREE.Mesh).material;
    if (!material) return;
    for (const item of Array.isArray(material) ? material : [material]) {
      if (!(item instanceof THREE.MeshStandardMaterial) || item.metalness < METAL_THRESHOLD || item.envMap === environment) continue;
      item.envMap = environment;
      // The shader program changes when a material gains an environment map.
      item.needsUpdate = true;
    }
  });
}
