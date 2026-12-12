import { test, expect, seedProjects } from './fixtures';
import { readFile } from 'node:fs/promises';
import { observeGPU, gpu } from './gpu';

test.use({ viewport: { width: 844, height: 480 } });

// The walkthrough starts at the room centre and looks along -z. In this long,
// narrow room the floor and the side walls recede from the camera, so the
// viewer draws them at grazing angles.
async function corridorProject() {
  const project = JSON.parse(await readFile('tests/fixtures/connected-dimensions.openplan.json', 'utf8'));
  const floor = project.floors[0];
  const corners = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 3000 }, { x: 0, y: 3000 }];
  floor.walls.forEach((wall: Record<string, unknown>, index: number) => {
    Object.assign(wall, { start: corners[index], end: corners[(index + 1) % 4], texture: 'red-brick' });
  });
  floor.rooms[0] = { ...floor.rooms[0], floorTexture: 'light-oak', area: 120 };
  return { ...project, id: `${project.id}-corridor`, floors: [{ ...floor, doors: [], windows: [] }] };
}

test('floor and wall textures use the renderer maximum anisotropy', async ({ page, request }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('o3d_tips_seen', JSON.stringify(['first-wall', 'first-furniture', 'first-3d', 'first-export', 'first-door']));
  });
  await observeGPU(page);
  const project = await corridorProject();
  await seedProjects(request, { [project.id]: project });
  await page.goto(`/editor?id=${project.id}`);
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Enter Walkthrough Mode', exact: true }).click();

  const max: number = await page.evaluate(() => {
    // The same context that gpu() reports as connected and not lost: the 3D viewer's.
    const { gl } = (window as any).__gpuAudit.find((item: any) => item.canvas.isConnected && !item.gl.isContextLost());
    const extension = gl.getExtension('EXT_texture_filter_anisotropic');
    return extension ? gl.getParameter(extension.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 0;
  });
  test.skip(max <= 1, 'This browser has no anisotropic texture filtering.');
  // 15 tiled surface textures:
  // - 11 colour maps: the ground, the default floor, the room floor, and the
  //   interior and exterior sides of the 4 walls;
  // - 4 detail maps: the normal and AO/roughness maps of the brick and the oak
  //   photos, each one upload that all its surfaces share.
  // Each one is filtered at the context maximum. The labels and the sky keep
  // the default filtering.
  const viewerAnisotropy = async () => (await gpu(page)).find((entry: any) => entry.connected && !entry.lost)?.anisotropy;
  await expect.poll(viewerAnisotropy, { timeout: 30_000 }).toEqual(Array(15).fill(max));
  expect(errors).toEqual([]);
});
