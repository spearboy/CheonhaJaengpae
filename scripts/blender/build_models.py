"""천하쟁패 3D 소품을 Blender로 만든다: 병기 13종, 전설 병기 15종(L_<id>), 삿갓, 배경(소나무·바위·석등·패루).

실행 (Blender 4.2 이상, 또는 pip의 bpy 모듈):
    blender -b -P scripts/blender/build_models.py
    python3.11 scripts/blender/build_models.py        # pip install bpy 로 깐 경우

    npx @gltf-transform/cli meshopt public/models/kit.glb public/models/kit.glb   # 압축 (1.45MB → 0.6MB)

결과: public/models/kit.glb  (최상위 노드 이름이 곧 소품 이름. 병기에는 tip·base 빈 노드가 들어 있다)

좌표 약속 (게임 기준, glTF Y가 위):
  - 병기: 원점 = 손에 쥐는 자리, 날은 -Y(아래)로 뻗고 납작한 면은 XY 평면. 게임의 grip 받침에 그대로 붙인다.
  - 토파·권갑·방패: 원점 = 아래팔 가운데.
  - 삿갓: 원점 = 머리 꼭대기 부근, 반지름 0.58.
  - 배경: 원점 = 바닥 가운데, 1 = 1m(인물 키 약 2.2).
Blender는 Z가 위라서 아래 도우미 G(x, y, z)로 게임 좌표를 Blender 좌표(x, -z, y)로 바꿔 쓴다.
"""
import math
import os
import random
import sys

import bpy  # noqa: F401  (bpy를 먼저 읽어야 bmesh가 생긴다)
import bmesh
from mathutils import Matrix, Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'models', 'kit.glb')
random.seed(7)


def G(x, y, z=0.0):
    """게임 좌표 → Blender 좌표"""
    return Vector((x, -z, y))


# ───────── 재질 ─────────
MATS = {}


def mat(name, color, metal=0.0, rough=0.6, emit=None):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    c = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    b.inputs['Base Color'].default_value = (*lin, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*lin, 1)
        b.inputs['Emission Strength'].default_value = emit
    MATS[name] = m
    return m


STEEL = lambda: mat('steel', '#d9dde3', 0.95, 0.28)
DSTEEL = lambda: mat('dark_steel', '#6d727a', 0.9, 0.4)
EDGE = lambda: mat('edge', '#f4f6f8', 1.0, 0.15)
BRASS = lambda: mat('brass', '#b8902e', 0.9, 0.35)
WRAP = lambda: mat('wrap', '#6e2420', 0.0, 0.8)
SILK = lambda: mat('silk_red', '#b3261e', 0.0, 0.55)
WOOD = lambda: mat('wood', '#6b4a2b', 0.0, 0.7)
DWOOD = lambda: mat('wood_dark', '#3e2a1a', 0.0, 0.7)
LACQ = lambda: mat('lacquer', '#7c1f1a', 0.1, 0.35)
PAPER = lambda: mat('paper', '#efe3c4', 0.0, 0.85)
INKM = lambda: mat('ink', '#1c1612', 0.0, 0.7)
LEATHER = lambda: mat('leather', '#4a3322', 0.0, 0.65)
STRAW = lambda: mat('straw', '#c9a86a', 0.0, 0.9)
STRAW2 = lambda: mat('straw_dark', '#9c7f48', 0.0, 0.9)
STONE = lambda: mat('stone', '#8f897b', 0.0, 0.92)
STONE2 = lambda: mat('stone_dark', '#6d685d', 0.0, 0.95)
MOSS = lambda: mat('moss', '#5d6b45', 0.0, 0.95)
BARK = lambda: mat('bark', '#4b3a2b', 0.0, 0.95)
NEEDLE = lambda: mat('needle', '#3e5238', 0.0, 0.9)
NEEDLE2 = lambda: mat('needle_light', '#55704a', 0.0, 0.9)
PILLAR = lambda: mat('pillar_red', '#8e2b22', 0.0, 0.55)
TILE = lambda: mat('roof_tile', '#3b3f45', 0.1, 0.7)
TEAL = lambda: mat('dancheong', '#2f6f6a', 0.0, 0.6)
GOLDP = lambda: mat('gold_paint', '#c9a227', 0.6, 0.4)
FLAME = lambda: mat('lantern_glow', '#ffcf7a', 0.0, 0.5, emit=1.6)


