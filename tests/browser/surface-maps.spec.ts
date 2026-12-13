import { test, expect, seedProjects, type Page } from './fixtures';
import { readPixels, settleFrame } from './frames';
import { readFile } from 'node:fs/promises';

test.use({ viewport: { width: 844, height: 480 } });

const MAPS = /\/(normal|arm)-[\w-]+\.[\w-]+\.webp$/;

/** A furnished room with a photo floor and photo walls. */
async function furnishedRoom(id: string) {
  const project = JSON.parse(await readFile('tests/fixtures/connected-dimensions.openplan.json', 'utf8'));
  const floor = project.floors[0];
  floor.rooms[0].floorTexture = 'walnut';
  for (const wall of floor.walls) Object.assign(wall, { interiorTexture: 'exposed-brick', exteriorTexture: 'exposed-brick' });
  const item = (n: number, catalogId: string, x: number, y: number, rotation = 0) => ({
    id: `00000000-0000-4000-8000-00000000200${n}`, catalogId, position: { x, y }, rotation, scale: { x: 1, y: 1, z: 1 },
  });
  floor.furniture = [item(0, 'sofa', 300, 330, 180), item(1, 'dining_table', 300, 140), item(2, 'chair', 230, 140, 90),
    item(3, 'chair', 370, 140, 270), item(4, 'bookshelf', 60, 200, 90)];
  return { ...project, id, name: id };
}

/** Open the project in the 3D view, move up to a wall, and return the RGBA pixels of a settled frame. */
async function render(page: Page, id: string): Promise<Buffer> {
  await page.goto(`/editor?id=${id}`);
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.waitForLoadState('networkidle');
  const canvas = page.getByRole('region', { name: '3D floor plan viewer' }).locator('canvas').last();
  await settleFrame(page, canvas);
  // From the overview a brick is a few pixels wide and mipmapping flattens its
  // normals. Close up, the maps shade each brick and mortar joint.
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -200);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.3, { steps: 10 });
  await page.mouse.up();
  await settleFrame(page, canvas);
  await test.info().attach(id, { body: await canvas.screenshot(), contentType: 'image/png' });
  return (await readPixels(canvas)).data;
}

test('photo floors and walls are shaded by their normal and AO/roughness maps', async ({ page, request }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('o3d_tips_seen', JSON.stringify(['first-wall', 'first-furniture', 'first-3d', 'first-export', 'first-door']));
  });
  const flat = await furnishedRoom('surface-maps-blocked'), shaded = await furnishedRoom('surface-maps-loaded');
  await seedProjects(request, { [flat.id]: flat, [shaded.id]: shaded });

  // A failed map leaves its material on the colour photo alone.
  await page.route(MAPS, route => route.abort('failed'));
  const flatPixels = await render(page, flat.id);
  await page.unrouteAll();

  const maps: string[] = [];
  page.on('requestfinished', req => { if (MAPS.test(req.url())) maps.push(req.url().replace(/^.*\/([a-z-]+)\.[\w-]+\.webp$/, '$1')); });
  const shadedPixels = await render(page, shaded.id);
  // Only the two textures in use fetch their maps, each pair once.
  expect(maps.sort()).toEqual(['arm-exposed-brick', 'arm-floor-walnut', 'normal-exposed-brick', 'normal-floor-walnut']);

  expect(shadedPixels.length).toBe(flatPixels.length);
  let changed = 0;
  for (let index = 0; index < flatPixels.length; index += 4) {
    if (Math.max(Math.abs(flatPixels[index] - shadedPixels[index]), Math.abs(flatPixels[index + 1] - shadedPixels[index + 1]),
      Math.abs(flatPixels[index + 2] - shadedPixels[index + 2])) > 8) changed++;
  }
  // Calibrated on chromium: 15% of the close-up changed when the maps loaded.
  expect(changed / (flatPixels.length / 4)).toBeGreaterThan(0.05);
  expect(errors).toEqual([]);
});
