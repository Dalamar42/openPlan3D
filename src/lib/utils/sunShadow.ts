import { Box3, DirectionalLight, Sphere, Vector3 } from 'three';
import { EMPTY_PLAN_BOUNDS } from '$lib/utils/frameScene';

/** Sine of a 5 degree sun elevation, the lowest time-of-day preset. */
const MIN_SHADOW_SINE = Math.sin(5 * Math.PI / 180);

/** Unit vector toward the sun for a compass azimuth and an elevation, in degrees. */
export function sunDirectionFrom(azimuth: number, elevation: number, target = new Vector3()) {
  const az = azimuth * Math.PI / 180, el = elevation * Math.PI / 180;
  return target.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
}

/**
 * Aim a directional light at the content and size its orthographic shadow
 * camera to the content's bounding sphere. Three's default shadow camera spans
 * only 10 x 10 x 500 units, so without this fit the plan falls outside the
 * shadow map and the light casts no shadows.
 */
export function fitSunShadow(light: DirectionalLight, bounds: Box3, direction: Vector3) {
  const box = bounds.isEmpty() ? EMPTY_PLAN_BOUNDS : bounds;
  const sphere = box.getBoundingSphere(new Sphere());
  const radius = Math.max(sphere.radius, 1);
  const toSun = direction.clone().normalize();
  // Keep the light one radius outside the sphere, so every caster lies between
  // a positive near plane and the far plane.
  const distance = radius * 2;
  // A low sun throws shadows onto the ground beyond the sphere. The shader
  // treats a receiver past the far plane as lit, so extend the far plane by the
  // longest shadow from the top of the content to the ground just below it.
  // Below the lowest preset elevation the shadow is cut at that length.
  const drop = box.max.y - box.min.y + 1;
  const shadowLength = drop / Math.max(toSun.y, MIN_SHADOW_SINE);
  // The target is not in the scene graph, so the renderer never updates it.
  light.target.position.copy(sphere.center);
  light.target.updateMatrixWorld();
  light.position.copy(sphere.center).addScaledVector(toSun, distance);
  const camera = light.shadow.camera;
  camera.left = -radius;
  camera.right = radius;
  camera.top = radius;
  camera.bottom = -radius;
  camera.near = distance - radius;
  camera.far = distance + radius + shadowLength;
  camera.updateProjectionMatrix();
}