# ───────── 메시 도우미 ─────────
def new_obj(name, bm, material, smooth=True, sharp=0.6, parent=None):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    if smooth and sharp is not None:
        me.set_sharp_from_angle(angle=sharp)
    me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def empty(name, at=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.05
    e.location = G(*at)
    bpy.context.collection.objects.link(e)
    if parent:
        e.parent = parent
    return e


def loft(rings, cap0=True, cap1=True):
    """고리(정점 목록)들을 차례로 이어 관을 만든다. 각 고리는 같은 개수의 Blender 좌표"""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap0:
        bm.faces.new(list(reversed(vs[0])))
    if cap1:
        bm.faces.new(vs[-1])
    return bm


def lathe(profile, seg=16, axis='y', at=(0, 0, 0)):
    """(반지름, 높이) 목록을 세로축으로 돌린 몸통. 높이는 게임 Y. 반지름 0인 끝은 한 점으로 모은다"""
    if profile[0][1] > profile[-1][1]:  # 아래에서 위로 (면이 바깥을 보게)
        profile = list(reversed(profile))
    rings = []
    for r, h in profile:
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            x, z = math.cos(a) * max(r, 1e-4), math.sin(a) * max(r, 1e-4)
            if axis == 'y':
                ring.append(G(at[0] + x, at[1] + h, at[2] + z))
            elif axis == 'x':  # 가로로 누운 몸통
                ring.append(G(at[0] + h, at[1] + x, at[2] + z))
            else:  # 'z': 앞뒤로 누운 몸통
                ring.append(G(at[0] + x, at[1] + z, at[2] + h))
        rings.append(ring)
    bm = loft(rings, cap0=profile[0][0] > 1e-3, cap1=profile[-1][0] > 1e-3)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    return bm


def box(sx, sy, sz, at=(0, 0, 0), bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector((sx, sz, sy)), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel, segments=2, affect='EDGES')
    bmesh.ops.translate(bm, vec=G(*at), verts=bm.verts)
    return bm


def blade(length, width, *, curve=0.0, thick=0.022, single=False, tip=0.12, start=-0.1, n=22, flare=0.0, wave=(0.0, 0.0)):
    """칼날: 손잡이 쪽(start)에서 -Y로 length만큼. 양날은 마름모 단면(가운데 등줄), 외날(single)은 등이 두꺼운 쐐기.
    curve: 끝으로 갈수록 +X로 휘는 정도. flare: 끝 쪽이 넓어지는 정도(언월도)"""
    rings = []
    for i in range(n + 1):
        t = i / n
        y = start - t * length
        cx = curve * t * t + wave[0] * math.sin(t * wave[1] * math.pi) * (1 - t)
        w = width / 2 * (1 + flare * math.sin(t * math.pi * 0.85))
        w0 = w
        if t > 1 - tip:  # 끝: 뾰족하게
            k = (1 - t) / tip
            w *= math.sqrt(max(k, 0)) if not single else 1
        th = thick * (1 - 0.55 * t) / 2
        if single:
            # 등(-X 쪽)은 곧고 두껍다. 날(+X)은 얇고, 끝에서 둥글게 휘어 올라 등 쪽 칼끝에서 만난다
            back = -w0
            edge = w0 if t <= 1 - tip else back + 2 * w0 * math.sqrt(max(0.0, 1 - (1 - (1 - t) / tip) ** 2))
            ring = [G(cx + back, y, th), G(cx + edge, y, 0.0015), G(cx + back, y, -th), G(cx + back - 0.002, y, 0)]
        else:
            ring = [G(cx - w, y, 0), G(cx, y, th), G(cx + w, y, 0), G(cx, y, -th)]
        rings.append(ring)
    # 끝점
    bm = loft(rings, cap0=True, cap1=False)
    tipv = bm.verts.new(G(curve * 1.02 - (width / 2 * (1 + flare * math.sin(math.pi * 0.85)) if single else 0), start - length * 1.015, 0))
    last = bm.verts[-5:-1]
    for i in range(4):
        bm.faces.new((last[i], last[(i + 1) % 4], tipv))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return bm


def tube_path(points, radius, seg=8, radii=None, closed=False):
    """점들을 따라가는 관 (게임 좌표 점들). closed면 고리로 잇는다(끝점을 반복하지 말 것)"""
    rings = []
    pts = [G(*p) for p in points]
    n = len(pts)
    for i, p in enumerate(pts):
        if closed:
            d = (pts[(i + 1) % n] - pts[(i - 1) % n]).normalized()
        else:
            d = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        a = d.cross(up).normalized()
        b = d.cross(a).normalized()
        r = radii[i] if radii else radius
        rings.append([p + (a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * r for k in range(seg)])
    if closed:
        bm = loft(rings + [rings[0]], cap0=False, cap1=False)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        return bm
    return loft(rings)


def tassel(parent, at, length=0.2, color=None, strands=7, spread=0.025, up=-1):
    """수술: 매듭 구슬 + 실 다발. up=-1이면 아래로 처지고, +1이면 칼자루 끝에서 바깥(+Y)으로 뻗어 휘날린다"""
    color = color or SILK()
    bm = lathe([(0, 0.02), (0.018, 0.012), (0.02, 0), (0.016, -0.012), (0, -0.02)], seg=10, at=at)
    new_obj('knot', bm, color, parent=parent)
    bm = bmesh.new()
    for k in range(strands):
        a = 2 * math.pi * k / strands
        ox, oz = math.cos(a) * spread * 0.5, math.sin(a) * spread * 0.5
        sway = random.uniform(-0.02, 0.02)
        bend = 0.0 if up < 0 else length * 0.35  # 위로 뻗을 때는 뒤(-Z)로 휘어 흩날리는 모양
        pts = [(at[0] + ox, at[1] + up * 0.02, at[2] + oz), (at[0] + ox * 1.6 + sway * 0.5, at[1] + up * (0.02 + length * 0.5), at[2] + oz * 1.6 - bend * 0.4), (at[0] + ox * 2 + sway, at[1] + up * (0.02 + length * 0.9), at[2] + oz * 2 - bend)]
        t = tube_path(pts, 0.006, seg=5, radii=[0.008, 0.007, 0.004])
        me = bpy.data.meshes.new('tmp')
        t.to_mesh(me)
        t.free()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    new_obj('tassel', bm, color, parent=parent)


def root(name):
    r = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(r)
    return r


# ───────── 병기 ─────────
def hilt(r, *, handle=0.24, guard='jian', pommel='jian', ring=False, guard_w=0.17, metal=None, wrap=None, tcol=None, guard_mat=None):
    """칼자루: 감은 손잡이(마름모 감기 무늬 대신 마디 굴곡), 코등이, 칼자루 끝"""
    BR = metal or BRASS()
    GM = guard_mat or BR
    prof = []
    segs = 9
    for i in range(segs * 2 + 1):
        t = i / (segs * 2)
        y = -0.06 + t * handle
        bulge = 0.026 + (0.004 if i % 2 else 0) + 0.003 * math.sin(t * math.pi)
        prof.append((bulge, y))
    new_obj('grip', lathe(prof, seg=10), wrap or WRAP(), parent=r)
    top = -0.06 + handle
    # 손잡이 양 끝 쇠테
    new_obj('ferrule', lathe([(0.031, -0.075), (0.033, -0.06), (0.03, -0.05)], seg=12), BR, parent=r)
    if pommel == 'jian':
        new_obj('pommel', lathe([(0.028, top - 0.005), (0.036, top + 0.01), (0.04, top + 0.03), (0.026, top + 0.05), (0, top + 0.056)], seg=12), BR, parent=r)
        tassel(r, (0, top + 0.07, 0), length=0.22, up=1, color=tcol)
    elif pommel == 'ring':
        new_obj('pommel', lathe([(0.03, top - 0.005), (0.026, top + 0.015)], seg=10), BR, parent=r)
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, segments=1, radius=0)
        bm.free()
        ringpts = [(math.cos(a) * 0.05, top + 0.06 + math.sin(a) * 0.05, 0) for a in [i * 2 * math.pi / 18 for i in range(18)]]
        new_obj('ring', tube_path(ringpts, 0.009, seg=6, closed=True), BR, parent=r)
        tassel(r, (0, top + 0.012, 0.0), length=0.18, color=tcol)
    else:  # 'cap'
        new_obj('pommel', lathe([(0.03, top - 0.005), (0.034, top + 0.01), (0, top + 0.03)], seg=10), BR, parent=r)
    gy = -0.085
    if guard == 'jian':  # 검: 가운데가 불룩하고 양 끝이 살짝 들린 날개
        rings = []
        n = 12
        for i in range(n + 1):
            t = i / n * 2 - 1
            x = t * guard_w / 2
            up = 0.012 + 0.02 * abs(t) ** 2
            th = 0.034 - 0.018 * abs(t)
            dy = 0.02 * (1 - abs(t) ** 2)
            rings.append([G(x, gy + up, th), G(x, gy + up, -th), G(x, gy - dy - 0.01, -th * 0.8), G(x, gy - dy - 0.01, th * 0.8)])
        bm = loft(rings)
        new_obj('guard', bm, GM, parent=r)
    elif guard == 'disc':  # 도: 둥근 코등이
        new_obj('guard', lathe([(0.0, gy + 0.012), (0.07, gy + 0.012), (0.075, gy), (0.07, gy - 0.012), (0, gy - 0.012)], seg=20), GM, parent=r)
    elif guard == 'bar':
        new_obj('guard', box(guard_w, 0.03, 0.05, at=(0, gy, 0), bevel=0.008), DSTEEL(), parent=r)
    return r


def ends(r, tip, base):
    empty('tip', tip, r)
    empty('base', base, r)


def w_sword(name='w_sword', length=1.0, width=0.058):
    r = root(name)
    hilt(r)
    new_obj('blade', blade(length, width, thick=0.02, start=-0.1, tip=0.1), STEEL(), sharp=0.5, parent=r)
    # 혈조(가운데 홈)는 생략하고 날 밑동에 장식 판
    new_obj('collar', box(width + 0.012, 0.05, 0.026, at=(0, -0.12, 0), bevel=0.004), BRASS(), parent=r)
    ends(r, (0, -0.1 - length * 0.95, 0), (0, -0.16, 0))
    return r


def w_greatsword():
    r = root('w_greatsword')
    hilt(r, handle=0.36, guard='bar', pommel='cap', guard_w=0.32)
    length, width = 1.35, 0.15
    new_obj('blade', blade(length, width, thick=0.032, start=-0.1, tip=0.08), STEEL(), sharp=0.5, parent=r)
    for z in (-1, 1):  # 가운데 홈(혈조): 양면에 어두운 띠
        new_obj('fuller', box(0.035, length * 0.7, 0.004, at=(0, -0.2 - length * 0.35, z * 0.012)), DSTEEL(), smooth=False, parent=r)
    # 넓은 날 가장자리에 밝은 날선
    for s in (-1, 1):
        pts = [(s * width / 2 * 0.98, -0.12 - t * length * 0.9, 0) for t in [i / 8 for i in range(9)]]
        new_obj('edge', tube_path(pts, 0.006, seg=4), EDGE(), parent=r)
    new_obj('collar', box(width + 0.02, 0.07, 0.04, at=(0, -0.13, 0), bevel=0.006), BRASS(), parent=r)
    ends(r, (0, -0.1 - length * 0.95, 0), (0, -0.16, 0))
    return r


def w_blade():
    r = root('w_blade')
    hilt(r, guard='disc', pommel='ring')
    length, width, curve = 0.95, 0.1, 0.09
    new_obj('blade', blade(length, width, curve=curve, thick=0.028, single=True, tip=0.18, start=-0.1, flare=0.25), STEEL(), sharp=0.5, parent=r)
    ends(r, (curve, -0.1 - length * 0.95, 0), (0, -0.16, 0))
    return r


def w_dagger():
    r = root('w_dagger')
    hilt(r, handle=0.13, guard='jian', pommel='cap', guard_w=0.11)
    new_obj('blade', blade(0.36, 0.064, thick=0.02, start=-0.1, tip=0.3), STEEL(), sharp=0.5, parent=r)
    ends(r, (0, -0.1 - 0.36 * 0.95, 0), (0, -0.16, 0))
    return r


def pole(r, length, wood=None, bands=True, metal=None):
    """자루: 그립 원점에서 +0.28L ~ -0.72L. 끝마다 쇠테"""
    y0, y1 = length * 0.28, -length * 0.72
    prof = [(0.028, y0), (0.031, y0 - 0.06), (0.032, (y0 + y1) / 2), (0.03, y1 + 0.05), (0.027, y1)]
    BR = metal or BRASS()
    new_obj('shaft', lathe(prof, seg=10), wood or LACQ(), parent=r)
    new_obj('butt', lathe([(0.034, y0 - 0.06), (0.036, y0 - 0.02), (0.03, y0 + 0.01), (0, y0 + 0.02)], seg=10), BR, parent=r)
    if bands:
        for y in (y1 + 0.02, y1 + 0.12):
            new_obj('band', lathe([(0.034, y - 0.015), (0.036, y), (0.034, y + 0.015)], seg=10), BR, parent=r)
    return y1


def w_spear():
    r = root('w_spear')
    y1 = pole(r, 2.4)
    # 창날: 버들잎 모양, 투겁(소켓) 위에
    new_obj('socket', lathe([(0.034, y1 + 0.01), (0.03, y1 - 0.08), (0.022, y1 - 0.16)], seg=10), DSTEEL(), parent=r)
    new_obj('head', blade(0.36, 0.085, thick=0.03, start=y1 - 0.15, tip=0.45, flare=0.3), STEEL(), sharp=0.5, parent=r)
    # 붉은 술(상모): 소켓 둘레에 퍼진 털
    bm = bmesh.new()
    for k in range(16):
        a = 2 * math.pi * k / 16
        dx, dz = math.cos(a), math.sin(a)
        pts = [(dx * 0.03, y1 - 0.03, dz * 0.03), (dx * 0.09, y1 + 0.06, dz * 0.09), (dx * 0.11, y1 + 0.2, dz * 0.11)]
        t = tube_path(pts, 0.015, seg=5, radii=[0.016, 0.02, 0.006])
        me = bpy.data.meshes.new('tmp')
        t.to_mesh(me)
        t.free()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    new_obj('plume', bm, SILK(), parent=r)
    ends(r, (0, y1 - 0.15 - 0.36, 0), (0, -2.4 * 0.37, 0))
    return r


def w_glaive():
    r = root('w_glaive')
    y1 = pole(r, 2.2, wood=DWOOD())
    new_obj('socket', lathe([(0.036, y1 + 0.02), (0.034, y1 - 0.1)], seg=10), BRASS(), parent=r)
    # 언월도: 넓게 휘는 외날 + 등 쪽 갈퀴
    new_obj('head', blade(0.62, 0.17, curve=0.14, thick=0.03, single=True, tip=0.25, start=y1 - 0.08, flare=0.45), STEEL(), sharp=0.5, parent=r)
    spur = bmesh.new()
    sp = [spur.verts.new(G(*p)) for p in [(-0.06, y1 - 0.25, 0.008), (-0.16, y1 - 0.2, 0), (-0.06, y1 - 0.32, 0.008)]]
    sp2 = [spur.verts.new(G(*p)) for p in [(-0.06, y1 - 0.25, -0.008), (-0.16, y1 - 0.2, 0), (-0.06, y1 - 0.32, -0.008)]]
    spur.faces.new(sp)
    spur.faces.new(list(reversed(sp2)))
    spur.faces.new((sp[0], sp[2], sp2[2], sp2[0]))
    bmesh.ops.remove_doubles(spur, verts=spur.verts, dist=1e-5)
    new_obj('spur', spur, STEEL(), smooth=False, parent=r)
    tassel(r, (0.02, y1 + 0.02, 0), length=0.26, strands=9, spread=0.04)
    ends(r, (0.14, y1 - 0.08 - 0.62, 0), (0, -2.2 * 0.37, 0))
    return r


def w_staff():
    r = root('w_staff')
    length = 2.1
    y0, y1 = length * 0.28, -length * 0.72
    new_obj('shaft', lathe([(0.028, y0), (0.032, (y0 + y1) / 2), (0.028, y1)], seg=10), WOOD(), parent=r)
    for y, s in ((y0, 1), (y1, -1)):
        new_obj('cap', lathe([(0.035, y - s * 0.1), (0.038, y - s * 0.08), (0.036, y), (0, y + s * 0.012)][:: 1 if s < 0 else 1], seg=10), BRASS(), parent=r)
        for k in range(3):
            yy = y - s * (0.13 + k * 0.03)
            new_obj('ring', lathe([(0.033, yy - 0.006), (0.035, yy), (0.033, yy + 0.006)], seg=10), BRASS(), parent=r)
    ends(r, (0, y1 - 0.02, 0), (0, -length * 0.37, 0))
    return r


def w_tonfa():
    r = root('w_tonfa')  # 아래팔 가운데 기준, 앞(+Z)으로 조금 띄움
    body = lathe([(0, -0.3), (0.022, -0.295), (0.028, -0.27), (0.03, 0.0), (0.028, 0.27), (0.022, 0.295), (0, 0.3)], seg=12, axis='z', at=(0, -0.28, 0.08))
    new_obj('body', body, DWOOD(), parent=r)
    # 손잡이: 몸통 앞쪽에서 아래로 꽂힌 짧은 자루 + 둥근 끝
    new_obj('handle', lathe([(0.02, -0.4), (0.024, -0.37), (0.02, -0.33), (0.022, -0.28)], seg=10, at=(0, 0, 0.08 + 0.2)), WOOD(), parent=r)
    for z in (-0.2, 0.2):
        new_obj('band', lathe([(0.031, -0.01), (0.033, 0), (0.031, 0.01)], seg=12, axis='z', at=(0, -0.28, 0.08 + z)), BRASS(), parent=r)
    return r


def w_gauntlet():
    r = root('w_gauntlet')
    # 아래팔을 감싸는 쇠 토시: 겹친 판 네 장
    for k in range(4):
        y = -0.2 - k * 0.055
        rr = 0.078 - k * 0.003
        new_obj('plate', lathe([(rr, y + 0.04), (rr + 0.012, y), (rr + 0.004, y - 0.03)], seg=16), DSTEEL() if k % 2 else STEEL(), parent=r)
    # 주먹 쪽 징
    for a in range(6):
        t = 2 * math.pi * a / 6
        new_obj('stud', lathe([(0.012, 0), (0.008, 0.012), (0, 0.016)], seg=6, at=(math.cos(t) * 0.09, -0.39, math.sin(t) * 0.09)), BRASS(), parent=r)
    return r


def w_fan():
    r = root('w_fan')
    n = 15
    spread = math.pi * 0.8
    R = 0.4
    # 부챗살(대나무) + 한지 면(주름)
    bm = bmesh.new()
    rings_in, rings_out = [], []
    for i in range(n):
        a = -spread / 2 + spread * i / (n - 1)
        d = 0.006 if i % 2 else -0.006
        rings_in.append(bm.verts.new(G(math.sin(a) * 0.15, -0.1 - math.cos(a) * 0.15, d)))
        rings_out.append(bm.verts.new(G(math.sin(a) * R, -0.1 - math.cos(a) * R, d)))
    for i in range(n - 1):
        bm.faces.new((rings_in[i], rings_out[i], rings_out[i + 1], rings_in[i + 1]))
    new_obj('leaf', bm, PAPER(), smooth=False, parent=r)
    # 먹 그림 띠 (바깥 가장자리)
    bm = bmesh.new()
    a_in, a_out = [], []
    for i in range(n):
        a = -spread / 2 + spread * i / (n - 1)
        d = (0.006 if i % 2 else -0.006) * 1.05
        for arr, rad in ((a_in, R * 0.86), (a_out, R * 0.995)):
            arr.append(bm.verts.new(G(math.sin(a) * rad, -0.1 - math.cos(a) * rad, d + 0.0012)))
    for i in range(n - 1):
        bm.faces.new((a_in[i], a_out[i], a_out[i + 1], a_in[i + 1]))
    new_obj('rim', bm, INKM(), smooth=False, parent=r)
    for i in range(n):
        a = -spread / 2 + spread * i / (n - 1)
        pts = [(0, -0.08, 0), (math.sin(a) * R * 1.01, -0.1 - math.cos(a) * R * 1.01, 0)]
        new_obj('rib', tube_path(pts, 0.005, seg=4), DWOOD(), smooth=False, parent=r)
    new_obj('rivet', lathe([(0.0, -0.012), (0.018, -0.01), (0.018, 0.01), (0, 0.012)], seg=10, axis='x', at=(0, -0.08, 0)), BRASS(), parent=r)
    # 쥐는 부분: 접힌 살 두 개
    new_obj('guard_ribs', box(0.03, 0.2, 0.022, at=(0, 0.02, 0), bevel=0.006), DWOOD(), parent=r)
    tassel(r, (0, 0.13, 0), length=0.14, strands=5)
    ends(r, (0, -0.45, 0), (0, -0.1, 0))
    return r


def w_whip():
    r = root('w_whip')  # 구절편: 손잡이 + 쇠 마디 아홉
    new_obj('handle', lathe([(0.024, 0.16), (0.027, 0.1), (0.027, -0.04), (0.03, -0.06)], seg=10), LEATHER(), parent=r)
    new_obj('cap', lathe([(0.03, 0.16), (0.034, 0.17), (0, 0.19)], seg=10), BRASS(), parent=r)
    curve = [Vector((0, -0.06, 0)), Vector((0.1, -0.5, 0.1)), Vector((-0.15, -1.0, 0.25)), Vector((0.1, -1.5, 0.1))]

    def at(t):  # 카트멀롬 대신 간단한 베지어 비슷한 보간
        p0, p1, p2, p3 = curve
        u = 1 - t
        return p0 * u ** 3 + p1 * 3 * u * u * t + p2 * 3 * u * t * t + p3 * t ** 3
    segs = 9
    for i in range(segs + 1):  # 마디 사이 고리
        c = at(i / segs)
        new_obj('joint', lathe([(0, -0.016), (0.016, -0.01), (0.018, 0), (0.016, 0.01), (0, 0.016)], seg=8, at=(c.x, c.y, c.z)), BRASS(), parent=r)
    for i in range(segs):
        a, b = at(i / segs + 0.006), at((i + 1) / segs - 0.006)
        d = (b - a)
        L = d.length
        mid = (a + b) / 2
        bm = lathe([(0.011, -L / 2), (0.016, -L / 2 + 0.015), (0.019, 0), (0.016, L / 2 - 0.015), (0.011, L / 2)], seg=8)
        # 세로 막대를 마디 방향으로 돌린다
        q = Vector((0, 0, 1)).rotation_difference(G(d.x, d.y, d.z).normalized())
        bmesh.ops.rotate(bm, verts=bm.verts, cent=Vector(), matrix=q.to_matrix())
        bmesh.ops.translate(bm, vec=G(mid.x, mid.y, mid.z), verts=bm.verts)
        new_obj('link', bm, STEEL(), parent=r)
    # 끝 촉
    e = at(1.0)
    d = (at(1.0) - at(0.95)).normalized()
    bm = lathe([(0.02, 0), (0.024, 0.03), (0, 0.11)], seg=8)
    q = Vector((0, 0, 1)).rotation_difference(G(d.x, d.y, d.z).normalized())
    bmesh.ops.rotate(bm, verts=bm.verts, cent=Vector(), matrix=q.to_matrix())
    bmesh.ops.translate(bm, vec=G(e.x, e.y, e.z), verts=bm.verts)
    new_obj('dart', bm, EDGE(), parent=r)
    tassel(r, (0, 0.2, 0), length=0.12, strands=5)
    ends(r, (0.1, -1.5, 0.1), (0, -0.4, 0.1))
    return r


def w_shield():
    r = root('w_shield')  # 아래팔 가운데 기준. 앞면은 +Z
    c = (0, -0.25, 0.14)
    # 둥근 나무 방패: 앞쪽으로 볼록, 테두리 쇠, 가운데 짐승 얼굴 대신 둥근 징
    rings = []
    for i in range(7):
        rr = 0.36 * (i / 6) if i else 0.001
        bulge = 0.05 * (1 - (i / 6) ** 2)
        rings.append([G(c[0] + math.cos(2 * math.pi * k / 28) * rr, c[1] + math.sin(2 * math.pi * k / 28) * rr, c[2] + bulge) for k in range(28)])
    back = [G(c[0] + math.cos(2 * math.pi * k / 28) * 0.36, c[1] + math.sin(2 * math.pi * k / 28) * 0.36, c[2] - 0.03) for k in range(28)]
    bm = loft(rings + [back], cap0=False, cap1=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-3)
    new_obj('face', bm, LACQ(), parent=r)
    ring = [(c[0] + math.cos(a) * 0.36, c[1] + math.sin(a) * 0.36, c[2] - 0.005) for a in [i * 2 * math.pi / 32 for i in range(32)]]
    new_obj('rim', tube_path(ring, 0.022, seg=6, closed=True), DSTEEL(), parent=r)
    boss = lathe([(0.09, 0), (0.085, 0.03), (0.05, 0.07), (0, 0.085)], seg=16)
    bmesh.ops.rotate(bm := boss, verts=bm.verts, cent=Vector(), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    bmesh.ops.translate(boss, vec=G(c[0], c[1], c[2] + 0.045), verts=boss.verts)
    new_obj('boss', boss, BRASS(), parent=r)
    for k in range(8):
        a = 2 * math.pi * k / 8
        st = lathe([(0.016, 0), (0.012, 0.012), (0, 0.016)], seg=6)
        bmesh.ops.rotate(st, verts=st.verts, cent=Vector(), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
        x, y = c[0] + math.cos(a) * 0.27, c[1] + math.sin(a) * 0.27
        bmesh.ops.translate(st, vec=G(x, y, c[2] + 0.05 * (1 - 0.75 ** 2) + 0.005), verts=st.verts)
        new_obj('stud', st, BRASS(), parent=r)
    return r


# ───────── 전설 병기 (L_<id>) ─────────
JADE = lambda: mat('jade', '#5fa58a', 0.1, 0.25)
AZURE = lambda: mat('azure_steel', '#9fc4d8', 0.95, 0.22)
AZGLOW = lambda: mat('azure_glow', '#5fd0ff', 0.0, 0.4, emit=2.5)
BLACK = lambda: mat('black_steel', '#24222a', 0.9, 0.35)
REDGLOW = lambda: mat('red_glow', '#ff2a1a', 0.0, 0.4, emit=3.0)
GOLD = lambda: mat('gold', '#e0b440', 1.0, 0.25)
FIRE = lambda: mat('fire_steel', '#ff8a3a', 0.6, 0.3, emit=1.4)
CRIMSON = lambda: mat('crimson', '#a3201a', 0.2, 0.4)
WHITE = lambda: mat('white_steel', '#f1f3f5', 0.85, 0.2)
SHELL = lambda: mat('shell', '#2f4a3a', 0.3, 0.45)
BRONZE = lambda: mat('bronze', '#9a6b38', 0.9, 0.35)
PALE = lambda: mat('pale_steel', '#e8eef2', 0.95, 0.18)
SHADOW = lambda: mat('shadow', '#1a1420', 0.7, 0.3)
VIOLET = lambda: mat('violet_glow', '#b05cff', 0.0, 0.4, emit=2.5)
CYAN = lambda: mat('cyan_glow', '#7fe8ff', 0.0, 0.4, emit=3.0)
FEATHER = lambda: mat('feather', '#f6f1e6', 0.0, 0.8)
FEATHER2 = lambda: mat('feather_tip', '#a99c8a', 0.0, 0.8)
WHITE_SILK = lambda: mat('white_silk', '#efeae0', 0.0, 0.6)
BLUE_SILK = lambda: mat('blue_silk', '#2c6f9e', 0.0, 0.55)


def gem(r, at, radius, material):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=radius)
    bmesh.ops.translate(bm, vec=G(*at), verts=bm.verts)
    new_obj('gem', bm, material, smooth=False, parent=r)


def spike(r, base, direction, length, radius, material, seg=6):
    """base에서 direction(게임 좌표)으로 뻗은 뿔"""
    bm = lathe([(radius, 0), (radius * 0.6, length * 0.5), (0, length)], seg=seg)
    d = G(*direction).normalized()
    q = Vector((0, 0, 1)).rotation_difference(d)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=Vector(), matrix=q.to_matrix())
    bmesh.ops.translate(bm, vec=G(*base), verts=bm.verts)
    new_obj('spike', bm, material, parent=r)


def inlay(r, y0, y1, material, width=0.012, z=0.0115, x=0.0):
    """칼날 양면 가운데 띠 (빛나는 홈·상감)"""
    for s in (-1, 1):
        new_obj('inlay', box(width, y1 - y0, 0.003, at=(x, (y0 + y1) / 2, s * z)), material, smooth=False, parent=r)


def L_azure():  # 청룡검: 푸른 강철, 옥 코등이에 용 뿔, 푸른 수술, 날에 빛나는 홈
    r = root('L_azure')
    hilt(r, metal=JADE(), wrap=BLUE_SILK(), tcol=BLUE_SILK(), guard_w=0.2)
    new_obj('blade', blade(1.02, 0.062, thick=0.02, start=-0.1, tip=0.1), AZURE(), sharp=0.5, parent=r)
    inlay(r, -0.85, -0.16, AZGLOW())
    for s in (-1, 1):  # 용 뿔: 코등이 양끝에서 칼끝 쪽으로 휜다
        spike(r, (s * 0.09, -0.07, 0), (s * 0.5, -1, 0), 0.12, 0.014, JADE())
        spike(r, (s * 0.06, -0.09, 0.02), (s * 0.3, -1, 0.4), 0.08, 0.01, JADE())
    gem(r, (0, -0.09, 0.03), 0.018, AZGLOW())
    gem(r, (0, -0.09, -0.03), 0.018, AZGLOW())
    ends(r, (0, -0.1 - 1.02 * 0.95, 0), (0, -0.16, 0))


def L_heavendemon():  # 천마검: 검은 날, 붉게 타는 날선, 뿔 달린 코등이, 붉은 보석
    r = root('L_heavendemon')
    hilt(r, metal=BLACK(), wrap=CRIMSON(), tcol=CRIMSON(), guard_mat=BLACK(), guard_w=0.22)
    new_obj('blade', blade(1.05, 0.07, thick=0.022, start=-0.1, tip=0.12), BLACK(), sharp=0.5, parent=r)
    for s in (-1, 1):
        pts = [(s * 0.034 * (1 - 0.1 * t), -0.14 - t * 1.05 * 0.86, 0) for t in [i / 10 for i in range(11)]]
        new_obj('edge', tube_path(pts, 0.004, seg=4), REDGLOW(), parent=r)
        spike(r, (s * 0.1, -0.08, 0), (s * 0.6, 1, 0), 0.14, 0.016, BLACK())
    inlay(r, -0.6, -0.16, REDGLOW(), width=0.008)
    gem(r, (0, -0.085, 0.035), 0.024, REDGLOW())
    gem(r, (0, -0.085, -0.035), 0.024, REDGLOW())
    ends(r, (0, -0.1 - 1.05 * 0.95, 0), (0, -0.16, 0))


def L_taiqing():  # 태청검: 흰 날, 팔괘 코등이, 흰 수술, 옅은 푸른 빛 홈
    r = root('L_taiqing')
    hilt(r, metal=PALE(), wrap=WHITE_SILK(), tcol=WHITE_SILK(), guard='bar', guard_w=0.01)
    new_obj('blade', blade(1.0, 0.056, thick=0.018, start=-0.1, tip=0.1), PALE(), sharp=0.5, parent=r)
    inlay(r, -0.95, -0.16, AZGLOW(), width=0.006)
    # 팔괘 코등이: 팔각 판 + 괘 막대
    bm = lathe([(0, -0.1), (0.085, -0.1), (0.09, -0.085), (0.085, -0.07), (0, -0.07)], seg=8)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=G(0, -0.085, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
    new_obj('bagua', bm, PALE(), smooth=False, parent=r)
    for k in range(8):
        a = 2 * math.pi * k / 8
        for j, rr in enumerate((0.05, 0.062, 0.074)):
            broken = (k >> j) & 1
            for half in ((-1, 1) if broken else (0,)):
                off = half * 0.006
                cx, cy = math.cos(a) * rr - math.sin(a) * off, -0.085 + math.sin(a) * rr + math.cos(a) * off
                b = box(0.007, 0.018 if not broken else 0.007, 0.004, at=(cx, cy, 0.017))
                bmesh.ops.rotate(b, verts=b.verts, cent=G(cx, cy, 0.017), matrix=Matrix.Rotation(-a, 3, 'Y'))
                new_obj('gua', b, INKM(), smooth=False, parent=r)
    ends(r, (0, -0.1 - 0.95, 0), (0, -0.16, 0))


def L_ganjiang():  # 간장(검은 청동, 수컷)·막야(흰 강철, 암컷) 한 쌍
    for name, steel, guardm, wrapm, tc in (('L_ganjiang_a', BRONZE(), BLACK(), CRIMSON(), CRIMSON()), ('L_ganjiang_b', PALE(), GOLD(), WHITE_SILK(), WHITE_SILK())):
        r = root(name)
        hilt(r, metal=guardm, wrap=wrapm, tcol=tc, guard_w=0.15)
        new_obj('blade', blade(0.84, 0.056, thick=0.02, start=-0.1, tip=0.12, wave=(0.008, 6)), steel, sharp=0.5, parent=r)
        inlay(r, -0.7, -0.16, GOLD() if name.endswith('a') else BLACK(), width=0.007)
        ends(r, (0, -0.1 - 0.84 * 0.95, 0), (0, -0.16, 0))


def L_taia():  # 태아검: 고대 청동 대검, 금 상감, 넓은 날과 무거운 코등이
    r = root('L_taia')
    hilt(r, handle=0.38, guard='bar', pommel='cap', guard_w=0.36, metal=GOLD(), wrap=CRIMSON())
    length, width = 1.4, 0.17
    new_obj('blade', blade(length, width, thick=0.036, start=-0.1, tip=0.09), BRONZE(), sharp=0.5, parent=r)
    inlay(r, -0.2 - length * 0.7, -0.2, GOLD(), width=0.03, z=0.016)
    for k in range(5):  # 금 무늬 마름모
        y = -0.3 - k * 0.22
        b = box(0.05, 0.05, 0.004, at=(0, y, 0.018))
        bmesh.ops.rotate(b, verts=b.verts, cent=G(0, y, 0.018), matrix=Matrix.Rotation(math.pi / 4, 3, 'Y'))
        new_obj('rune', b, GOLD(), smooth=False, parent=r)
    for s in (-1, 1):
        spike(r, (s * 0.18, -0.085, 0), (s, -0.4, 0), 0.08, 0.03, GOLD())
    ends(r, (0, -0.1 - length * 0.95, 0), (0, -0.16, 0))


def L_whitetiger():  # 백호참마도: 흰 넓은 도, 범 줄무늬, 흰 털 수술
    r = root('L_whitetiger')
    hilt(r, guard='disc', pommel='ring', metal=PALE(), wrap=INKM(), tcol=WHITE_SILK())
    length, width, curve = 1.0, 0.13, 0.1
    new_obj('blade', blade(length, width, curve=curve, thick=0.03, single=True, tip=0.2, start=-0.1, flare=0.35), WHITE(), sharp=0.5, parent=r)
    for k in range(6):  # 등 쪽 범 줄무늬: 칼등에서 날 쪽으로 뻗은 검은 쐐기
        t = 0.12 + k * 0.12
        y = -0.1 - t * length
        cx = curve * t * t
        w = width / 2 * (1 + 0.35 * math.sin(t * math.pi * 0.85))
        for z in (-1, 1):
            bm = bmesh.new()
            vs = [bm.verts.new(G(*p)) for p in [(cx - w, y + 0.02, z * 0.0105), (cx - w, y - 0.02, z * 0.0105), (cx - w + w * 0.9, y - 0.03, z * 0.006)]]
            bm.faces.new(vs if z > 0 else list(reversed(vs)))
            new_obj('stripe', bm, INKM(), smooth=False, parent=r)
    ends(r, (curve, -0.1 - length * 0.95, 0), (0, -0.16, 0))


def L_ghostshadow():  # 귀영비수: 그림자 같은 검은 물결 날, 보랏빛 날선
    r = root('L_ghostshadow')
    hilt(r, handle=0.13, guard='jian', pommel='cap', guard_w=0.1, metal=SHADOW(), wrap=INKM())
    new_obj('blade', blade(0.4, 0.07, thick=0.02, start=-0.1, tip=0.3, wave=(0.012, 5)), SHADOW(), sharp=0.5, parent=r)
    inlay(r, -0.42, -0.14, VIOLET(), width=0.006)
    gem(r, (0, 0.08, 0), 0.02, VIOLET())
    ends(r, (0, -0.1 - 0.4 * 0.95, 0), (0, -0.16, 0))


def L_ruyi():  # 여의: 검붉은 쇠 몸통, 양끝 굵은 금 고리와 새김
    r = root('L_ruyi')
    length = 2.1
    y0, y1 = length * 0.28, -length * 0.72
    new_obj('shaft', lathe([(0.032, y0), (0.034, (y0 + y1) / 2), (0.032, y1)], seg=12), CRIMSON(), parent=r)
    for y, s in ((y0, 1), (y1, -1)):
        new_obj('cap', lathe([(0.045, y - s * 0.2), (0.05, y - s * 0.17), (0.05, y - s * 0.02), (0.04, y), (0, y + s * 0.01)], seg=14), GOLD(), parent=r)
        for k in range(4):  # 구름 새김 대신 볼록한 테
            yy = y - s * (0.04 + k * 0.04)
            new_obj('ring', lathe([(0.05, yy - 0.008), (0.056, yy), (0.05, yy + 0.008)], seg=14), GOLD(), parent=r)
    ends(r, (0, y1 - 0.02, 0), (0, -length * 0.37, 0))


def L_vermilion():  # 염왕의창: 불꽃처럼 물결치는 붉은 창날, 금 투겁, 주작 깃털
    r = root('L_vermilion')
    y1 = pole(r, 2.4, wood=CRIMSON(), metal=GOLD())
    new_obj('socket', lathe([(0.038, y1 + 0.01), (0.034, y1 - 0.08), (0.024, y1 - 0.16)], seg=10), GOLD(), parent=r)
    new_obj('head', blade(0.46, 0.1, thick=0.03, start=y1 - 0.15, tip=0.4, flare=0.4, wave=(0.02, 4)), FIRE(), sharp=0.5, parent=r)
    for s in (-1, 1):  # 옆 불꽃 갈퀴
        spike(r, (s * 0.03, y1 - 0.17, 0), (s, 0.5, 0), 0.12, 0.016, FIRE())
    for k in range(10):  # 주작 깃털
        a = 2 * math.pi * k / 10
        dx, dz = math.cos(a), math.sin(a)
        pts = [(dx * 0.03, y1 - 0.02, dz * 0.03), (dx * 0.1, y1 + 0.1, dz * 0.1), (dx * 0.12, y1 + 0.26, dz * 0.12)]
        new_obj('feather', tube_path(pts, 0.015, seg=4, radii=[0.012, 0.022, 0.004]), CRIMSON() if k % 2 else GOLD(), parent=r)
    ends(r, (0, y1 - 0.15 - 0.46, 0), (0, -2.4 * 0.37, 0))


def L_yellowdragon():  # 황룡언월도: 금빛 넓은 날, 용 비늘 소켓, 초록 자루
    r = root('L_yellowdragon')
    y1 = pole(r, 2.3, wood=mat('dragon_green', '#2f5b3a', 0.2, 0.5), metal=GOLD())
    new_obj('socket', lathe([(0.04, y1 + 0.04), (0.05, y1 - 0.02), (0.038, y1 - 0.12)], seg=12), GOLD(), parent=r)
    new_obj('head', blade(0.7, 0.2, curve=0.16, thick=0.032, single=True, tip=0.25, start=y1 - 0.08, flare=0.5), GOLD(), sharp=0.5, parent=r)
    inlay(r, y1 - 0.6, y1 - 0.15, mat('dragon_red', '#b3261e', 0.3, 0.4), width=0.02, x=0.0)
    for k in range(5):  # 용 지느러미 같은 등 가시
        y = y1 - 0.18 - k * 0.09
        spike(r, (-0.1 - k * 0.004, y, 0), (-1, 0.6, 0), 0.06, 0.012, GOLD())
    tassel(r, (0.02, y1 + 0.04, 0), length=0.28, strands=9, spread=0.04, color=mat('dragon_red', '#b3261e', 0.3, 0.4))
    ends(r, (0.16, y1 - 0.08 - 0.7, 0), (0, -2.3 * 0.37, 0))


def L_breaksky():  # 파천권갑: 검은 쇠에 금 테, 주먹 쪽 가시
    r = root('L_breaksky')
    for k in range(4):
        y = -0.2 - k * 0.055
        rr = 0.082 - k * 0.002
        new_obj('plate', lathe([(rr, y + 0.04), (rr + 0.014, y), (rr + 0.005, y - 0.03)], seg=16), BLACK() if k % 2 else GOLD(), parent=r)
    for a in range(8):
        t = 2 * math.pi * a / 8
        spike(r, (math.cos(t) * 0.09, -0.39, math.sin(t) * 0.09), (math.cos(t) * 0.5, -1, math.sin(t) * 0.5), 0.06, 0.014, GOLD())
    gem(r, (0, -0.28, 0.095), 0.02, REDGLOW())


def L_thunder():  # 뇌정쌍괴: 검은 쇠 괴에 벼락처럼 꺾인 푸른 빛줄
    r = root('L_thunder')
    body = lathe([(0, -0.3), (0.024, -0.295), (0.03, -0.27), (0.032, 0.0), (0.03, 0.27), (0.024, 0.295), (0, 0.3)], seg=12, axis='z', at=(0, -0.28, 0.08))
    new_obj('body', body, BLACK(), parent=r)
    new_obj('handle', lathe([(0.02, -0.4), (0.024, -0.37), (0.02, -0.33), (0.022, -0.28)], seg=10, at=(0, 0, 0.08 + 0.2)), CRIMSON(), parent=r)
    zig = [(0.033 * (1 if i % 2 else -1) * 0.0 + 0.0, -0.28 + 0.033, 0.08 - 0.26 + i * 0.052) for i in range(11)]
    zig = [(x + (0.012 if i % 2 else -0.012), y, z) for i, (x, y, z) in enumerate(zig)]
    new_obj('bolt', tube_path(zig, 0.006, seg=4), CYAN(), parent=r)
    for z in (-0.22, 0.22):
        new_obj('band', lathe([(0.033, -0.01), (0.036, 0), (0.033, 0.01)], seg=12, axis='z', at=(0, -0.28, 0.08 + z)), GOLD(), parent=r)


def L_heavenfan():  # 천기선: 흰 깃털 부채(우선), 옥 손잡이
    r = root('L_heavenfan')
    new_obj('handle', lathe([(0.02, 0.14), (0.024, 0.1), (0.024, -0.05), (0.03, -0.08)], seg=10), JADE(), parent=r)
    new_obj('cap', lathe([(0.03, 0.14), (0.034, 0.155), (0, 0.17)], seg=10), GOLD(), parent=r)
    n = 13
    for i in range(n):
        a = -1.0 + 2.0 * i / (n - 1)
        L = 0.42 - 0.06 * abs(a) ** 2
        cx, cy = math.sin(a * 0.75) * 0.02, -0.08
        dx, dy = math.sin(a * 0.75), -math.cos(a * 0.75)
        def part(t0, t1, material):
            rings = []
            for j in range(7):
                t = t0 + (t1 - t0) * j / 6
                w = 0.045 * math.sin(math.pi * min(1, t * 1.05)) ** 0.6 + 0.003
                px, py = cx + dx * L * t, cy + dy * L * t
                nx, ny = -dy, dx
                z = 0.004 * (i - n / 2) * 0.3 + 0.01 * math.sin(t * math.pi)
                rings.append([G(px + nx * w, py + ny * w, z), G(px, py, z + 0.003), G(px - nx * w, py - ny * w, z), G(px, py, z - 0.003)])
            bm = loft(rings, cap0=False, cap1=False)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
            new_obj('feather', bm, material, parent=r)
        part(0.0, 0.78, FEATHER())
        part(0.78, 1.0, FEATHER2())
        new_obj('quill', tube_path([(cx, cy, 0.006), (cx + dx * L * 0.9, cy + dy * L * 0.9, 0.006)], 0.003, seg=4), FEATHER2(), parent=r)
    tassel(r, (0, 0.18, 0), length=0.14, strands=5, color=JADE())
    ends(r, (0, -0.48, 0), (0, -0.1, 0))


def L_goldwhip():  # 금사연환편: 촘촘한 금 마디 13개, 금 촉
    r = root('L_goldwhip')
    new_obj('handle', lathe([(0.024, 0.16), (0.028, 0.1), (0.028, -0.04), (0.032, -0.06)], seg=10), CRIMSON(), parent=r)
    new_obj('cap', lathe([(0.032, 0.16), (0.036, 0.17), (0, 0.2)], seg=10), GOLD(), parent=r)
    curve = [Vector((0, -0.06, 0)), Vector((0.12, -0.55, 0.12)), Vector((-0.18, -1.05, 0.28)), Vector((0.12, -1.6, 0.1))]

    def at(t):
        p0, p1, p2, p3 = curve
        u = 1 - t
        return p0 * u ** 3 + p1 * 3 * u * u * t + p2 * 3 * u * t * t + p3 * t ** 3
    segs = 14
    for i in range(segs):
        a, b = at(i / segs + 0.004), at((i + 1) / segs - 0.004)
        d = b - a
        L = d.length
        mid = (a + b) / 2
        bm = lathe([(0.01, -L / 2), (0.016, -L / 4), (0.016, L / 4), (0.01, L / 2)], seg=6)
        q = Vector((0, 0, 1)).rotation_difference(G(d.x, d.y, d.z).normalized())
        bmesh.ops.rotate(bm, verts=bm.verts, cent=Vector(), matrix=q.to_matrix())
        bmesh.ops.translate(bm, vec=G(mid.x, mid.y, mid.z), verts=bm.verts)
        new_obj('link', bm, GOLD(), smooth=False, parent=r)
    e = at(1.0)
    d = (at(1.0) - at(0.95)).normalized()
    bm = lathe([(0.022, 0), (0.026, 0.03), (0, 0.12)], seg=8)
    q = Vector((0, 0, 1)).rotation_difference(G(d.x, d.y, d.z).normalized())
    bmesh.ops.rotate(bm, verts=bm.verts, cent=Vector(), matrix=q.to_matrix())
    bmesh.ops.translate(bm, vec=G(e.x, e.y, e.z), verts=bm.verts)
    new_obj('dart', bm, GOLD(), parent=r)
    ends(r, (0.12, -1.6, 0.1), (0, -0.4, 0.1))


def L_blacktortoise():  # 현무순: 거북 등껍질 육각 판, 금 테, 뱀 머리 징
    r = root('L_blacktortoise')
    c = (0, -0.25, 0.14)
    R = 0.38
    rings = []
    for i in range(7):
        rr = R * (i / 6) if i else 0.001
        bulge = 0.09 * (1 - (i / 6) ** 2)
        rings.append([G(c[0] + math.cos(2 * math.pi * k / 32) * rr, c[1] + math.sin(2 * math.pi * k / 32) * rr * 1.1, c[2] + bulge) for k in range(32)])
    back = [G(c[0] + math.cos(2 * math.pi * k / 32) * R, c[1] + math.sin(2 * math.pi * k / 32) * R * 1.1, c[2] - 0.03) for k in range(32)]
    bm = loft(rings + [back], cap0=False, cap1=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-3)
    new_obj('shell', bm, SHELL(), parent=r)
    # 육각 판: 가운데 하나 + 둘레 여섯
    hexes = [(0, 0)] + [(math.cos(a) * 0.19, math.sin(a) * 0.19 * 1.1) for a in [k * math.pi / 3 + math.pi / 6 for k in range(6)]]
    for hx, hy in hexes:
        d = math.hypot(hx / R, hy / (R * 1.1))
        z = c[2] + 0.09 * (1 - d * d) + 0.008
        prof = [(0, -0.01), (0.085, -0.01), (0.085, 0.004), (0.07, 0.014), (0, 0.016)]
        hb = lathe(prof, seg=6)
        bmesh.ops.rotate(hb, verts=hb.verts, cent=Vector(), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
        bmesh.ops.translate(hb, vec=G(c[0] + hx, c[1] + hy, z), verts=hb.verts)
        new_obj('scute', hb, mat('shell_light', '#4f6b52', 0.3, 0.4), smooth=False, parent=r)
    ring = [(c[0] + math.cos(a) * R, c[1] + math.sin(a) * R * 1.1, c[2] - 0.005) for a in [i * 2 * math.pi / 36 for i in range(36)]]
    new_obj('rim', tube_path(ring, 0.024, seg=6, closed=True), GOLD(), parent=r)
    gem(r, (c[0], c[1], c[2] + 0.12), 0.03, mat('jade_glow', '#62e0a8', 0.0, 0.4, emit=1.5))


LEGEND_BUILDERS = [L_azure, L_heavendemon, L_taiqing, L_ganjiang, L_taia, L_whitetiger, L_ghostshadow, L_ruyi, L_vermilion, L_yellowdragon, L_breaksky, L_thunder, L_heavenfan, L_goldwhip, L_blacktortoise]


# ───────── 삿갓 ─────────
def hat():
    r = root('hat')
    R, H = 0.58, 0.3
    # 대나무 살이 보이게 띠를 번갈아 칠한다 (두 재질)
    n = 24
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        bm = bmesh.new()
        rows = 6
        grid = []
        for j in range(rows + 1):
            t = j / rows
            rr = R * t
            y = H * (1 - t) - 0.03 * math.sin(t * math.pi)  # 살짝 오목한 원뿔
            if t > 0.88:
                y -= (t - 0.88) * 0.25  # 가장자리는 아래로 처진다
            grid.append([bm.verts.new(G(math.cos(a) * rr, y, math.sin(a) * rr)) for a in (a0, (a0 + a1) / 2, a1)])
        for j in range(rows):
            for i in range(2):
                f = (grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1])
                if len(set(f)) == 4:
                    bm.faces.new(f)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.012)
        new_obj('straw', bm, STRAW() if k % 2 else STRAW2(), parent=r)
    # 테두리 띠, 꼭지, 턱끈
    ring = [(math.cos(a) * R * 1.0, -0.06, math.sin(a) * R) for a in [i * 2 * math.pi / 40 for i in range(40)]]
    new_obj('rim', tube_path(ring, 0.014, seg=6, closed=True), DWOOD(), parent=r)
    new_obj('knob', lathe([(0.04, H - 0.02), (0.035, H + 0.03), (0, H + 0.05)], seg=10), DWOOD(), parent=r)
    for s in (-1, 1):
        pts = [(s * 0.2, 0.04, 0.0), (s * 0.19, -0.15, 0.05), (s * 0.1, -0.33, 0.1), (0, -0.36, 0.11)]
        new_obj('strap', tube_path(pts, 0.008, seg=5), INKM(), parent=r)
    return r


# ───────── 배경 ─────────
def merge(objs, name, parent):
    """같은 재질 조각을 하나로 (그리기 호출 줄이기)"""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.parent = parent
    return o


def pine(name, seed, height=4.2, lean=0.5):
    rnd = random.Random(seed)
    r = root(name)
    # 줄기: 굽이치며 가늘어진다
    pts, radii = [], []
    x = z = 0.0
    for i in range(9):
        t = i / 8
        x += rnd.uniform(-0.1, 0.1) + lean * 0.08 * math.sin(t * 2.2)
        z += rnd.uniform(-0.08, 0.08)
        pts.append((x, t * height, z))
        radii.append(0.17 * (1 - t * 0.75) + (0.06 if i == 0 else 0))
    trunk = [new_obj('trunk', tube_path(pts, 0.1, seg=9, radii=radii), BARK(), sharp=None, parent=r)]
    pads = []
    # 가지 + 구름처럼 납작한 솔잎 덩어리 (동양화 소나무)
    for i in range(6):
        t = 0.45 + i * 0.1
        base = Vector(pts[min(8, int(t * 8))])
        a = rnd.uniform(0, 2 * math.pi) if i else 0.3
        L = (1.5 - t) * 1.6 * rnd.uniform(0.8, 1.1)
        end = base + Vector((math.cos(a) * L, rnd.uniform(0.1, 0.45), math.sin(a) * L))
        mid = (base + end) / 2 + Vector((0, 0.15, 0))
        trunk.append(new_obj('branch', tube_path([tuple(base), tuple(mid), tuple(end)], 0.05, seg=6, radii=[0.07, 0.05, 0.03]), BARK(), sharp=None, parent=r))
        pads.append((end, 0.55 + L * 0.35))
    pads.append((Vector(pts[-1]) + Vector((0, 0.15, 0)), 0.75))
    needles, lights = [], []
    for (c, s) in pads:
        for k in range(3):
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
            for v in bm.verts:
                v.co.x *= 1 + rnd.uniform(-0.12, 0.12)
                v.co.y *= 1 + rnd.uniform(-0.12, 0.12)
                v.co.z *= 0.32 + rnd.uniform(-0.05, 0.05)
                if v.co.z < 0:
                    v.co.z *= 0.5  # 아래는 평평하게
            off = Vector((rnd.uniform(-0.4, 0.4) * s, rnd.uniform(-0.2, 0.15), rnd.uniform(-0.4, 0.4) * s)) if k else Vector()
            sc = s * (1 if k == 0 else rnd.uniform(0.55, 0.75))
            bmesh.ops.scale(bm, vec=Vector((sc, sc, sc)), verts=bm.verts)
            bmesh.ops.translate(bm, vec=G(c.x + off.x, c.y + off.y, c.z + off.z), verts=bm.verts)
            o = new_obj('pad', bm, NEEDLE() if k == 0 else NEEDLE2(), smooth=True, sharp=0.9, parent=r)
            (needles if k == 0 else lights).append(o)
    merge(trunk, name + '_wood', r)
    merge(needles, name + '_needle', r)
    merge(lights, name + '_needle2', r)
    return r


def rock(name, seed, size=(1, 0.7, 0.9)):
    rnd = random.Random(seed)
    r = root(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.5)
    # 큰 평면 몇 개로 깎아 각진 바위 결
    planes = [(Vector((rnd.uniform(-1, 1), rnd.uniform(-0.3, 1), rnd.uniform(-1, 1))).normalized(), rnd.uniform(0.32, 0.45)) for _ in range(9)]
    for v in bm.verts:
        p = v.co.copy()
        for n, d in planes:
            k = p.dot(n) - d
            if k > 0:
                p -= n * k
        p.x *= size[0]
        p.y *= size[2]
        p.z *= size[1]
        if p.z < -0.1:
            p.z = -0.1 - (p.z + 0.1) * 0.2
        v.co = p + Vector((0, 0, 0.1))
    bmesh.ops.translate(bm, vec=Vector((0, 0, 0)), verts=bm.verts)
    o = new_obj(name + '_stone', bm, STONE(), smooth=True, sharp=0.5, parent=r)
    # 위쪽에 이끼: 위를 향한 면만 복제해 조금 띄운다
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    gone = [f for f in bm.faces if f.normal.z < 0.82]
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    for v in bm.verts:
        v.co.z += 0.012
    if bm.faces:
        new_obj(name + '_moss', bm, MOSS(), smooth=True, sharp=0.9, parent=r)
    else:
        bm.free()
    return r


def lantern():
    """석등: 받침·기둥·화사석(불 칸)·지붕돌·보주"""
    r = root('lantern')
    parts = [
        lathe([(0.42, 0), (0.42, 0.12), (0.34, 0.16), (0.3, 0.2)], seg=8),
        lathe([(0.13, 0.2), (0.12, 0.8), (0.13, 0.86)], seg=8),
        lathe([(0.3, 0.86), (0.34, 0.92), (0.34, 0.98), (0.26, 1.0)], seg=8),
    ]
    objs = [new_obj('l', p, STONE(), sharp=0.7, parent=r) for p in parts]
    # 화사석: 네 기둥 사이로 불빛
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        objs.append(new_obj('post', box(0.07, 0.34, 0.07, at=(math.cos(a) * 0.2, 1.17, math.sin(a) * 0.2), bevel=0.01), STONE(), parent=r))
    new_obj('glow', box(0.24, 0.24, 0.24, at=(0, 1.17, 0)), FLAME(), smooth=False, parent=r)
    objs.append(new_obj('roof', lathe([(0.3, 1.34), (0.5, 1.36), (0.52, 1.42), (0.3, 1.5), (0.12, 1.62), (0.06, 1.66)], seg=8), STONE2(), sharp=0.7, parent=r))
    objs.append(new_obj('jewel', lathe([(0.06, 1.66), (0.09, 1.72), (0.07, 1.8), (0, 1.86)], seg=8), STONE2(), parent=r))
    merge([o for o in objs if o.active_material == STONE()], 'lantern_stone', r)
    merge([o for o in r.children if o.name.startswith(('roof', 'jewel'))], 'lantern_roof', r)
    return r


def roof(r, w, d, y, sweep=0.35, name='roof', ox=0.0):
    """기와지붕: 가운데가 처지고 네 귀가 들린 면 + 용마루"""
    bm = bmesh.new()
    nx, nz = 16, 6
    grid = []
    for i in range(nx + 1):
        row = []
        u = i / nx * 2 - 1
        for j in range(nz + 1):
            v = j / nz * 2 - 1
            x, z = u * w / 2, v * d / 2
            yy = y + (1 - abs(v)) * d * 0.45 - abs(v) ** 2 * 0.1  # 앞뒤 경사, 처마 쪽 오목
            yy += sweep * abs(u) ** 4 * abs(v)  # 귀솟음
            row.append(bm.verts.new(G(x + ox, yy, z)))
        grid.append(row)
    for i in range(nx):
        for j in range(nz):
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.12)
    o = new_obj(name, bm, TILE(), sharp=0.8, parent=r)
    ridge = [(ox + u * w / 2 * 0.92, y + d * 0.45 + 0.08 + 0.12 * abs(u) ** 3, 0) for u in [i / 10 * 2 - 1 for i in range(11)]]
    new_obj(name + '_ridge', tube_path(ridge, 0.09, seg=6), TILE(), parent=r)
    for s in (-1, 1):  # 용마루 끝 치미
        new_obj(name + '_chimi', lathe([(0.12, 0), (0.1, 0.18), (0.04, 0.3), (0, 0.34)], seg=6, at=(ox + s * w / 2 * 0.92, y + d * 0.45 + 0.18, 0)), TILE(), parent=r)
    return o


