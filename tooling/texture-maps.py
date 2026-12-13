# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow==11.3.0"]
# ///
"""Derive the bundled surface maps from the ambientCG archives credited in CREDITS.md.

For each credited colour texture this writes two files beside it in static/textures:

  normal-<file>  the archive's NormalGL map
  arm-<file>     R = AmbientOcclusion (white when the archive has none),
                 G = Roughness, B = 0 (three.js reads aoMap.r and roughnessMap.g)

and records the archive and member SHA-256 of every source in docs/texture-provenance.json.

Usage: uv run tooling/texture-maps.py <archive-dir>
Archives missing from <archive-dir> are downloaded from ambientCG first.
"""

import hashlib
import io
import json
import re
import sys
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TEXTURES = ROOT / "static" / "textures"
PROVENANCE = ROOT / "docs" / "texture-provenance.json"
CREDIT = re.compile(r"^- `([^`]+)` — ([A-Za-z0-9]+) \(1K Color\)$", re.M)
# Half the 1K source: the maps shade detail under a colour map that carries the full resolution.
MAX_EDGE = 512
# Lossy like the colour maps: higher quality barely lowers the error, which chroma subsampling sets.
WEBP = {"quality": 85, "method": 6}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def download_url(asset: str) -> str:
    return f"https://ambientcg.com/get?file={asset}_1K-JPG.zip"


def archive(directory: Path, asset: str) -> Path:
    path = directory / f"{asset}_1K-JPG.zip"
    if not path.exists():
        url = download_url(asset)
        print(f"Downloading {url}")
        with urllib.request.urlopen(url, timeout=120) as response:
            data = response.read()
        # Cache only a real archive, so an error page is not reused on the next run.
        if not zipfile.is_zipfile(io.BytesIO(data)):
            sys.exit(f"{url} did not return a zip archive")
        path.write_bytes(data)
    return path


def member(zf: zipfile.ZipFile, name: str) -> tuple[Image.Image, dict] | None:
    if name not in zf.namelist():
        return None
    data = zf.read(name)
    return Image.open(io.BytesIO(data)), {"name": name, "sha256": sha256(data)}


def scaled(image: Image.Image, mode: str) -> Image.Image:
    image = image.convert(mode)
    factor = MAX_EDGE / max(image.size)
    if factor >= 1:
        return image
    return image.resize((round(image.width * factor), round(image.height * factor)), Image.LANCZOS)


def encode(image: Image.Image) -> bytes:
    out = io.BytesIO()
    image.save(out, "WEBP", **WEBP)
    return out.getvalue()


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    directory = Path(sys.argv[1])
    directory.mkdir(parents=True, exist_ok=True)
    credits = CREDIT.findall((TEXTURES / "CREDITS.md").read_text())
    assets, maps = {}, {}
    for colour, asset in credits:
        path = archive(directory, asset)
        archive_bytes = path.read_bytes()
        assets[asset] = {
            "sourceUrl": f"https://ambientcg.com/view?id={asset}",
            "downloadUrl": download_url(asset),
            "archiveSha256": sha256(archive_bytes),
        }
        with zipfile.ZipFile(io.BytesIO(archive_bytes)) as zf:
            normal = member(zf, f"{asset}_1K-JPG_NormalGL.jpg")
            roughness = member(zf, f"{asset}_1K-JPG_Roughness.jpg")
            occlusion = member(zf, f"{asset}_1K-JPG_AmbientOcclusion.jpg")
            if not normal or not roughness:
                sys.exit(f"{path.name} has no NormalGL or Roughness map")

            normal_image = scaled(normal[0], "RGB")
            g = scaled(roughness[0], "L")
            r = scaled(occlusion[0], "L") if occlusion else Image.new("L", g.size, 255)
            if r.size != g.size or normal_image.size != g.size:
                sys.exit(f"{path.name} maps differ in size")
            arm_image = Image.merge("RGB", (r, g, Image.new("L", g.size, 0)))

            for kind, image, members in (
                ("normal", normal_image, [normal[1]]),
                ("arm", arm_image, [m[1] for m in (occlusion, roughness) if m]),
            ):
                file = f"{kind}-{colour}"
                data = encode(image)
                (TEXTURES / file).write_bytes(data)
                maps[file] = {
                    "asset": asset,
                    "colorTexture": colour,
                    "kind": kind,
                    "archiveMembers": members,
                    "sha256": sha256(data),
                }

    provenance = {
        "version": 1,
        "verifiedOn": date.today().isoformat(),
        "method": "Derived by tooling/texture-maps.py from members of the official ambientCG 1K-JPG "
        f"archives, whose SHA-256 is recorded at download. Scaled to a {MAX_EDGE}px long edge "
        f"and stored as WebP at quality {WEBP['quality']}. Normal maps are the NormalGL member. ARM maps pack "
        "AmbientOcclusion into red (white when the archive has none) and Roughness into green.",
        "author": "ambientCG",
        "license": "CC0-1.0",
        "licenseUrl": "https://docs.ambientcg.com/license/",
        "assets": dict(sorted(assets.items())),
        "maps": dict(sorted(maps.items())),
    }
    PROVENANCE.write_text(json.dumps(provenance, indent=2) + "\n")
    print(f"Wrote {len(maps)} maps from {len(assets)} archives and {PROVENANCE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
