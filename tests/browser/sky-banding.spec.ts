import { test, expect, seedProjects } from './fixtures';
import { readPixels, settleFrame } from './frames';
import { readFile } from 'node:fs/promises';

test.use({ viewport: { width: 844, height: 480 } });

test('the night sky gradient renders without 8-bit bands', async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('o3d_tips_seen', JSON.stringify(['first-wall', 'first-furniture', 'first-3d', 'first-export', 'first-door']));
  });
  // An empty floor, so nothing stands between the camera and the sky.
  const fixture = JSON.parse(await readFile('tests/fixtures/top-down-framing.openplan.json', 'utf8'));
  const ground = fixture.floors.find((floor: { level: number }) => floor.level === 0);
  const project = { ...fixture, id: `${fixture.id}-sky`, floors: [{ ...ground, walls: [], columns: [] }], activeFloorId: ground.id };
  await seedProjects(request, { [project.id]: project });
  await page.goto(`/editor?id=${project.id}`);
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Lighting Controls', exact: true }).click();
  await page.getByRole('button', { name: /night/ }).click();
  await page.getByRole('button', { name: 'Lighting Controls', exact: true }).click();
  const canvas = page.getByRole('region', { name: '3D floor plan viewer' }).locator('canvas').last();
  const box = (await canvas.boundingBox())!;
  // Dragging up orbits the camera down to its lowest angle, which looks along the horizon.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.1, { steps: 10 });
  await page.mouse.up();
  await settleFrame(page, canvas);
  await testInfo.attach('night-sky', { body: await canvas.screenshot(), contentType: 'image/png' });

  // Average each row of a central strip in the top third of the frame, which shows only sky.
  const { data, width, height } = await readPixels(canvas);
  const x0 = Math.round(width * 0.25), x1 = Math.round(width * 0.75);
  const rows = Array.from({ length: Math.round(height / 3) }, (_, y) => {
    let sum = 0;
    for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) sum += data[(y * width + x) * 4 + c];
    return sum / (x1 - x0);
  });
  // The strip holds a gradient, not a flat colour.
  expect(Math.abs(rows[rows.length - 1] - rows[0])).toBeGreaterThan(3);
  // An 8-bit gradient quantises into bands of identical rows. A dithered one
  // changes from row to row. Calibrated on chromium: the canvas-texture sky had
  // bands 28 rows tall; the dithered sky has no two equal neighbouring rows.
  let longest = 1, run = 1;
  for (let y = 1; y < rows.length; y++) {
    run = rows[y] === rows[y - 1] ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  expect(longest).toBeLessThan(4);
  expect(errors).toEqual([]);
});
