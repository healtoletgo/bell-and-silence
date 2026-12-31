#!/usr/bin/env python3
# The app's own typefaces (src/fonts, woff2, Latin) as TTF for the Wear OS app, which Android can load.
# Needs fontTools; a woff2 is Brotli-packed, and Node's own zlib unpacks it, so nothing else is needed.
#   python3 scripts/watch-fonts.py     (run when a font in src/fonts changes; the TTFs are committed)
import pathlib
import subprocess
import sys
import types


def decompress(data):
    js = "process.stdout.write(require('node:zlib').brotliDecompressSync(require('node:fs').readFileSync(0)))"
    return subprocess.run(['node', '-e', js], input=data, stdout=subprocess.PIPE, check=True).stdout


# fontTools asks for a module named brotli
sys.modules['brotli'] = types.SimpleNamespace(decompress=decompress, MODE_FONT=2, error=subprocess.CalledProcessError)
from fontTools.ttLib import TTFont  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'android/wear/src/main/res/font'
OUT.mkdir(parents=True, exist_ok=True)
for source, name in [
    ('alegreya-latin-400-normal', 'alegreya_400'),
    ('alegreya-latin-500-normal', 'alegreya_500'),
    ('alegreya-sans-latin-400-normal', 'alegreya_sans_400'),
    ('alegreya-sans-latin-500-normal', 'alegreya_sans_500'),
]:
    font = TTFont(ROOT / f'src/fonts/{source}.woff2')
    font.flavor = None
    font.save(OUT / f'{name}.ttf')
    print(f'watch-fonts: {name}.ttf, {(OUT / f"{name}.ttf").stat().st_size} bytes')