def gate():
    """산문 패루: 붉은 기둥 넷, 단청 들보, 가운데 편액, 기와지붕 셋"""
    r = root('gate')
    xs = (-3.0, -1.3, 1.3, 3.0)
    for x in xs:
        new_obj('pillar', lathe([(0.26, 0), (0.26, 0.3), (0.17, 0.36), (0.16, 4.2 if abs(x) < 2 else 3.4)], seg=12, at=(x, 0, 0)), PILLAR(), parent=r)
        new_obj('plinth', box(0.62, 0.36, 0.62, at=(x, 0.18, 0), bevel=0.03), STONE(), parent=r)
    # 들보
    new_obj('beam_main', box(2.9, 0.34, 0.3, at=(0, 3.75, 0), bevel=0.03), TEAL(), parent=r)
    new_obj('beam_main2', box(2.9, 0.12, 0.32, at=(0, 3.5, 0), bevel=0.02), GOLDP(), parent=r)
    for s in (-1, 1):
        new_obj('beam_side', box(1.9, 0.3, 0.28, at=(s * 2.15, 2.95, 0), bevel=0.03), TEAL(), parent=r)
        new_obj('beam_side2', box(1.9, 0.1, 0.3, at=(s * 2.15, 2.74, 0), bevel=0.02), GOLDP(), parent=r)
    # 편액 (글씨 자리)
    new_obj('plaque', box(1.0, 0.5, 0.08, at=(0, 3.15, 0.18), bevel=0.02), INKM(), parent=r)
    new_obj('plaque_frame', box(1.1, 0.6, 0.06, at=(0, 3.15, 0.15), bevel=0.02), GOLDP(), parent=r)
    # 두공: 지붕 밑 받침 블록 줄
    for x in [i * 0.35 - 1.4 for i in range(9)]:
        new_obj('bracket', box(0.16, 0.16, 0.5, at=(x, 4.02, 0), bevel=0.02), PILLAR(), parent=r)
    roof(r, 3.9, 1.5, 4.12, sweep=0.5, name='roof_main')
    for s in (-1, 1):
        roof(r, 2.3, 1.2, 3.3, sweep=0.35, name='roof_side', ox=s * 2.15)
    return r


