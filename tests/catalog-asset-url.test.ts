import { expect, it, vi } from 'vitest';

// The three forms a catalog URL takes: an absolute URL from the client build,
// a root path from the server build or dev, and an unmapped file.
vi.mock('virtual:catalog-assets', () => ({ default: {
  '/models/chair.glb': 'https://plans.example/_app/immutable/assets/chair.abc123.glb',
  '/textures/oak.webp': '/_app/immutable/assets/oak.def456.webp',
} }));

it('keeps built absolute URLs and resolves root paths through the asset path', async () => {
  const { catalogAssetUrl } = await import('$lib/utils/catalogAssetUrl');
  expect(catalogAssetUrl('/models/chair.glb')).toBe('https://plans.example/_app/immutable/assets/chair.abc123.glb');
  expect(catalogAssetUrl('/textures/oak.webp')).toBe('/_app/immutable/assets/oak.def456.webp');
  expect(catalogAssetUrl('/models/unlisted.glb')).toBe('/models/unlisted.glb');
});
