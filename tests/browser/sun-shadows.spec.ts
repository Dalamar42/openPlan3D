import { test, expect } from './fixtures';
import { resolve } from 'node:path';

test.use({ viewport: { width: 844, height: 480 } });

// From straight above, a horizontal floor receives the same direct light from
// any sun azimuth. Only cast shadows move when the sun swings to the opposite
// side, so the share of changed pixels separates real shadows from flat light.
test('moving the sun moves the shadows that the walls cast on the floor', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/editor');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import JSON', exact: true }).click();
  await (await chooser).setFiles(resolve('tests/fixtures/top-down-framing.openplan.json'));
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Got it', exact: true })).toBeHidden({ timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Top-Down View', exact: true }).click();
  await page.getByRole('button', { name: 'Lighting Controls', exact: true }).click();
  await page.getByRole('slider', { name: /Sun Elevation/ }).fill('30');

  const canvas = page.getByRole('region', { name: '3D floor plan viewer' }).locator('canvas').last();
  const azimuth = page.getByRole('slider', { name: /Sun Position/ });
  // Read the WebGL canvas after the viewer's next frame. Each call returns the
  // share of pixels that changed by more than 24/255 since the previous call.
  const changedShare = async (degrees: number) => {
    await azimuth.fill(String(degrees));
    await expect(azimuth).toHaveValue(String(degrees));
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    return canvas.evaluate((node: HTMLCanvasElement) => {
      const probe = document.createElement('canvas'); probe.width = node.width; probe.height = node.height;
      const ctx = probe.getContext('2d')!; ctx.drawImage(node, 0, 0);
      const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
      const previous: Uint8ClampedArray | undefined = (window as any).__sunShadowFrame;
      (window as any).__sunShadowFrame = data;
      if (!previous) return 0;
      let changed = 0;
      for (let index = 0; index < data.length; index += 4) {
        if (Math.max(Math.abs(data[index] - previous[index]), Math.abs(data[index + 1] - previous[index + 1]),
          Math.abs(data[index + 2] - previous[index + 2])) > 24) changed++;
      }
      return changed / (data.length / 4);
    });
  };
  await changedShare(90);
  // Calibrated on chromium: 0.9% without shadows (wall sides only), 13.8% with them.
  expect(await changedShare(270)).toBeGreaterThan(0.02);
  expect(errors).toEqual([]);
});
