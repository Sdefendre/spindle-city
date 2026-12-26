#!/usr/bin/env python3
"""Repack embedded character textures as WebP without changing GLB rig data.

Run from the repository root with Python 3, Pillow and cwebp installed.
The bundled GLTFLoader supports EXT_texture_webp. Browsers that cannot
decode the compressed assets can still load the original GLBs.
"""
from __future__ import annotations

import argparse
import json
import shutil
import struct
import subprocess
import tempfile
import gzip
from pathlib import Path

from PIL import Image

JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942
TARGETS = (
    ('fall-river-player.glb', Path('dist/assets/models/fall-river-player.glb')),
    ('npc_woman_casual.glb', Path('dist/assets/models/npcs/npc_woman_casual.glb')),
    ('npc_man_workwear.glb', Path('dist/assets/models/npcs/npc_man_workwear.glb')),
)


def align(data: bytes) -> bytes:
    return data + b'\0' * ((-len(data)) % 4)


def read_glb(path: Path) -> tuple[dict, bytes]:
    raw = path.read_bytes()
    magic, version, total = struct.unpack_from('<III', raw)
    if magic != 0x46546C67 or version != 2 or total != len(raw):
        raise ValueError(f'{path} is not a complete GLB 2.0 file')
    offset, document, binary = 12, None, None
    while offset < len(raw):
        length, kind = struct.unpack_from('<II', raw, offset)
        data = raw[offset + 8:offset + 8 + length]
        if kind == JSON_CHUNK:
            document = json.loads(data.decode('utf-8').rstrip(' \0'))
        elif kind == BIN_CHUNK:
            binary = data
        offset += 8 + length
    if document is None or binary is None:
        raise ValueError(f'{path} has no JSON or binary chunk')
    return document, binary


def webp(payload: bytes, quality: int, max_size: int) -> bytes:
    """Use the local WebP encoder, retaining alpha when source PNG has it."""
    encoder = shutil.which('cwebp')
    if not encoder:
        raise RuntimeError('cwebp is required (install libwebp locally)')
    with tempfile.TemporaryDirectory(prefix='spindle-pack-') as folder:
        source, output = Path(folder) / 'source', Path(folder) / 'image.webp'
        source.write_bytes(payload)
        image_source = source
        with Image.open(source) as image:
            if max(image.size) > max_size:
                image.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
                image_source = Path(folder) / 'resized.png'
                image.save(image_source, format='PNG')
        subprocess.run(
            [encoder, '-quiet', '-q', str(quality), '-m', '6', str(image_source), '-o', str(output)],
            check=True,
        )
        return output.read_bytes()


def pack(source: Path, destination: Path, quality: int, max_size: int) -> tuple[int, int]:
    doc, binary = read_glb(source)
    views = doc['bufferViews']
    replacements: dict[int, bytes] = {}
    for image in doc.get('images', []):
        view_id = image.get('bufferView')
        if view_id is None:
            continue
        view = views[view_id]
        payload = binary[view.get('byteOffset', 0):view.get('byteOffset', 0) + view['byteLength']]
        replacements[view_id] = webp(payload, quality, max_size)
        image['mimeType'] = 'image/webp'

    rebuilt = bytearray()
    for index, view in enumerate(views):
        payload = replacements.get(index)
        if payload is None:
            start = view.get('byteOffset', 0)
            payload = binary[start:start + view['byteLength']]
        while len(rebuilt) % 4:
            rebuilt.append(0)
        view['byteOffset'] = len(rebuilt)
        view['byteLength'] = len(payload)
        rebuilt.extend(payload)
    doc['buffers'] = [{'byteLength': len(rebuilt)}]
    for field in ('extensionsUsed', 'extensionsRequired'):
        doc.setdefault(field, []).append('EXT_texture_webp')
    for texture in doc['textures']:
        texture.setdefault('extensions', {})['EXT_texture_webp'] = {'source': texture.pop('source')}
    encoded = json.dumps(doc, separators=(',', ':')).encode('utf-8')
    encoded += b' ' * ((-len(encoded)) % 4)
    binary_chunk = align(bytes(rebuilt))
    output = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(encoded) + 8 + len(binary_chunk))
    output += struct.pack('<II', len(encoded), JSON_CHUNK) + encoded
    output += struct.pack('<II', len(binary_chunk), BIN_CHUNK) + binary_chunk
    destination.parent.mkdir(parents=True, exist_ok=True)
    archive = gzip.compress(output, compresslevel=9, mtime=0)
    destination.write_bytes(archive)
    return source.stat().st_size, len(archive)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=Path('dist/assets/models/compact'))
    parser.add_argument('--quality', type=int, default=82, choices=range(1, 101))
    parser.add_argument('--max-size', type=int, default=1024, help='maximum texture edge, preserving aspect ratio')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    for name, relative in TARGETS:
        input_path = root / relative
        before, after = pack(input_path, args.out / (name + '.gz'), args.quality, args.max_size)
        print(f'{name}: {before / 1024:.1f} KiB -> {after / 1024:.1f} KiB compressed')


if __name__ == '__main__':
    main()
