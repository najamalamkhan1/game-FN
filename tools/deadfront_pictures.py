"""The pictures of tools/blender/build_deadfront.py for the page: python -I tools/deadfront_pictures.py <work_dir>
foliage.webp: four squares, colour spread under the see-through parts (no dark or light rims); overcast.webp: the sky."""
import os, sys
import numpy as np
from PIL import Image
work, out = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models', 'deadfront')
def box(z, r): # the mean over 2r + 1 rows
    c = np.cumsum(np.pad(z.astype(np.float64), ((r + 1, r), (0, 0)), 'edge'), 0); return (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
S = 512; sheet = np.zeros((2 * S, 2 * S, 4), np.float32)
for name, (x, y) in {'twig_green': (0, 0), 'twig_dry': (1, 0), 'reeds': (0, 1), 'turf': (1, 1)}.items():
    a = np.asarray(Image.open(os.path.join(work, name + '.png')).convert('RGBA').resize((S, S), Image.LANCZOS)).astype(np.float32); a[:3, :, 3] = 0; a[:, :3, 3] = 0; a[:, -3:, 3] = 0
    solid = np.where(a[..., 3:] > 120, 1.0, 0.0); fill, w = a[..., :3] * solid, solid.copy()
    done = np.where(solid > 0, a[..., :3], 0); have = solid[..., 0] > 0
    for r in (1, 2, 4, 8, 16, 32, 64, 128): # nearest colours first
        blur = lambda z: box(box(z, r).T, r).T
        ww = blur(w[..., 0]); c = np.stack([blur(fill[..., k]) for k in range(3)], -1) / np.maximum(ww, 1e-5)[..., None]; new = ~have & (ww > 1e-3); done[new] = c[new]; have |= new
    sheet[y * S:(y + 1) * S, x * S:(x + 1) * S] = np.dstack([done, a[..., 3]])
Image.fromarray(np.clip(sheet, 0, 255).astype(np.uint8), 'RGBA').save(os.path.join(out, 'foliage.webp'), quality=88, method=6, exact=True)
Image.open(os.path.join(work, 'overcast.png')).convert('RGB').save(os.path.join(out, 'overcast.webp'), quality=88, method=6)
for f in ('foliage.webp', 'overcast.webp'): print(f, os.path.getsize(os.path.join(out, f)) // 1024, 'KB')
