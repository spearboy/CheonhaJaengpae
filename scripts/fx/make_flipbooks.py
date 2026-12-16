"""전투 이펙트 플립북(연속 프레임) 텍스처를 만든다: 타격 섬광, 먹 연기, 불꽃, 베기 궤적.
흑백(밝기 = 불투명도) 4×4칸 PNG라서 게임이 성질 색으로 물들여 쓴다.

    python3 scripts/fx/make_flipbooks.py      # numpy, Pillow 필요 → public/fx/*.png
"""
import math
import os

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'fx')
N, CELL = 4, 256  # 4×4칸, 칸마다 256px → 1024×1024
rng = np.random.default_rng(11)
yy, xx = np.mgrid[0:CELL, 0:CELL].astype(np.float32)
X, Y = (xx - CELL / 2) / (CELL / 2), (yy - CELL / 2) / (CELL / 2)  # -1~1
R, A = np.hypot(X, Y), np.arctan2(Y, X)


def value_noise(res, seed):
    """부드러운 값 노이즈 (CELL×CELL, 격자 res, 상하좌우로 이어 붙여도 이음매가 없다)"""
    g = np.random.default_rng(seed).random((res + 1, res + 1)).astype(np.float32)
    g[-1, :], g[:, -1] = g[0, :], g[:, 0]  # 이음매 없이 반복되게
    u = xx / CELL * res
    v = yy / CELL * res
    i, j = u.astype(int), v.astype(int)
    fu, fv = u - i, v - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    a, b, c, d = g[j, i], g[j, i + 1], g[j + 1, i], g[j + 1, i + 1]
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv


def fbm(seed, octaves=5, base=4):
    out = np.zeros((CELL, CELL), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        out += value_noise(base * 2 ** o, seed + o) * amp
        tot += amp
        amp *= 0.5
    return out / tot


def warp(img, dx, dy):
    """이미지를 dx, dy(픽셀)만큼 비틀어 끌어온다"""
    sx = np.clip(xx + dx, 0, CELL - 1).astype(int)
    sy = np.clip(yy + dy, 0, CELL - 1).astype(int)
    return img[sy, sx]


def sheet(frames, name):
    s = np.zeros((CELL * N, CELL * N), np.float32)
    for k, f in enumerate(frames):
        r, c = divmod(k, N)
        s[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = np.clip(f, 0, 1)
    a = (s * 255).astype(np.uint8)
    Image.fromarray(np.dstack([np.full_like(a, 255)] * 3 + [a]), 'RGBA').save(os.path.join(OUT, f'{name}.png'))
    print('wrote', name)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# 1. 타격 섬광: 가운데 번쩍임 → 바늘 같은 빛살 → 퍼지는 충격 고리, 끝은 흩어진다
def burst():
    spikes_n = 14
    ang = rng.random(spikes_n) * 2 * math.pi
    lens = 0.55 + rng.random(spikes_n) * 0.45
    noise = fbm(3, 4, 6)
    frames = []
    for k in range(16):
        t = k / 15
        core = np.exp(-(R / (0.08 + 0.25 * t)) ** 2) * (1 - t) ** 1.5 * 1.4
        rays = np.zeros_like(R)
        for a0, L in zip(ang, lens):
            d = np.abs(np.angle(np.exp(1j * (A - a0))))
            width = 0.05 * (1 - t) + 0.01
            reach = L * (0.35 + 0.9 * t ** 0.5)
            rays = np.maximum(rays, np.exp(-(d / width) ** 2) * smooth(reach, reach * 0.3, R) * (1 - t) ** 1.2)
        rr = 0.15 + 0.85 * t ** 0.6
        ring = np.exp(-((R - rr) / (0.03 + 0.06 * t)) ** 2) * (1 - t) ** 1.3 * (0.6 + 0.4 * noise)
        frames.append(np.maximum(core, np.maximum(rays, ring)) * smooth(1.0, 0.9, R))
    sheet(frames, 'burst')


# 2. 먹 연기: 뭉게뭉게 피어오르며 커지고, 가장자리부터 옅어진다
def smoke():
    n1, n2 = fbm(21, 5, 3), fbm(37, 5, 5)
    frames = []
    for k in range(16):
        t = k / 15
        rad = 0.35 + 0.55 * t ** 0.7
        swirl = warp(n2, (n1 - 0.5) * 50 * (0.3 + t), (n2 - 0.5) * 50 * (0.3 + t) - t * 20)
        shape = smooth(rad, rad * 0.35, R * (1 + 0.35 * (n1 - 0.5)))
        dens = shape * smooth(0.25 + 0.45 * t, 0.8, swirl + 0.2) * (1 - t ** 1.6)
        frames.append(dens * 1.2)
    sheet(frames, 'smoke')


# 3. 불꽃: 아래에서 위로 날름거리는 혀 (반복 재생)
def flame():
    n = fbm(51, 5, 4)
    frames = []
    for k in range(16):
        t = k / 16
        scroll = np.roll(n, int(t * CELL), axis=0)  # 위로 흐른다 (반복되게 한 바퀴)
        scroll2 = np.roll(fbm(77, 4, 6), int(t * CELL * 2) % CELL, axis=0)
        h = (Y + 1) / 2  # 0 위 ~ 1 아래
        xd = X + (scroll - 0.5) * 0.7 * (1 - h)  # 위로 갈수록 좌우로 일렁인다
        width = 0.08 + 0.42 * h ** 1.3
        body = smooth(width, width * 0.25, np.abs(xd))
        alive = smooth(0.25, 0.7, scroll * 0.55 + scroll2 * 0.35 + h * 0.85 - 0.2)  # 위쪽은 노이즈가 갉아먹어 혀가 된다
        frames.append(body * alive * smooth(0.0, 0.1, h) * smooth(1.0, 0.8, h) * 1.4)
    sheet(frames, 'flame')


# 4. 베기 궤적: 초승달 붓질이 한쪽 끝에서 휘둘러 나가며 꼬리가 사라진다
def arc():
    n = fbm(91, 4, 8)
    streak = fbm(93, 3, 24)
    frames = []
    for k in range(16):
        t = k / 15
        head = -2.6 + t * 3.6  # 붓 끝 각도
        tail = head - 1.6 - t * 0.5
        a = np.where(A < tail - 0.5, A + 2 * math.pi, A)
        along = smooth(tail, head, a) * smooth(head + 0.12, head - 0.05, a)
        thick = 0.06 + 0.1 * along
        band = np.exp(-((R - 0.72) / thick) ** 2)
        bristle = 0.55 + 0.45 * smooth(0.3, 0.7, warp(streak, 0, (R - 0.72) * 300))
        fade = 1 if t < 0.6 else 1 - (t - 0.6) / 0.4
        frames.append(band * along * bristle * (0.8 + 0.4 * n) * fade * 1.3)
    sheet(frames, 'arc')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    burst(); smoke(); flame(); arc()
