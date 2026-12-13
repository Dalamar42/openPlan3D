import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('$lib/utils/catalogAssetUrl', () => ({ catalogAssetUrl: (path: string) => path }));
vi.mock('$app/paths', () => ({ base: '' }));

class TestImage {
  static requests: TestImage[] = [];
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 64;
  naturalHeight = 64;
  src = '';
  constructor() { TestImage.requests.push(this); }
}
const request = (file: string) => TestImage.requests.filter(image => image.src === `/textures/${file}`).at(-1)!;

beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(0);
  TestImage.requests = [];
  vi.stubGlobal('Image', TestImage);
  const context = new Proxy({}, { get: () => vi.fn() });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('gives a wall its maps only with its photo, and wakes the canvases once the photo shows', async () => {
  const textures = await import('$lib/utils/textureGenerator');
  const wake = vi.fn(), unsubscribe = textures.setTextureLoadCallback(wake);
  // The photo and both maps load in parallel; the wall shows its procedural fallback meanwhile.
  expect(textures.getWallSurface('red-brick', '#884422')?.maps).toBeNull();
  expect(textures.getWallSurface('red-brick', '#884422')?.maps).toBeNull();
  expect(TestImage.requests.map(image => image.src).sort())
    .toEqual(['/textures/arm-brick.webp', '/textures/brick.webp', '/textures/normal-brick.webp']);

  // Maps that arrive before the photo fit nothing on screen, so they wake nothing.
  request('normal-brick.webp').onload!();
  request('arm-brick.webp').onload!();
  expect(wake).not.toHaveBeenCalled();
  expect(textures.getWallSurface('red-brick', '#884422')?.maps).toBeNull();

  request('brick.webp').onload!();
  expect(wake).toHaveBeenCalledTimes(1);
  const surface = textures.getWallSurface('red-brick', '#884422');
  expect(surface?.canvas).toBe(textures.getWallTextureCanvas('red-brick', '#884422'));
  expect(surface?.maps).toEqual({ normal: request('normal-brick.webp'), arm: request('arm-brick.webp') });
  expect(TestImage.requests).toHaveLength(3);
  unsubscribe();
});

it('wakes the canvases when the last map arrives after the photo', async () => {
  const textures = await import('$lib/utils/textureGenerator');
  const wake = vi.fn(), unsubscribe = textures.setTextureLoadCallback(wake);
  expect(textures.getFloorSurface('walnut')).toBeNull();
  request('floor-walnut.webp').onload!();
  request('normal-floor-walnut.webp').onload!();
  expect(wake).toHaveBeenCalledTimes(1);
  expect(textures.getFloorSurface('walnut')?.maps).toBeNull();
  request('arm-floor-walnut.webp').onload!();
  expect(wake).toHaveBeenCalledTimes(2);
  expect(textures.getFloorSurface('walnut')?.maps?.arm).toBe(request('arm-floor-walnut.webp'));
  unsubscribe();
});

it('retries only the failed map, after the cooldown and not on every draw', async () => {
  const textures = await import('$lib/utils/textureGenerator');
  textures.getFloorSurface('hardwood');
  request('floor-light-oak.webp').onload!();
  request('arm-floor-light-oak.webp').onload!();
  request('normal-floor-light-oak.webp').onerror!();
  for (let i = 0; i < 10; i++) expect(textures.getFloorSurface('hardwood')?.maps).toBeNull();
  expect(TestImage.requests).toHaveLength(3);

  vi.advanceTimersByTime(30_001);
  expect(textures.getFloorSurface('hardwood')?.maps).toBeNull();
  expect(TestImage.requests).toHaveLength(4);
  request('normal-floor-light-oak.webp').onload!();
  expect(textures.getFloorSurface('hardwood')?.maps?.normal).toBe(TestImage.requests[3]);
  expect(textures.getFloorSurface('unknown-floor')).toBeNull();
});

it('draws in 2D without requesting the maps', async () => {
  const textures = await import('$lib/utils/textureGenerator');
  textures.getWallTextureCanvas('red-brick', '#888888');
  textures.getFloorTextureCanvas('slate');
  expect(TestImage.requests.map(image => image.src).sort()).toEqual(['/textures/brick.webp', '/textures/floor-slate.webp']);
});
