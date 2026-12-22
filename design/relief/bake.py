import io
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from math import atan, cos, degrees, log, pi, radians, sinh, tan
from pathlib import Path
from uuid import uuid4

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / '_local' / 'dem'
OUT = ROOT / 'web' / 'public' / 'relief'
SOURCE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
REGION = (84.0, -18.0, 151.0, 18.0)
WORLD_MAX = 3
DETAIL_MAX = 6
SIZE = 256

THEMES = {
    'day': {
        'ramp': [(-9000, '#2f6073'), (-6500, '#3c7083'), (-4500, '#55889a'), (-2500, '#769fae'), (-900, '#94b9c2'), (-180, '#b2d1d3'), (-20, '#c3ddda'), (-1, '#cde3de'), (0, '#d3dabf'), (120, '#ced6bc'), (500, '#c1c8a5'), (1200, '#adb088'), (2200, '#a59c79'), (3200, '#b9ad93'), (4600, '#e8e2d4')],
        'shadow': '#23424c',
        'light': '#fffdf2',
        'land': (0.62, 0.5),
        'sea': (0.42, 0.3),
    },
    'night': {
        'ramp': [(-9000, '#050f15'), (-6500, '#07141b'), (-4500, '#0a1b23'), (-2500, '#0e242d'), (-900, '#132f39'), (-180, '#183a44'), (-20, '#1b404a'), (-1, '#1e444d'), (0, '#26332c'), (120, '#29372f'), (500, '#314236'), (1200, '#3f4d3d'), (2200, '#545a47'), (3200, '#737260'), (4600, '#a8a592')],
        'shadow': '#02070a',
        'light': '#b9cfc6',
        'land': (0.7, 0.3),
        'sea': (0.55, 0.16),
    },
}


def rgb(value):
    return np.array([int(value[i : i + 2], 16) for i in (1, 3, 5)], dtype=np.float32)


def column(lon, z):
    return (lon + 180) / 360 * 2**z


def row(lat, z):
    r = radians(lat)
    return (1 - log(tan(r) + 1 / cos(r)) / pi) / 2 * 2**z


def fetch(z, x, y):
    path = CACHE / f'{z}-{x}-{y}.png'
    if not path.exists():
        for attempt in range(4):
            try:
                data = urllib.request.urlopen(SOURCE.format(z=z, x=x, y=y), timeout=20).read()
                part = path.with_suffix(f'.{uuid4().hex}')
                part.write_bytes(data)
                part.replace(path)
                break
            except OSError:
                if attempt == 3:
                    raise
    pixels = np.asarray(Image.open(path).convert('RGB'), dtype=np.float32)
    return pixels[..., 0] * 256 + pixels[..., 1] + pixels[..., 2] / 256 - 32768


def mosaic(z, x0, y0, x1, y1):
    count = 2**z
    out = np.zeros(((y1 - y0) * SIZE, (x1 - x0) * SIZE), dtype=np.float32)
    jobs = [(x, y) for y in range(y0, y1) for x in range(x0, x1)]
    with ThreadPoolExecutor(24) as pool:
        for (x, y), tile in zip(jobs, pool.map(lambda j: fetch(z, j[0] % count, min(count - 1, max(0, j[1]))), jobs)):
            out[(y - y0) * SIZE : (y - y0 + 1) * SIZE, (x - x0) * SIZE : (x - x0 + 1) * SIZE] = tile
    return out


def shade(elevation, z, y0):
    rows = np.arange(elevation.shape[0]) / SIZE + y0
    lat = np.array([degrees(atan(sinh(pi * (1 - 2 * r / 2**z)))) for r in rows])
    metres = 40075016.7 * np.cos(np.radians(lat)) / (SIZE * 2**z)
    boost = 1.9 * 2 ** (0.62 * (9 - z))
    total = np.zeros_like(elevation)
    for sigma, weight in ((0.7, 0.6), (2.4, 0.4)):
        smooth = gaussian_filter(elevation, sigma)
        dy, dx = np.gradient(smooth)
        dx = dx / metres[:, None] * boost
        dy = dy / metres[:, None] * boost
        norm = np.sqrt(dx * dx + dy * dy + 1)
        for azimuth, part in ((315, 0.6), (270, 0.2), (0, 0.2)):
            a = radians(azimuth)
            lx, ly, lz = np.sin(a) * 0.72, -np.cos(a) * 0.72, 0.694
            total += weight * part * ((-dx * lx - dy * ly + lz) / norm - lz)
    return np.clip(total * 1.55, -1, 1)


def paint(elevation, light, theme):
    stops = np.array([s[0] for s in theme['ramp']], dtype=np.float32)
    colors = np.stack([rgb(s[1]) for s in theme['ramp']])
    base = np.stack([np.interp(elevation, stops, colors[:, c]) for c in range(3)], axis=-1)
    land = elevation >= 0
    dark = np.where(land, theme['land'][0], theme['sea'][0]) * np.clip(-light, 0, 1)
    bright = np.where(land, theme['land'][1], theme['sea'][1]) * np.clip(light, 0, 1)
    base += (rgb(theme['shadow']) - base) * dark[..., None]
    base += (rgb(theme['light']) - base) * bright[..., None]
    return np.clip(base, 0, 255).astype(np.uint8)


def bake(z):
    count = 2**z
    if z <= WORLD_MAX:
        x0, y0, x1, y1 = 0, 0, count, count
    else:
        west, south, east, north = REGION
        x0, x1 = int(column(west, z)), int(column(east, z)) + 1
        y0, y1 = int(row(north, z)), int(row(south, z)) + 1
    source = z + 1
    pad = 1
    top = y0 * 2 - pad
    elevation = mosaic(source, x0 * 2 - pad, top, x1 * 2 + pad, y1 * 2 + pad)
    light = shade(elevation, source, top)
    size = 0
    for name, theme in THEMES.items():
        image = paint(elevation, light, theme)
        for y in range(y0, y1):
            for x in range(x0, x1):
                px, py = (x - x0) * 512 + pad * SIZE, (y - y0) * 512 + pad * SIZE
                path = OUT / name / str(z) / str(x) / f'{y}.webp'
                path.parent.mkdir(parents=True, exist_ok=True)
                buffer = io.BytesIO()
                Image.fromarray(image[py : py + 512, px : px + 512]).save(buffer, 'WEBP', quality=72, method=5)
                path.write_bytes(buffer.getvalue())
                size += len(buffer.getvalue())
    print(z, (x0, y0, x1, y1), round(size / 1e6, 2), 'MB', flush=True)


CACHE.mkdir(parents=True, exist_ok=True)
for level in [int(a) for a in sys.argv[1:]] or range(DETAIL_MAX + 1):
    bake(level)
