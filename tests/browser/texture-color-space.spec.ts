import { test, expect, seedProjects, type Page } from './fixtures';
import { readPixels, settleFrame } from './frames';
import { readFile } from 'node:fs/promises';

test.use({ viewport: { width: 844, height: 480 } });

// A colour texture and a material colour both hold sRGB colour data, so a wall
// textured with a plain fill of one colour must render like a wall painted that
// colour. A texture without an sRGB tag is read as linear: the textured wall
// then renders lighter and washed out under the tone mapper.
const COLOR = '#7a5230';

async function wallsProject(textured: boolean) {
  const fixture = JSON.parse(await readFile('tests/fixtures/top-down-framing.openplan.json', 'utf8'));
  const ground = fixture.floors.find((floor: { level: number }) => floor.level === 0);
  // Two joined walls enclose no room, so no photo floor texture loads.
  const walls = ground.walls.slice(0, 2).map((wall: Record<string, unknown>) => ({
    ...wall, color: COLOR, interiorColor: COLOR, exteriorColor: COLOR,
    // An unknown texture id falls back to a canvas filled with the wall colour.
    ...(textured ? { interiorTexture: 'plain-fill', exteriorTexture: 'plain-fill' } : {}),
  }));
  return { ...fixture, id: `${fixture.id}-${textured ? 'textured' : 'painted'}`, floors: [{ ...ground, walls, columns: [] }], activeFloorId: ground.id };
}

/** Open the project in the 3D view and return the RGBA pixels of a settled frame. */
async function renderWalls(page: Page, id: string): Promise<Buffer> {
  await page.goto(`/editor?id=${id}`);
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.waitForLoadState('networkidle');
  const canvas = page.getByRole('region', { name: '3D floor plan viewer' }).locator('canvas').last();
  await settleFrame(page, canvas);
  return (await readPixels(canvas)).data;
}

test('a colour texture renders like the same colour set on the material', async ({ page, request }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('o3d_tips_seen', JSON.stringify(['first-wall', 'first-furniture', 'first-3d', 'first-export', 'first-door']));
  });
  const painted = await wallsProject(false), textured = await wallsProject(true);
  await seedProjects(request, { [painted.id]: painted, [textured.id]: textured });
  const paintedPixels = await renderWalls(page, painted.id);
  const texturedPixels = await renderWalls(page, textured.id);

  expect(texturedPixels.length).toBe(paintedPixels.length);
  let changed = 0;
  for (let index = 0; index < paintedPixels.length; index += 4) {
    if (Math.max(Math.abs(paintedPixels[index] - texturedPixels[index]), Math.abs(paintedPixels[index + 1] - texturedPixels[index + 1]),
      Math.abs(paintedPixels[index + 2] - texturedPixels[index + 2])) > 16) changed++;
  }
  // Calibrated on chromium: 4.5% of pixels changed without the sRGB tag, 0% with it.
  expect(changed / (paintedPixels.length / 4)).toBeLessThan(0.01);
  expect(errors).toEqual([]);
});
