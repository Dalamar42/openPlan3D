import { expect, it } from 'vitest';
import * as THREE from 'three';
import { reflectEnvironment } from '../src/lib/utils/metalReflections';
import { furnitureFinishes } from '../src/lib/utils/furnitureFinishes';

const box = new THREE.BoxGeometry();

it('gives the environment only to metal standard materials', () => {
  const environment = new THREE.Texture();
  const metal = new THREE.MeshStandardMaterial({ metalness: furnitureFinishes.Metal.metalness });
  const half = new THREE.MeshStandardMaterial({ metalness: 0.5 });
  const painted = new THREE.MeshStandardMaterial({ metalness: 0.1 });
  const basic = new THREE.MeshBasicMaterial();
  const root = new THREE.Group();
  root.add(new THREE.Mesh(box, metal), new THREE.Mesh(box, [painted, half]), new THREE.Mesh(box, basic));
  const versions = [metal, half, painted].map(material => material.version);

  reflectEnvironment(root, environment);

  expect(metal.envMap).toBe(environment);
  expect(half.envMap).toBe(environment);
  expect(painted.envMap).toBeNull();
  expect(basic.envMap).toBeNull();
  // A changed material recompiles; an unchanged one keeps its program.
  expect(metal.version).toBeGreaterThan(versions[0]);
  expect(painted.version).toBe(versions[2]);
});

it('leaves a material that already has the environment unchanged', () => {
  const environment = new THREE.Texture();
  const metal = new THREE.MeshStandardMaterial({ metalness: 1 });
  const root = new THREE.Mesh(box, metal);
  reflectEnvironment(root, environment);
  const version = metal.version;

  reflectEnvironment(root, environment);

  expect(metal.version).toBe(version);
});
