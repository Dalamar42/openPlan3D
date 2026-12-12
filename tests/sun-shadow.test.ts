import { describe, expect, it } from 'vitest';
import { Box3, DirectionalLight, Vector3 } from 'three';
import { fitSunShadow, sunDirectionFrom } from '$lib/utils/sunShadow';

// The viewer's sun directions: the initial light, the slider defaults and each
// time-of-day preset (azimuth, elevation), including the near-horizon night sun.
const presets = [[135, 60], [90, 25], [180, 80], [270, 15], [0, 5]];
const directions = [
  new Vector3(500, 1200, 800),
  ...presets.map(([azimuth, elevation]) => sunDirectionFrom(azimuth, elevation)),
];
const scenes = [
  { name: 'furnished home', min: [-200, 0, -200], max: [2000, 280, 2000] },
  { name: 'plan drawn far from the origin', min: [4000, 0, 3000], max: [5200, 280, 4100] },
  { name: 'tall stack with basement', min: [-600, -425.5, -150], max: [1900, 2100, 1500] },
  { name: 'long building', min: [-15000, -50, -200], max: [15000, 450, 800] },
];

function shadowSpaceCorners(light: DirectionalLight, bounds: Box3) {
  // The renderer's own shadow update: light matrices first, then the camera.
  light.updateMatrixWorld();
  light.shadow.updateMatrices(light);
  const corners: Vector3[] = [];
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    corners.push(new Vector3(x, y, z).project(light.shadow.camera));
  }
  return corners;
}

describe('fitSunShadow', () => {
  for (const scene of scenes) it(`puts every corner of a ${scene.name} inside the shadow camera`, () => {
    const bounds = new Box3(new Vector3(...scene.min), new Vector3(...scene.max));
    for (const direction of directions) {
      const light = new DirectionalLight();
      fitSunShadow(light, bounds, direction);
      for (const corner of shadowSpaceCorners(light, bounds)) {
        expect(Math.abs(corner.x)).toBeLessThan(1);
        expect(Math.abs(corner.y)).toBeLessThan(1);
        expect(Math.abs(corner.z)).toBeLessThan(1);
      }
    }
  });

  it('keeps the ground under a low sun shadow inside the shadow camera', () => {
    const bounds = new Box3(new Vector3(-200, 0, -200), new Vector3(200, 280, 200));
    for (const direction of directions) {
      const light = new DirectionalLight();
      fitSunShadow(light, bounds, direction);
      light.updateMatrixWorld();
      light.shadow.updateMatrices(light);
      const toSun = direction.clone().normalize();
      // Where the shadow of each top corner meets the ground just below the content.
      for (const x of [bounds.min.x, bounds.max.x]) for (const z of [bounds.min.z, bounds.max.z]) {
        const top = new Vector3(x, bounds.max.y, z);
        const ground = top.addScaledVector(toSun, -(bounds.max.y - (bounds.min.y - 1)) / toSun.y);
        const projected = ground.project(light.shadow.camera);
        expect(Math.abs(projected.x)).toBeLessThan(1);
        expect(Math.abs(projected.y)).toBeLessThan(1);
        expect(Math.abs(projected.z)).toBeLessThan(1);
      }
    }
  });

  it('keeps a finite shadow camera for a horizon sun', () => {
    const light = new DirectionalLight();
    fitSunShadow(light, new Box3(new Vector3(0, 0, 0), new Vector3(400, 280, 400)), sunDirectionFrom(90, 0));
    expect(Number.isFinite(light.shadow.camera.far)).toBe(true);
  });

  it('shines along the requested direction without changing it', () => {
    const light = new DirectionalLight(), direction = new Vector3(500, 1200, 800);
    const bounds = new Box3(new Vector3(4000, 0, 3000), new Vector3(5200, 280, 4100));
    fitSunShadow(light, bounds, direction);
    expect(direction.toArray()).toEqual([500, 1200, 800]);
    expect(light.target.position.toArray()).toEqual(bounds.getCenter(new Vector3()).toArray());
    const shining = light.position.clone().sub(light.target.position).normalize();
    expect(shining.distanceTo(direction.clone().normalize())).toBeLessThan(1e-9);
  });

  it('turns compass angles into a unit vector toward the sun', () => {
    for (const [azimuth, elevation, expected] of [[0, 0, [0, 0, 1]], [90, 0, [1, 0, 0]], [0, 90, [0, 1, 0]]] as const) {
      const direction = sunDirectionFrom(azimuth, elevation);
      expect(direction.distanceTo(new Vector3(...expected))).toBeLessThan(1e-9);
    }
  });

  it('keeps a finite shadow camera for an empty floor', () => {
    const light = new DirectionalLight();
    fitSunShadow(light, new Box3(), new Vector3(0, 1, 0));
    const camera = light.shadow.camera;
    for (const value of [camera.left, camera.right, camera.top, camera.bottom, camera.near, camera.far]) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(camera.near).toBeGreaterThan(0);
    expect(camera.far).toBeGreaterThan(camera.near);
  });
});
