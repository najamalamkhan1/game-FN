"""Weathered planks for the crates (numpy, Pillow; no downloads): python tools/crate_wood.py
public/models/props/crate_wood.webp: eight boards lying one above the other, each its own; 2.4 m long, 15 cm wide"""
import os
import numpy as np
from PIL import Image, ImageFilter
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'models', 'props', 'crate_wood.webp')
W, B, K = 2048, 128, 8
R = np.random.default_rng(3)


def noise(h, w, power, ax, ay, low=0):
    fx, fy = np.meshgrid(np.fft.fftfreq(w) * w * ax, np.fft.fftfreq(h) * h * ay); f = np.hypot(fx, fy); f[0, 0] = 1
    a = f ** -power; a[f < low] = 0; a[0, 0] = 0; n = np.fft.ifft2(np.fft.fft2(R.normal(size=(h, w))) * a).real; return n / n.std()


step = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
rows = []
for k in range(K):
    y, x = np.mgrid[0:B, 0:W].astype(float)
    # the year rings, cut lengthways: lines that wander, and go round the knots
    bow = noise(B, W, 2.0, 1, 1.5) * 9 + noise(B, W, 1.6, 3, 3) * 1.4; d = y + bow + R.uniform(0, 90); knots = np.zeros((B, W)); ring = np.zeros((B, W))
    for _ in range(R.integers(2, 6)):
        cx, cy, r = R.uniform(0, W), R.uniform(18, B - 18), R.uniform(5, 13); q = np.hypot((x - cx) / 2.1, y - cy) / r
        d += np.sign(y - cy) * 15 * np.exp(-q / 1.5) * r / 9; knots = np.maximum(knots, 1 - step(.75, 1.15, q)); ring = np.maximum(ring, np.exp(-((q - 1.05) / .16) ** 2))
    wide = 8.5 + 3 * np.sin(y / 31 + k); t = (d / wide) % 1; late = step(.55, .93, t) * (1 - step(.94, 1, t))
    fibre = noise(B, W, .55, .9, .035, 2); pore = noise(B, W, .4, .6, .02, 30); tone = noise(B, W, 1.5, 1, 1)
    v = .40 + R.uniform(-.06, .06) - .10 * late + .035 * fibre + .022 * pore + .035 * tone
    grey = np.clip(.62 + R.uniform(-.2, .15) + .16 * tone, 0, 1)[..., None]
    c = v[..., None] * np.array([1.22, 1.0, .76]) * (1 - grey) + v[..., None] * np.array([1.02, 1.0, .95]) * grey
    crack = step(1.9, 2.35, noise(B, W, .9, 1, .03, 3) + .35 * late); c *= (1 - .68 * crack)[..., None]
    c = c * (1 - .55 * knots[..., None]) * np.array([1, .97, .93]) ** knots[..., None]; c *= (1 - .4 * ring)[..., None]
    stain = step(.5, 1.9, noise(B, W, 1.7, 1.3, 1)); c *= (1 - .33 * stain)[..., None]
    e = np.minimum(y, B - 1 - y); c *= (.52 + .48 * step(0, 5 + 2 * noise(B, W, 1.2, 1, 1), e))[..., None]; c *= (.72 + .28 * step(0, 14, np.minimum(x, W - 1 - x)))[..., None]
    for nx in (26, W - 26, W // 2 + int(R.integers(-20, 20))):                 # nails, and the rust they wept
        for ny in (int(B * .27), int(B * .73)):
            q = np.hypot(x - nx, y - ny); c = c * (1 - .75 * (1 - step(2.4, 3.8, q)))[..., None]; run = np.exp(-np.abs(x - nx) / 7) * np.exp(-np.abs(y - ny) / 16) * .5; c = c * (1 - run[..., None] * np.array([.35, .6, .75]))
    rows.append(c)
p = np.clip(np.concatenate(rows), 0, 1)
Image.fromarray((p * 255).astype(np.uint8)).save(OUT, quality=86, method=6); print(os.path.getsize(OUT) // 1024, 'KB', p.mean((0, 1)))
