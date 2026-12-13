import urls from 'virtual:catalog-assets';
import { asset } from '$app/paths';
import type { AssetPath } from '$app/types';

/** Production URLs contain a content hash; unchanged assets survive app releases in cache. */
export function catalogAssetUrl(path: string): string {
  const url = urls[path] ?? path;
  // The client build renders asset URLs as absolute URLs that already include the
  // base path. Root paths (dev, the server build, unmapped files) still need it.
  // Hashed output files are not in the static-file AssetPath type.
  return url.startsWith('/') ? asset(url.slice(1) as AssetPath) : url;
}
