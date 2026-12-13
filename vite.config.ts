import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { renderLabAsset } from './tooling/render-lab-asset.ts';
import { catalogAssets } from './tooling/catalog-assets.mjs';

export default defineConfig({
	plugins: [
    {
      // Check when bundling starts, not when the config resolves: `svelte-kit
      // sync` resolves this config in build mode only to read the Kit options.
      name: 'require-production-build',
      apply: 'build',
      buildStart() {
        if (!this.environment.config.isProduction) {
          throw new Error('Production builds require NODE_ENV=production. Use NPM_CONFIG_INCLUDE=dev to install build tools.');
        }
      },
    },
    renderLabAsset(), catalogAssets(), tailwindcss(),
    // SvelteKit 3 removed the $lib alias; keep it until imports move to #lib.
    sveltekit({ adapter: adapter(), alias: { $lib: 'src/lib' } }),
  ]
});
