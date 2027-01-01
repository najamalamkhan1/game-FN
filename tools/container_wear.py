"""What twenty years at sea and in the open did to a container's paint, and its lettering (numpy, Pillow; no downloads):
  python tools/container_wear.py
public/models/props/container_wear.webp: 6 x 2.6 m, goes round sideways. r: rust broken through, g: rust run down by the rain, b: dirt
public/models/props/container_ink.webp: four rows (blue, green, red, grey), each 12 x 2.6 m: names of firms that do not exist, numbers"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, 'public', 'models', 'props')
W, H, N = 2048, 888, 22
R = np.random.default_rng(5)


def noise(power, ax=1.0, ay=1.0, low=0.0):
    """grey noise that goes round, 0 +- 1; ax, ay: stretched along x, y"""
    fx, fy = np.meshgrid(np.fft.fftfreq(W) * W * ax * .5, np.fft.fftfreq(H) * H * ay * .5 * W / H)
    f = np.hypot(fx, fy); f[0, 0] = 1; a = f ** -power; a[f < low] = 0; a[0, 0] = 0
    n = np.fft.ifft2(np.fft.fft2(R.normal(size=(H, W))) * a).real
    return n / n.std()


def blur(a, s, sy=None):
    fx, fy = np.meshgrid(np.fft.fftfreq(W), np.fft.fftfreq(H)); sy = s if sy is None else sy
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * np.pi ** 2 * ((fx * s) ** 2 + (fy * sy) ** 2))).real


step = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
y = (1 - (np.arange(H) + .5) / H)[:, None] * np.ones((1, W))           # height, 0 at the ground
fold = ((np.arange(W) + .5) / W * N) % 1                                 # where in a fold: its bends are the places that get knocked
bend = np.zeros(W)
for c in (.13, .87): bend = np.maximum(bend, np.exp(-((fold - c) / .035) ** 2))
out = ((fold < .13) | (fold > .87)).astype(float)                        # the part that stands out
fine, mid, big = noise(.9, low=12), noise(1.3, low=3), noise(1.7)
edge = np.exp(-y / .035) * 1.5 + np.exp(-y / .11) * .9 + np.exp(-(1 - y) / .03) * 1.0
core = fine * .55 + mid * .55 + big * .42 + edge + bend[None] * .55 * (.6 + .4 * np.tanh(mid)) + out[None] * .12
rust = step(1.75, 2.15, core)
# scrapes: a neighbour's corner or a fork drawn along the ridges
sc = Image.new('L', (W, H)); d = ImageDraw.Draw(sc)
for _ in range(46):
    x, yy, l, a = R.integers(0, W), R.integers(60, H - 40), R.integers(40, 420), R.normal() * .05
    for k in range(R.integers(1, 4)):
        o = R.integers(-7, 7); d.line([(x, yy + o), (x + l * R.uniform(.6, 1), yy + o + l * a)], fill=int(R.integers(110, 255)), width=int(R.choice([1, 1, 2, 3])))
scrape = np.asarray(sc) / 255. * out[None] * step(-.6, .5, fine + .4)
rust = np.maximum(rust, scrape * .85)
# the rain takes it down: every row hands most of what it carries to the one below
run = np.zeros_like(rust); carry = np.zeros(W); flow = .962 + .034 * step(-.2, 1.6, noise(.8, .02, 1, low=20)); src = rust * step(.1, 1.1, noise(.6, .25, 1, low=40))
for j in range(H):
    carry = carry * flow[j] + src[j] * .085; run[j] = carry
run = np.clip(blur(run, 1.1, 3) * .9, 0, 1) * (.65 + .35 * step(-1, 1, noise(.5, .04, 1, low=30)))
run = np.maximum(run, step(1.0, 1.9, core) * .55)                          # stained before it breaks through
dirt = .30 + .16 * big + .13 * noise(1.0, .05, 1.6, low=6) + .09 * fine + np.exp(-y / .13) * .55 + np.exp(-(1 - y) / .05) * .25 + (1 - out[None]) * .08
pic = np.stack([rust, run, np.clip(dirt, 0, 1)], -1)
Image.fromarray((np.clip(pic, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, 'container_wear.webp'), quality=88, method=6)
print('rust covers', round(float((rust > .5).mean()), 3), 'runs', round(float(run.mean()), 3))

P, RH = 2048 / 12, 444                                                     # dots to the metre; a row
ink = Image.new('L', (2048, 4 * RH)); d = ImageDraw.Draw(ink)
import glob
font = next(f for f in ['C:/Windows/Fonts/arialbd.ttf', *glob.glob('/usr/share/fonts/**/*Bold.ttf', recursive=True)] if os.path.exists(f))
F = lambda m: ImageFont.truetype(font, int(m * P / .72))                     # m: height of a capital
ROWS = [('VESTREL', 'VTRU 417 206', '5'), ('KORVANA', 'KVNU 083 914', '2'), ('HALDREN', 'HDNU 660 371', '8'), ('OSTMERE', 'OSMU 295 048', '1')]
for i, (name, no, c) in enumerate(ROWS):
    o = i * RH; f = F(.52); w = d.textlength(name, f); w = max(w, 1)
    big_ = Image.new('L', (int(w) + 8, int(.9 * P))); ImageDraw.Draw(big_).text((2, 0), name, 255, f)
    big_ = big_.resize((min(big_.width, int(3.45 * P)), big_.height)); ink.paste(big_, (int(.55 * P), o + int(.62 * P)))
    r = 2048 - int(.32 * P); t = F(.1)
    d.text((r, o + int(.3 * P)), no + '  ' + c, 235, t, anchor='ra'); d.text((r, o + int(.47 * P)), '45G1' if i % 2 else '42G1', 235, t, anchor='ra')
    s = F(.05)
    for k, l in enumerate(('MAX GROSS  30 480 KG', 'TARE   3 740 KG', 'NET   26 740 KG', 'CU CAP   67.7 CU M')): d.text((r, o + int((.78 + k * .09) * P)), l, 215, s, anchor='ra')
ink.save(os.path.join(OUT, 'container_ink.webp'), quality=85, method=6)
for f in ('container_wear.webp', 'container_ink.webp'): print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, 'KB')
