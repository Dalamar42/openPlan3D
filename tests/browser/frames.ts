import { expect, type Locator, type Page } from '@playwright/test';

/** Wait until the 3D camera stops easing: two consecutive frames of the canvas match. */
export async function settleFrame(page: Page, canvas: Locator) {
  await expect(async () => {
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await canvas.evaluate((node: HTMLCanvasElement) => {
      const frame = node.toDataURL(), settled = frame === (window as any).__settledFrame;
      (window as any).__settledFrame = frame;
      return settled;
    })).toBe(true);
  }).toPass({ timeout: 30_000 });
}

/** The RGBA pixels of a canvas, row by row. */
export async function readPixels(canvas: Locator): Promise<{ data: Buffer; width: number; height: number }> {
  const { pixels, width, height } = await canvas.evaluate((node: HTMLCanvasElement) => {
    const probe = document.createElement('canvas'); probe.width = node.width; probe.height = node.height;
    const ctx = probe.getContext('2d')!; ctx.drawImage(node, 0, 0);
    const { data } = ctx.getImageData(0, 0, node.width, node.height);
    let binary = '';
    for (let index = 0; index < data.length; index += 0x8000) binary += String.fromCharCode(...data.subarray(index, index + 0x8000));
    return { pixels: btoa(binary), width: node.width, height: node.height };
  });
  return { data: Buffer.from(pixels, 'base64'), width, height };
}
