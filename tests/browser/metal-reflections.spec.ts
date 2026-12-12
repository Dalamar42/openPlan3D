import { test, expect, type Page } from './fixtures';
import { resolve } from 'node:path';

test.use({ viewport: { width: 844, height: 480 } });

// Mean colour of a 20 px square at the centre of the viewer canvas, read after
// the viewer's next frame. In the fixture's top-down view, that square is the
// top of a light grey fridge with the Metal finish.
async function metalTop(page: Page) {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const canvas = page.getByRole('region', { name: '3D floor plan viewer' }).locator('canvas').last();
  return canvas.evaluate((node: HTMLCanvasElement) => {
    const probe = document.createElement('canvas'); probe.width = node.width; probe.height = node.height;
    const ctx = probe.getContext('2d')!; ctx.drawImage(node, 0, 0);
    const { data } = ctx.getImageData(Math.floor(node.width / 2) - 10, Math.floor(node.height / 2) - 10, 20, 20);
    const sum = [0, 0, 0];
    for (let index = 0; index < data.length; index += 4) for (let channel = 0; channel < 3; channel++) sum[channel] += data[index + channel];
    const [red, green, blue] = sum.map(value => value / (data.length / 4));
    return { red, green, blue };
  });
}

// Metal has no diffuse colour: it shows only what it reflects. From straight
// above, a horizontal metal top reflects the sky's zenith, so its colour shows
// whether metal reflects an environment and whether that follows the sky.
test('metal reflects the sky and follows the time of day', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/editor');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import JSON', exact: true }).click();
  await (await chooser).setFiles(resolve('tests/fixtures/metal-finish.openplan.json'));
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Got it', exact: true })).toBeHidden({ timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Top-Down View', exact: true }).click();

  // Calibrated on chromium: blue minus red is 7 without an environment and 79 with the blue sky.
  const day = await metalTop(page);
  expect(day.blue - day.red).toBeGreaterThan(30);

  await page.getByRole('button', { name: 'Lighting Controls', exact: true }).click();
  await page.getByRole('button', { name: '🌇 evening', exact: true }).click();
  // The evening zenith is dark purple. Calibrated on chromium: the blue channel
  // falls from 210 to 98, but only to 206 if the environment keeps the day sky.
  const evening = await metalTop(page);
  expect(evening.blue).toBeLessThan(day.blue * 0.6);
  expect(errors).toEqual([]);
});