# ───────── 만들고 내보내기 ─────────
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    w_sword()
    w_sword('w_dualsword', 0.82, 0.052)
    w_greatsword()
    w_blade()
    w_dagger()
    w_spear()
    w_glaive()
    w_staff()
    w_tonfa()
    w_gauntlet()
    w_fan()
    w_whip()
    w_shield()
    for b in LEGEND_BUILDERS:
        b()
    hat()
    pine('pine_a', 1, 4.2, 0.6)
    pine('pine_b', 5, 3.4, -0.4)
    rock('rock_a', 2, (1.2, 0.75, 1.0))
    rock('rock_b', 3, (0.8, 0.9, 0.7))
    rock('rock_c', 9, (1.6, 0.5, 1.1))
    lantern()
    gate()
    # 이름이 겹친 손잡이 조각(grip) 정리: 부모 없는 것은 없어야 한다
    for o in bpy.data.objects:
        if o.parent is None and not o.name.startswith(('w_', 'L_', 'hat', 'pine', 'rock', 'lantern', 'gate')):
            raise SystemExit(f'부모 없는 조각: {o.name}')
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(OUT), export_format='GLB', export_apply=True, export_yup=True,
                              export_draco_mesh_compression_enable=False, export_extras=False, export_cameras=False, export_lights=False)
    print('wrote', os.path.abspath(OUT), os.path.getsize(OUT), 'bytes', file=sys.stderr)


if __name__ == '__main__':
    build()
