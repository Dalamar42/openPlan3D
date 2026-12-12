import type { Page } from '@playwright/test';

// CI-only instrumentation of the browser's WebGL API. No app internals or debug
// hooks: retain contexts deliberately so GC cannot disguise missing teardown.
export async function observeGPU(page: Page) {
  await page.addInitScript(() => {
    const contexts: any[] = [];
    (window as any).__gpuAudit = contexts;
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: any[]) {
      const context = (getContext as any).apply(this, args);
      if (!context || !String(args[0]).startsWith('webgl') || contexts.some(item => item.gl === context)) return context;
      const entry: any = { gl: context, canvas: this, draws: 0, live: {}, created: {}, anisotropy: new Map() };
      contexts.push(entry);
      // Record the anisotropic filter level that each 2D texture sets. A texture
      // parameter applies to the texture bound on the active unit.
      let unit = context.TEXTURE0;
      const bound = new Map<number, any>();
      const activate = context.activeTexture.bind(context), bind = context.bindTexture.bind(context), parameter = context.texParameterf.bind(context);
      context.activeTexture = (texture: number) => { unit = texture; return activate(texture); };
      context.bindTexture = (target: number, texture: any) => { if (target === context.TEXTURE_2D) bound.set(unit, texture); return bind(target, texture); };
      context.texParameterf = (target: number, name: number, value: number) => {
        const texture = bound.get(unit);
        if (target === context.TEXTURE_2D && name === 0x84fe /* TEXTURE_MAX_ANISOTROPY_EXT */ && texture) entry.anisotropy.set(texture, value);
        return parameter(target, name, value);
      };
      for (const kind of ['Buffer', 'Texture', 'Program', 'Framebuffer', 'Renderbuffer']) {
        const objects = new Set(); entry.live[kind] = objects; entry.created[kind] = 0;
        const create = context[`create${kind}`].bind(context), remove = context[`delete${kind}`].bind(context);
        context[`create${kind}`] = (...args: any[]) => { const object = create(...args); if (object) { objects.add(object); entry.created[kind]++; } return object; };
        context[`delete${kind}`] = (object: any) => { objects.delete(object); return remove(object); };
      }
      for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const draw = context[name]?.bind(context);
        if (draw) context[name] = (...args: any[]) => { entry.draws++; return draw(...args); };
      }
      return context;
    } as typeof getContext;
  });
}
export async function gpu(page: Page) {
  return page.evaluate(() => (window as any).__gpuAudit.map((item: any) => ({
    connected: item.canvas.isConnected, lost: item.gl.isContextLost(), draws: item.draws,
    width: item.canvas.width, height: item.canvas.height, created: { ...item.created },
    live: Object.fromEntries(Object.entries(item.live).map(([key, objects]: [string, any]) => [key, objects.size])),
    // The anisotropy of each live texture that set one.
    anisotropy: [...item.anisotropy].filter(([texture]: [any, number]) => item.live.Texture.has(texture)).map(([, value]: [any, number]) => value),
  })));
}
