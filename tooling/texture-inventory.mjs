import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { wallTextureFiles, floorTextureFiles, surfaceMapFiles } from '../src/lib/utils/textureFiles.ts';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/** Inventory colour textures from their local credits and surface maps from recorded archive evidence. */
export function textureInventory(root) {
  const creditsPath = 'static/textures/CREDITS.md', provenancePath = 'docs/texture-provenance.json';
  const credits = readFileSync(new URL(creditsPath, root), 'utf8');
  const provenance = JSON.parse(readFileSync(new URL(provenancePath, root), 'utf8'));
  const mappings = [...Object.entries(wallTextureFiles), ...Object.entries(floorTextureFiles)];
  const records = new Map();
  for (const match of credits.matchAll(/^- `([^`]+)` — ([A-Za-z0-9]+) \(1K Color\)$/gm)) {
    if (records.has(match[1])) throw new Error(`Duplicate texture credit: ${match[1]}`);
    records.set(match[1], match[2]);
  }
  const files = readdirSync(new URL('static/textures/', root)).filter(file => /\.(webp|png|jpe?g)$/i.test(file)).sort();
  const inventory = files.map(file => {
    const path = `static/textures/${file}`, bytes = readFileSync(new URL(path, root));
    const digest = sha256(bytes), map = provenance.maps[file];
    if (map && (map.sha256 !== digest || !provenance.assets[map.asset]?.archiveSha256 || !map.archiveMembers?.length
      || records.get(map.colorTexture) !== map.asset || surfaceMapFiles(map.colorTexture)[map.kind] !== file)) {
      throw new Error(`Surface map changed or provenance is incomplete: ${file}. Run tooling/texture-maps.py.`);
    }
    const colour = map ? map.colorTexture : file, sourceAssetId = records.get(colour);
    if (!sourceAssetId) throw new Error(`Missing texture credit: ${file}`);
    const materialIds = mappings.filter(([, mappedFile]) => mappedFile === colour).map(([id]) => id);
    return { path, bytes: bytes.length, sha256: digest, materialIds, sourceAssetId,
      creditsPath: map ? provenancePath : creditsPath,
      provenanceStatus: map ? 'derived-from-recorded-archive-members' : 'documented-locally-not-source-byte-verified' };
  });
  for (const file of [...records.keys(), ...Object.keys(provenance.maps)]) {
    if (!files.includes(file)) throw new Error(`Credited texture is missing: ${file}`);
  }
  for (const [, file] of mappings) {
    for (const required of [file, ...Object.values(surfaceMapFiles(file))]) {
      if (!files.includes(required)) throw new Error(`Mapped texture is missing: ${required}`);
    }
  }
  return inventory;
}
