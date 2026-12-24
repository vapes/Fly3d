"""Готовит oval/tex/* из свободных (CC0) фотографий Poly Haven, которые лежат в npm-пакете aframe-enviropacks.
python3 oval/tools/textures.py <папка package/asset> (нужны numpy, scipy, Pillow)"""
import sys, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
A = sys.argv[1]; OUT = os.path.join(os.path.dirname(__file__), '..', 'tex')
rs = np.random.RandomState(7)
img = lambda p, size=None: np.asarray((lambda i: i.resize(size, Image.LANCZOS) if size else i)(Image.open(os.path.join(A, p)).convert('RGB')), np.float32) / 255
def save(a, name, **k): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name), **k); print(name, os.path.getsize(os.path.join(OUT, name)) // 1024, 'КБ')
lum = lambda a: a @ np.array([.3, .59, .11], np.float32)

def sky():
    a = img('backstops/abandoned_tank_farm_02.jpg', (4096, 2048))[:1024]
    l = lum(a); H = 1024
    # провода: медиана по небу; деревья и дома: заливка градиентом соседнего неба
    med = np.stack([nd.median_filter(a[::2, ::2, c], 13, mode='wrap') for c in range(3)], -1)
    med = np.asarray(Image.fromarray((med * 255).astype(np.uint8)).resize((4096, 1024), Image.BICUBIC), np.float32) / 255
    wire = np.abs(l - lum(med)) > .02
    wire[:, 1780:] = False
    wire = nd.gaussian_filter(nd.binary_dilation(wire, iterations=4).astype(np.float32), 3)[..., None]
    a = a * (1 - wire) + med * wire
    row = np.arange(H)[:, None]
    sm = nd.gaussian_filter(a, (6, 6, 0), mode=('nearest', 'wrap', 'nearest'))
    rough = nd.gaussian_filter((a - sm) ** 2, (5, 5, 0), mode=('nearest', 'wrap', 'nearest')).sum(-1)
    bad = ((sm[..., 2] < sm[..., 0] + .02) & (lum(sm) < .72)) | (rough > .0012) | (lum(sm) < .3)
    bad &= row > 560
    bad = nd.binary_closing(bad, iterations=6); bad = nd.binary_opening(bad, iterations=3)
    bad = np.maximum.accumulate(nd.binary_dilation(bad, iterations=34), 0)
    cols = np.arange(4096)[None] / 4096
    bad |= ((cols < .205) & (row > 560)) | ((cols > .36) & (cols < .415) & (row > 760)) | (row > 880)
    s = 8; b = bad.reshape(H // s, s, 4096 // s, s).any((1, 3)); f = a.reshape(H // s, s, 4096 // s, s, 3).mean((1, 3))
    b[-6:] = True
    # опорная строка у горизонта — светлая дымка
    haze = np.array([.80, .87, .92], np.float32); f[-1] = haze
    g = f.copy(); ok = ~b; ok[-1] = True
    w = nd.gaussian_filter(ok.astype(np.float32), 40, mode=('nearest', 'wrap')); g[b] = (np.stack([nd.gaussian_filter(np.where(ok, f[..., c], 0), 40, mode=('nearest', 'wrap')) for c in range(3)], -1) / np.maximum(w, 1e-3)[..., None])[b]
    for _ in range(3000):
        p = np.pad(np.pad(g, ((1, 1), (0, 0), (0, 0)), 'edge'), ((0, 0), (1, 1), (0, 0)), 'wrap')
        g = np.where(b[..., None], (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4, f); g[-1] = haze
    fill = np.stack([nd.zoom(g[..., c], s, order=1, mode='nearest', grid_mode=True) for c in range(3)], -1)
    m = nd.gaussian_filter(np.where(bad, 1., 0.), 12, mode=('nearest', 'wrap')); m = np.clip(m * 2, 0, 1)[..., None]
    a = a * (1 - m) + fill * m + (rs.rand(H, 4096, 1) - .5) * .006
    save(a, 'sky.jpg', quality=86)
    l = lum(a); y, x = np.unravel_index(nd.gaussian_filter(l, 20).argmax(), l.shape); print('солнце: u=%.4f, высота %.1f°' % (x / 4096, (1024 - y) / 2048 * 180))

def trees():
    a = np.asarray(Image.open(os.path.join(A, 'backstops/autumn_hockey.jpg')).convert('RGB').crop((0, 420, 8192, 2130)).resize((4096, 855), Image.LANCZOS), np.float32) / 255
    mn, mx = a.min(-1), a.max(-1)
    alpha = 1 - np.clip((mn - .50) / .30, 0, 1)
    H = a.shape[0]; row = np.arange(H)[:, None] / H
    alpha = np.maximum(alpha, np.clip((row - .74) / .1, 0, 1))
    # цвет: убрать белёсую кайму неба, увести рыжее к зелёному
    c = np.clip((a - (1 - alpha[..., None]) * .95) / np.maximum(alpha[..., None], .12), 0, 1)
    c = np.where(alpha[..., None] < .25, nd.gaussian_filter(np.minimum(a, .45), (3, 3, 0)), c)
    L = lum(c); sat = mx - mn
    warm = np.clip((c[..., 0] - c[..., 2]) * 2.2, 0, 1)[..., None]
    green = np.stack([L * .82, L * .98, L * .44], -1)
    k = .74 + .2 * nd.gaussian_filter(rs.rand(H, 4096), (60, 90), mode='wrap')[..., None]
    c = c * (1 - warm * k) + green * warm * k
    c = np.clip(c * np.array([.93, 1.0, .9]), 0, 1) ** 1.12
    # лес гуще: просветы неба внизу закрываются тёмной зеленью
    back = np.array([.13, .17, .09]) * (1 + .5 * (nd.gaussian_filter(rs.rand(H, 4096), 5, mode='wrap') - .5)[..., None] * 6)
    fillA = np.clip((row - .40 - .10 * np.interp(np.arange(4096), np.linspace(0, 4096, 64), np.r_[(r := rs.rand(63)), r[0]])[None]) / .16, 0, 1)
    out = c * alpha[..., None] + back * (1 - alpha[..., None])
    al = np.maximum(alpha, fillA)
    grass = np.clip((row - .93) / .05, 0, 1)[..., None]
    out = out * (1 - grass) + np.array([.23, .31, .12]) * L[..., None].clip(.3, .8) * 1.7 * grass
    rgba = np.concatenate([out, al[..., None]], -1)[:812]
    im = Image.fromarray((np.clip(rgba, 0, 1) * 255).astype(np.uint8)).resize((4096, 768), Image.LANCZOS)
    im.save(os.path.join(OUT, 'trees.webp'), quality=74, alpha_quality=80, method=6); print('trees.webp', os.path.getsize(os.path.join(OUT, 'trees.webp')) // 1024, 'КБ')

def tile_flat(a, s): return a - np.stack([nd.gaussian_filter(a[..., c], s, mode='wrap') for c in range(a.shape[-1])], -1)
def grass():
    a = img('forrest_ground_03_2k_jpg/forrest_ground_03_diff_2k.jpg')
    a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS), np.float32) / 255
    L = lum(tile_flat(a, 24)); white = np.clip((a.min(-1) - .45) / .1, 0, 1); white = nd.gaussian_filter(white, 2, mode='wrap'); L = L * (1 - np.clip(white * 3, 0, 1))
    n = nd.gaussian_filter(rs.rand(1024, 1024), 26, mode='wrap'); n = (n - n.mean()) / n.std()
    v = np.clip(.36 + L * 1.25 + n * .007, .03, 1)[..., None]
    c = v * np.array([.80, 1.05, .42]) + np.clip(L, 0, 1)[..., None] * np.array([.30, .22, .10])
    c = c + (n * .005)[..., None] * np.array([1.4, .2, -.3])
    save(c, 'grass.jpg', quality=80)

def asphalt():
    N = 1024
    def noise(s): x = nd.gaussian_filter(rs.rand(N, N), s, mode='wrap'); return (x - x.mean()) / x.std()
    rock = lum(tile_flat(np.asarray(Image.open(os.path.join(A, 'rock_05_2k_jpg/rock_05_diff_2k.jpg')).convert('RGB').resize((N, N), Image.LANCZOS), np.float32) / 255, 12)); rock /= rock.std()
    st = noise(1.5); stones = np.clip(st - .35, 0, 2)
    h = stones * .8 + noise(.8) * .22 + rock * .3 + noise(9) * .25
    tone = rs.rand(N, N); tone = nd.gaussian_filter(tone, 1.6, mode='wrap'); tone = (tone - tone.mean()) / tone.std()
    v = .5 + stones * .07 * (1 + tone * .8) + noise(.7) * .035 + rock * .022 + noise(45) * .018 - np.clip(-st - 1, 0, 2) * .09
    save(np.repeat(np.clip(v, 0, 1)[..., None], 3, -1) * np.array([1.0, .995, .985]), 'asphalt.jpg', quality=80)
    gx = np.roll(h, -1, 1) - np.roll(h, 1, 1); gy = np.roll(h, -1, 0) - np.roll(h, 1, 0)
    nrm = np.stack([-gx * .55, gy * .55, np.ones_like(h)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    save(nrm * .5 + .5, 'asphalt_n.jpg', quality=82)

def concrete():
    a = lum(tile_flat(np.asarray(Image.open(os.path.join(A, 'sandstone_cracks_2k_jpg/sandstone_cracks_diff_2k.jpg')).convert('RGB').resize((512, 512), Image.LANCZOS), np.float32) / 255, 40))
    n = nd.gaussian_filter(rs.rand(512, 512), 20, mode='wrap'); n = (n - n.mean()) / n.std()
    save(np.repeat((.74 + a * .55 + n * .035)[..., None], 3, -1) * np.array([1.0, .985, .96]), 'concrete.jpg', quality=78)

def puff():
    # 2×2 клуба дыма: в RGB — освещённость, в альфе — плотность
    N = 256; o = np.zeros((N * 2, N * 2, 4), np.float32); y, x = np.mgrid[-1:1:N * 1j, -1:1:N * 1j]
    for k in range(4):
        f = sum(nd.gaussian_filter(rs.randn(N, N), s) * s * w for s, w in ((34, 1.), (17, .8), (8, .6), (4, .4), (2, .22)))
        f = (f - f.mean()) / f.std(); r = np.hypot(x, y)
        d = np.clip(1.15 - r * 1.55 + f * .24, 0, 1); d = d * d * (3 - 2 * d) * np.clip((1 - r) * 6, 0, 1)
        sh = nd.gaussian_filter(d, 9); gx, gy = np.gradient(sh)
        lit = np.clip(.78 - gx * -9 - gy * -6 + f * .05, .4, 1)
        oy, ox = (k // 2) * N, (k % 2) * N
        o[oy:oy + N, ox:ox + N, :3] = lit[..., None]; o[oy:oy + N, ox:ox + N, 3] = d
    im = Image.fromarray((np.clip(o, 0, 1) * 255).astype(np.uint8)); im.save(os.path.join(OUT, 'puff.webp'), quality=80, exact=True); print('puff.webp', os.path.getsize(os.path.join(OUT, 'puff.webp')) // 1024, 'КБ')

T = dict(sky=sky, trees=trees, grass=grass, asphalt=asphalt, concrete=concrete, puff=puff)
for k in (sys.argv[2:] or T): T[k]()
