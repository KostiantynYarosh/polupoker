"""Собирает спрайт дилера из анимаций Homura Companion.

    python scripts/homura.py F:\\Projects\\prototype-00

Читает assets/*.ase, пишет src/client/art/homura.webp и homura.json. Нужен Pillow.
Запускать, только если поменялись сами анимации: готовые файлы лежат в репозитории.
"""
import json
import struct
import sys
import zlib
from pathlib import Path

from PIL import Image

CELL_W, CELL_H = 156, 240  # по пояс: ниже в панель чата не помещается
HEAD = 120  # выше этой строки голова в худи и без него совпадает
COLS = 10
ART = Path(__file__).resolve().parent.parent / 'src' / 'client' / 'art'

CLIPS = {
    'idle': 'idle/idle-breathing',
    'talk': 'emotions/talking/talking',
    'blush': 'emotions/blushed/idle-blushed',
    'sideEye': 'idle/idle-side-eye',
    'hop': 'idle/idle-tipy-toes',
    'yawn': 'idle/idle-yawn',
    'cube': 'idle/idle-rubics-cube',
    'earLeft': 'idle/idle-move-left-ear',
    'earRight': 'idle/idle-move-right-ear',
    'hoodieOn': 'idle/idle-hoodie',
    'hoodieIdle': 'idle/idle-hoodie-breathing',
}
# в них двигается только голова, поэтому их можно повторить и в худи
HEAD_ONLY = {'talk': 'hoodieTalk', 'blush': 'hoodieBlush', 'earLeft': 'hoodieEarLeft', 'earRight': 'hoodieEarRight'}


def load(path: Path) -> list[tuple[Image.Image, int]]:
    """Кадры .ase с длительностью в мс. Формат: github.com/aseprite/aseprite/blob/main/docs/ase-file-specs.md"""
    data = path.read_bytes()
    magic, count, width, height, depth = struct.unpack_from('<5H', data, 4)
    if magic != 0xA5E0 or depth != 32:
        raise SystemExit(f'{path}: нужен файл Aseprite в режиме RGBA')
    visible: list[bool] = []
    frames = []
    pos = 128
    for _ in range(count):
        size, _, old_chunks, ms, _, chunks = struct.unpack_from('<IHHHHI', data, pos)
        at, pos = pos + 16, pos + size
        cels = {}
        for _ in range(chunks or old_chunks):
            size, kind = struct.unpack_from('<IH', data, at)
            body, at = at + 6, at + size
            if kind == 0x2004:
                visible.append(bool(data[body] & 1))
            elif kind == 0x2005:
                layer, x, y, opacity, cel = struct.unpack_from('<HhhBH', data, body)
                if cel == 1:  # тот же рисунок, что в другом кадре
                    linked = frames[struct.unpack_from('<H', data, body + 16)[0]][0]
                    if layer in linked:
                        cels[layer] = linked[layer]
                    continue
                w, h = struct.unpack_from('<2H', data, body + 16)
                raw = data[body + 20:at]
                image = Image.frombytes('RGBA', (w, h), (zlib.decompress(raw) if cel == 2 else raw)[:w * h * 4])
                if opacity < 255:
                    image.putalpha(image.getchannel('A').point(lambda a, o=opacity: a * o // 255))
                cels[layer] = (image, x, y)
        frames.append((cels, ms))

    out = []
    for cels, ms in frames:
        canvas = Image.new('RGBA', (width, height))
        for layer in sorted(cels):
            if visible[layer]:
                image, x, y = cels[layer]
                over = Image.new('RGBA', canvas.size)
                over.paste(image, (x, y))
                canvas = Image.alpha_composite(canvas, over)
        cell = Image.new('RGBA', (CELL_W, CELL_H))
        cell.paste(canvas, ((CELL_W - width) // 2, 0))
        out.append((cell, ms))
    return out


def main() -> None:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding='utf-8')  # консоль Windows не всегда знает кириллицу
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    assets = Path(sys.argv[1]) / 'assets'
    clips = {name: load(assets / f'{file}.ase') for name, file in CLIPS.items()}

    hoodie = clips['hoodieIdle'][0][0]
    plain = clips['idle'][0][0]
    top = (0, 0, CELL_W, HEAD)
    if hoodie.crop(top).tobytes() != plain.crop(top).tobytes():
        raise SystemExit('Голова в худи больше не совпадает с обычной, речь в худи так не собрать')
    for name, dressed in HEAD_ONLY.items():
        clips[dressed] = []
        for frame, ms in clips[name]:
            below = (0, HEAD, CELL_W, CELL_H)
            if frame.crop(below).tobytes() != plain.crop(below).tobytes():
                raise SystemExit(f'{name}: двигается не только голова')
            mixed = hoodie.copy()
            mixed.paste(frame.crop(top), (0, 0))
            clips[dressed].append((mixed, ms))

    cells: dict[bytes, int] = {}
    images = []
    timing = {}
    for name, frames in clips.items():
        timing[name] = []
        for frame, ms in frames:
            key = frame.tobytes()
            if key not in cells:
                cells[key] = len(images)
                images.append(frame)
            timing[name].append([cells[key], ms])

    sheet = Image.new('RGBA', (CELL_W * COLS, CELL_H * -(-len(images) // COLS)))
    for i, image in enumerate(images):
        sheet.paste(image, (i % COLS * CELL_W, i // COLS * CELL_H))
    sheet.save(ART / 'homura.webp', lossless=True, quality=100, method=6)

    rows = ',\n'.join(f'    {json.dumps(name)}: {json.dumps(frames, separators=(",", ":"))}' for name, frames in timing.items())
    (ART / 'homura.json').write_text(f'{{\n  "w": {CELL_W}, "h": {CELL_H}, "cols": {COLS},\n  "clips": {{\n{rows}\n  }}\n}}\n', encoding='utf-8', newline='\n')
    print(f'{len(images)} кадров, лист {sheet.width}x{sheet.height}, {(ART / "homura.webp").stat().st_size // 1024} КБ')


if __name__ == '__main__':
    main()
