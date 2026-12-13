import * as THREE from 'three';

/** A gradient colour stop: offset 0 is the zenith, 1 the nadir. */
export type SkyStop = readonly [offset: number, color: string];

const MAX_STOPS = 6;

const vertexShader = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  // Rotate with the camera but never translate, and sit on the far plane behind all geometry.
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = clip.xyww;
}`;

// The gradient is computed per pixel in float and dithered at output, so dark,
// slow gradients (dusk, night) do not quantise into visible 8-bit bands.
const fragmentShader = /* glsl */ `
#include <common>
#include <dithering_pars_fragment>
uniform vec3 colors[${MAX_STOPS}];
uniform float offsets[${MAX_STOPS}];
varying vec3 vDirection;
void main() {
  float t = 0.5 - asin(clamp(normalize(vDirection).y, -1.0, 1.0)) / PI;
  vec3 color = colors[0];
  for (int i = 1; i < ${MAX_STOPS}; i++) {
    float span = offsets[i] - offsets[i - 1];
    if (span > 0.0) color = mix(color, colors[i], clamp((t - offsets[i - 1]) / span, 0.0, 1.0));
  }
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <dithering_fragment>
}`;

/** A gradient sky drawn behind the scene from a unit sphere that rotates with the camera. */
export function createSkyDome(stops: readonly SkyStop[]) {
  const colors = Array.from({ length: MAX_STOPS }, () => new THREE.Color());
  const offsets = new Array<number>(MAX_STOPS).fill(1);
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, side: THREE.BackSide, depthWrite: false, dithering: true,
    uniforms: { colors: { value: colors }, offsets: { value: offsets } },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  // The unit sphere sits at the origin in model space; it must never take a pick.
  mesh.raycast = () => {};

  function setStops(next: readonly SkyStop[]) {
    if (!next.length || next.length > MAX_STOPS) throw new Error(`A sky needs 1 to ${MAX_STOPS} stops`);
    for (let i = 0; i < MAX_STOPS; i++) {
      // Unused slots repeat the last stop, which the shader skips as a zero-length span.
      const [offset, color] = next[Math.min(i, next.length - 1)];
      offsets[i] = offset;
      // Hex components read as linear, then tone mapped like the rest of the scene.
      colors[i].setStyle(color, THREE.LinearSRGBColorSpace);
    }
  }
  setStops(stops);
  return { mesh, setStops };
}
