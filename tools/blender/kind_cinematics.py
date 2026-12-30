# DroneWars — destruction cinematics for the 6 remaining target kinds.
# Blender 4.5 LTS headless. Usage:
#   blender -b --python tools/blender/kind_cinematics.py -- <kind> <mode>
#   kind:  bridge | sam | depot | radar | command | fob
#   mode:  still | preview | final   (final -> public/cinematics/<kind>-destroyed.mp4)
#
# All kinds share the owner-approved airfield look via cinematic_lib.py
# (overcast, mist fog, animated fire shader, soft smoke, sparks, motion blur).
#
# Animation safety rules (learned from the airfield pipeline):
#  - always key frame 1 (or f0-1) before animating a channel (constant extrapolation)
#  - after set_origin()/join_and_place() the object location CHANGES — key_loc
#    values must be absolute post-origin locations
#  - point lights: use_shadow=False (see cinematic_lib)

import bpy
import math
import os
import sys
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cinematic_lib as L

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
KIND = argv[0] if argv else 'bridge'
MODE = argv[1] if len(argv) > 1 else 'still'

F_IMPACT = 30
FRAMES = L.FRAMES


def key_rot(obj, frame, rot):
    obj.rotation_euler = rot
    obj.keyframe_insert(data_path='rotation_euler', frame=frame)


def set_origin(obj, point):
    bpy.context.scene.cursor.location = point
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')


def V(loc):
    """Normalise 2- or 3-tuple to a 3D Vector (z=0 default)."""
    return Vector((loc[0], loc[1], loc[2] if len(loc) > 2 else 0.0))


def sandbag_wall(name, start, end, mats, rows=2, bag=0.55):
    s = V(start)
    e = V(end)
    n = max(2, int((e - s).length / (bag * 1.7)))
    for r in range(rows):
        for i in range(n):
            p = s.lerp(e, i / max(1, n - 1))
            off = Vector((0, 0, 0.28 + r * 0.42))
            if r % 2 == 1:
                off += (e - s).normalized() * bag * 0.5
            L.add_sphere(f'{name}_{r}_{i}', p + off, bag, mats['sandbag'], scale=(1.0, 0.75, 0.55))


def truck(name, loc, rot_z, mats, scale=1.0):
    parts = []
    parts.append(L.add_box(f'{name}_chassis', (0, 0, 0.75), (2.3, 6.8, 0.5), mats['dark']))
    parts.append(L.add_box(f'{name}_cab', (0, 2.4, 1.7), (2.2, 2.0, 1.7), mats['olive'], bevel=0.1))
    parts.append(L.add_box(f'{name}_cargo', (0, -1.4, 1.6), (2.3, 3.6, 1.5), mats['olive'], bevel=0.08))
    parts.append(L.add_box(f'{name}_windshield', (0, 3.35, 1.95), (1.9, 0.08, 0.7), mats['glass']))
    for wy in (-2.3, 0.0, 2.4):
        for sx in (-1.15, 1.15):
            parts.append(L.add_cyl(f'{name}_wheel_{wy}_{sx}', (sx, wy, 0.5), 0.5, 0.35, mats['dark'], rot=(0, math.pi / 2, 0), vertices=12))
    return L.join_and_place(parts, name, V(loc), rot_z, scale)


# ---------------------------------------------------------------------------
# BRIDGE — river crossing, mid-span collapse
# ---------------------------------------------------------------------------

def build_bridge(mats):
    L.set_seed(101)
    L.add_ground(mats['mud'], displace=False)
    DECK_Z = 5.0
    L.add_box('river', (0, 0, 0.0), (300, 24, 0.1), mats['water'])
    for sy in (-1, 1):
        L.add_box(f'bank_{sy}', (0, sy * 13.5, 0.7), (300, 3.0, 1.4), mats['mud'])
        L.add_box(f'approach_{sy}', (0, sy * 27, 0.06), (9, 20, 0.12), mats['asphalt'])
        # ramp deck end -> ground (kalle silla poole: -sy märk)
        L.add_box(f'ramp_{sy}', (0, sy * 24, 2.5), (7.5, 8.2, 0.4), mats['concrete'], rot=(-sy * 0.69, 0, 0))
    segs = {}
    for name, y0, y1 in (('south', -21, -6), ('mid', -6, 6), ('north', 6, 21)):
        cy = (y0 + y1) / 2
        parts = [L.add_box(f'deck_{name}', (0, cy, DECK_Z), (7.5, y1 - y0, 0.5), mats['concrete'])]
        for sx in (-3.6, 3.6):
            for i in range(int((y1 - y0) / 3)):
                py = y0 + 1.5 + i * 3
                parts.append(L.add_box(f'rail_post_{name}_{sx}_{i}', (sx, py, DECK_Z + 0.9), (0.12, 0.12, 1.3), mats['steel']))
            parts.append(L.add_box(f'rail_{name}_{sx}', (sx, cy, DECK_Z + 1.5), (0.1, y1 - y0, 0.1), mats['steel']))
        seg = L.join_and_place(parts, f'deck_{name}', Vector((0, 0, 0)))
        # origin segmenti enda keskpunkti — kukub ümber selle
        set_origin(seg, (0, cy, DECK_Z))
        L.key_loc(seg, 1, (0, cy, DECK_Z))
        key_rot(seg, 1, (0, 0, 0))
        segs[name] = (seg, cy)
    for sy in (-1, 1):
        L.add_box(f'pier_{sy}', (0, sy * 7, 2.2), (5.5, 2.2, 4.4), mats['concrete'], bevel=0.1)
        L.add_box(f'pier_cap_{sy}', (0, sy * 7, 4.6), (7.0, 3.0, 0.5), mats['concrete'])

    def collapse():
        mid, mid_cy = segs['mid']
        for f, dz, rx in ((31, 0.0, 0.0), (40, -1.2, 0.10), (55, -3.4, 0.28), (FRAMES, -4.6, 0.42)):
            L.key_loc(mid, f, (0, mid_cy, DECK_Z + dz))
            key_rot(mid, f, (rx, 0, 0))
        north, north_cy = segs['north']
        for f, dz, rx in ((31, 0.0, 0.0), (FRAMES, -0.5, 0.05)):
            L.key_loc(north, f, (0, north_cy, DECK_Z + dz))
            key_rot(north, f, (rx, 0, 0))

    return {
        'impact': (0, 0, DECK_Z + 0.6),
        'rocket_start': (85, -65, 80),
        'camera': {'cam_start': (52, -60, 34), 'cam_end': (40, -46, 27), 'target': (0, 0, 4),
                   'blast_frames': [F_IMPACT, 44, 52], 'lens': 38},
        'main_fire_loc': (2.5, -9, DECK_Z + 0.3),
        'main_scorch': (0, -14, 0),
        'main_scorch_r': 3.0,
        'secondaries': [
            ('pier_s', (0, -7, 4.0), 44, 1.3, (0, -10.5, 0.3), (0, -11)),
            ('pier_n', (0, 7, 4.0), 52, 1.3, (0, 10.5, 0.3), (0, 11)),
        ],
        'collapse': collapse,
        'trees_inner': [(-30, -20), (28, -18), (-34, 16), (32, 20)],
    }


# ---------------------------------------------------------------------------
# SAM — missile battery with launchers, radar truck, sandbags
# ---------------------------------------------------------------------------

def sam_launcher(name, loc, rot_z, mats):
    parts = [L.add_box(f'{name}_chassis', (0, 0, 0.8), (2.5, 7.5, 0.6), mats['dark'])]
    parts.append(L.add_box(f'{name}_cab', (0, 2.8, 1.8), (2.3, 2.2, 1.8), mats['olive'], bevel=0.1))
    parts.append(L.add_box(f'{name}_launcher', (0, -1.2, 2.9), (2.4, 4.6, 1.5), mats['olive'], bevel=0.08, rot=(-0.42, 0, 0)))
    for i, (tx, tz) in enumerate(((-0.75, 3.3), (0.75, 3.3), (-0.75, 2.3), (0.75, 2.3))):
        parts.append(L.add_cyl(f'{name}_tube_{i}', (tx, -1.9, tz), 0.3, 3.8, mats['dark'], rot=(-0.42 + math.pi / 2, 0, 0), vertices=12))
        parts.append(L.add_cyl(f'{name}_missile_{i}', (tx, -2.6, tz + 0.55), 0.16, 1.2, mats['steel'], rot=(-0.42 + math.pi / 2, 0, 0), r2=0.05, vertices=10))
    for wy in (-2.6, 0.2, 2.9):
        for sx in (-1.25, 1.25):
            parts.append(L.add_cyl(f'{name}_wheel_{wy}_{sx}', (sx, wy, 0.55), 0.55, 0.4, mats['dark'], rot=(0, math.pi / 2, 0), vertices=12))
    return L.join_and_place(parts, name, V(loc), rot_z)


def build_sam(mats):
    L.set_seed(102)
    L.add_ground(mats['mud'])
    L.add_box('pad', (0, 24, 0.05), (44, 30, 0.1), mats['concrete'])
    l1 = sam_launcher('sam1', (-9, 17, 0), 0.35, mats)
    sam_launcher('sam2', (9, 22, 0), -0.5, mats)
    key_rot(l1, 1, (0, 0, 0.35))  # frame-1 guard (origin already at base)
    # radarauto
    parts = [L.add_box('radar_truck_chassis', (0, 0, 0.8), (2.4, 6.5, 0.6), mats['dark'])]
    parts.append(L.add_box('radar_truck_cab', (0, 2.3, 1.8), (2.2, 2.0, 1.8), mats['olive'], bevel=0.1))
    parts.append(L.add_box('radar_truck_box', (0, -1.2, 1.9), (2.3, 3.4, 1.9), mats['olive'], bevel=0.08))
    parts.append(L.add_cyl('radar_mast', (0, -1.2, 3.6), 0.1, 2.2, mats['steel'], vertices=8))
    parts.append(L.add_cyl('radar_dish', (0, -1.2, 4.9), 0.35, 0.7, mats['steel'], rot=(math.radians(55), 0, 0), r2=2.0, vertices=20))
    for wy in (-2.2, 2.4):
        for sx in (-1.2, 1.2):
            parts.append(L.add_cyl(f'radar_wheel_{wy}_{sx}', (sx, wy, 0.55), 0.55, 0.4, mats['dark'], rot=(0, math.pi / 2, 0), vertices=12))
    L.join_and_place(parts, 'radar_truck', Vector((0, 36, 0)), 0.15)
    sandbag_wall('bags_w', (-16, 12), (-16, 26), mats)
    sandbag_wall('bags_e', (16, 16), (16, 30), mats)
    sandbag_wall('bags_s', (-6, 10), (6, 10), mats)
    for i in range(3):
        L.add_cyl(f'spare_missile_{i}', (-2 + i * 1.1, 30, 0.35), 0.18, 3.2, mats['steel'], rot=(0, math.pi / 2, 0.2), r2=0.05, vertices=10)

    def collapse():
        for f, rx in ((31, 0.0), (45, 0.10), (FRAMES, 0.22)):
            key_rot(l1, f, (rx, 0, 0.35))

    return {
        'impact': (-9, 17, 3.4),
        'rocket_start': (90, -70, 85),
        'camera': {'cam_start': (52, -58, 32), 'cam_end': (40, -44, 25), 'target': (0, 24, 3),
                   'blast_frames': [F_IMPACT, 37, 42, 50, 58], 'lens': 40},
        'main_fire_loc': (-6, 14, 0.3),
        'main_scorch': (-9, 17, 0),
        'main_scorch_r': 4.0,
        'secondaries': [
            ('cookoff1', (-9, 15, 4.2), 37, 1.0, (-11, 13, 0.3), (-11, 13)),
            ('cookoff2', (-7.5, 19, 4.6), 42, 1.1, (-5, 20, 0.3), (-5, 20)),
            ('sam2', (9, 22, 3.4), 50, 1.4, (11, 19, 0.3), (11, 19)),
            ('radar', (0, 36, 4.5), 58, 1.3, (2, 33, 0.3), (2, 33)),
        ],
        'collapse': collapse,
        'trees_inner': [(-30, 8), (30, 12), (-26, 40), (28, 42)],
    }


# ---------------------------------------------------------------------------
# DEPOT — warehouses, crate stacks, fuel drums
# ---------------------------------------------------------------------------

def warehouse(name, loc, size, mats):
    w, d, h = size
    L.add_box(f'{name}_body', (loc[0], loc[1], h / 2), (w, d, h), mats['metal'], bevel=0.1)
    L.add_box(f'{name}_door', (loc[0], loc[1] - d / 2 - 0.05, h * 0.35), (w * 0.35, 0.1, h * 0.7), mats['dark'])
    roof_parts = []
    for sy in (-1, 1):
        roof_parts.append(L.add_box(f'{name}_roof_{sy}', (0, sy * d / 4, h + 1.1), (w + 0.6, d / 2 + 0.4, 0.25), mats['rust'], rot=(sy * 0.5, 0, 0)))
    roof = L.join_and_place(roof_parts, f'{name}_roof', Vector((loc[0], loc[1], 0)))
    set_origin(roof, (loc[0], loc[1], h))  # origin räästa kõrgusel
    L.key_loc(roof, 1, (loc[0], loc[1], h))
    key_rot(roof, 1, (0, 0, 0))
    return roof, h


def build_depot(mats):
    L.set_seed(103)
    L.add_ground(mats['mud'])
    L.add_box('yard', (0, 26, 0.05), (60, 36, 0.1), mats['concrete'])
    roof1, h1 = warehouse('wh1', (-15, 27), (18, 10, 6), mats)
    roof2, h2 = warehouse('wh2', (12, 31), (14, 9, 5), mats)
    for si, (sx, sy) in enumerate(((-2, 18), (4, 20), (-4, 34), (20, 22), (22, 36))):
        for lvl in range(3):
            for ix in range(2):
                for iy in range(2):
                    if lvl == 2 and (ix + iy) % 2 == 1:
                        continue
                    L.add_box(f'crate_{si}_{lvl}_{ix}_{iy}', (sx + ix * 1.3, sy + iy * 1.3, 0.65 + lvl * 1.25), (1.2, 1.2, 1.2), mats['crate'], bevel=0.04)
    for r in range(3):
        for i in range(6):
            L.add_cyl(f'drum_{r}_{i}', (-26 + i * 1.15, 12 + r * 1.15, 0.55), 0.45, 1.1, mats['rust'], vertices=14)
    truck('depot_truck', (24, 16, 0), 1.1, mats)

    def collapse():
        for f, dz, rx in ((31, 0.0, 0.0), (42, -1.0, 0.12), (60, -2.6, 0.30), (FRAMES, -3.4, 0.40)):
            L.key_loc(roof1, f, (-15, 27, h1 + dz))
            key_rot(roof1, f, (rx, 0, 0))
        for f, dz in ((45, 0.0), (FRAMES, -0.8)):
            L.key_loc(roof2, f, (12, 31, h2 + dz))

    return {
        'impact': (-15, 27, 7.2),
        'rocket_start': (88, -68, 82),
        'camera': {'cam_start': (54, -60, 34), 'cam_end': (42, -46, 26), 'target': (0, 26, 3),
                   'blast_frames': [F_IMPACT, 44, 52, 58, 64], 'lens': 40},
        'main_fire_loc': (-11, 22, 0.3),
        'main_scorch': (-15, 22, 0),
        'main_scorch_r': 4.5,
        'secondaries': [
            ('wh2', (12, 31, 6.2), 44, 1.4, (14, 26, 0.3), (14, 26)),
            ('crates', (4, 20, 1.5), 52, 1.5, (6, 17, 0.3), (6, 17)),
            ('drums1', (-24, 13, 1.0), 58, 1.2, (-26, 10, 0.3), (-26, 10)),
            ('drums2', (-21, 14, 1.0), 64, 1.1, (-19, 11, 0.3), (-19, 11)),
        ],
        'collapse': collapse,
        'trees_inner': [(-34, 12), (34, 14), (-30, 46), (32, 48)],
    }


# ---------------------------------------------------------------------------
# RADAR — lattice tower with big dish, shelters, small dishes
# ---------------------------------------------------------------------------

def build_radar(mats):
    L.set_seed(104)
    L.add_ground(mats['mud'])
    L.add_box('pad', (0, 26, 0.05), (40, 30, 0.1), mats['concrete'])
    TOP_Z = 12.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            L.add_cyl(f'leg_{sx}_{sy}', (sx * 1.6, 26 + sy * 1.6, TOP_Z / 2), 0.14, TOP_Z, mats['steel'], vertices=8)
    for lvl in range(1, 5):
        z = lvl * TOP_Z / 5
        for sy in (-1, 1):
            L.add_box(f'brace_x_{lvl}_{sy}', (0, 26 + sy * 1.6, z), (3.4, 0.1, 0.1), mats['steel'])
        for sx in (-1, 1):
            L.add_box(f'brace_y_{lvl}_{sx}', (sx * 1.6, 26, z), (0.1, 3.4, 0.1), mats['steel'])
    L.add_box('platform', (0, 26, TOP_Z), (4.2, 4.2, 0.3), mats['steel'])
    # suur taldrik — ehitatud ümber pöördepunkti (masti tipp), et saaks kallutada
    dish_parts = [L.add_cyl('big_dish', (0, 0, 1.6), 0.4, 1.1, mats['steel'], rot=(math.radians(-55), 0, 0), r2=3.6, vertices=28)]
    dish_parts.append(L.add_cyl('dish_feed', (0, -1.5, 2.6), 0.07, 2.6, mats['dark'], rot=(math.radians(-55), 0, 0), vertices=8))
    dish_parts.append(L.add_sphere('dish_feed_tip', (0, -2.4, 3.4), 0.18, mats['dark']))
    dish = L.join_and_place(dish_parts, 'big_dish_asm', Vector((0, 26, TOP_Z)))
    L.key_loc(dish, 1, (0, 26, TOP_Z))
    key_rot(dish, 1, (0, 0, 0))
    for i, (x, y) in enumerate(((-13, 19), (13, 33))):
        L.add_cyl(f'small_mast_{i}', (x, y, 2.5), 0.12, 5.0, mats['steel'], vertices=8)
        L.add_cyl(f'small_dish_{i}', (x, y, 5.3), 0.25, 0.5, mats['steel'], rot=(math.radians(-50), 0, 0.4 * i), r2=1.5, vertices=18)
    for i, (x, y) in enumerate(((-11, 33), (11, 18))):
        L.add_box(f'shelter_{i}', (x, y, 1.6), (6, 4, 3.2), mats['concrete'], bevel=0.08)
        L.add_box(f'shelter_door_{i}', (x, y - 2.05, 1.1), (1.2, 0.1, 2.2), mats['dark'])
        L.add_box(f'shelter_roof_{i}', (x, y, 3.35), (6.4, 4.4, 0.3), mats['dark'])
    truck('gen_truck', (16, 26, 0), -0.9, mats)
    for i in range(14):
        ang = i * math.tau / 14
        L.add_box(f'fpost_{i}', (math.cos(ang) * 24, 26 + math.sin(ang) * 20, 0.7), (0.1, 0.1, 1.4), mats['fence'])

    def collapse():
        for f, rx, rz, dz in ((31, 0.0, 0.0, 0.0), (42, 0.35, 0.15, -0.8), (60, 0.85, 0.35, -2.2), (FRAMES, 1.15, 0.5, -3.2)):
            key_rot(dish, f, (rx, 0, rz))
            L.key_loc(dish, f, (0, 26, TOP_Z + dz))

    return {
        'impact': (0, 26, TOP_Z + 2.2),
        'rocket_start': (92, -72, 88),
        'camera': {'cam_start': (52, -58, 34), 'cam_end': (40, -44, 26), 'target': (0, 24, 7),
                   'blast_frames': [F_IMPACT, 44, 52, 60], 'lens': 40},
        'main_fire_loc': (2.5, 22, 0.3),
        'main_scorch': (0, 22, 0),
        'main_scorch_r': 4.0,
        'secondaries': [
            ('shelter_w', (-11, 33, 3.0), 44, 1.3, (-13, 30, 0.3), (-13, 30)),
            ('small_dish', (13, 33, 5.0), 52, 1.1, (15, 30, 0.3), (15, 30)),
            ('generator', (16, 26, 2.0), 60, 1.3, (18, 23, 0.3), (18, 23)),
        ],
        'collapse': collapse,
        'trees_inner': [(-30, 10), (30, 12), (-28, 44), (30, 46)],
    }


# ---------------------------------------------------------------------------
# COMMAND — bunker with berm, antenna masts, sandbags, command vehicle
# ---------------------------------------------------------------------------

def build_command(mats):
    L.set_seed(105)
    L.add_ground(mats['mud'])
    L.add_box('pad', (0, 26, 0.05), (46, 32, 0.1), mats['concrete'])
    L.add_box('bunker', (0, 28, 2.0), (16, 10, 4.0), mats['concrete'], bevel=0.12)
    for sy in (-1, 1):
        L.add_box(f'berm_{sy}', (0, 28 + sy * 6.2, 1.1), (18, 3.2, 2.2), mats['mud'], rot=(sy * 0.55, 0, 0))
    for sx in (-1, 1):
        L.add_box(f'berm_x_{sx}', (sx * 9.2, 28, 1.1), (3.2, 11, 2.2), mats['mud'], rot=(0, -sx * 0.55, 0))
    L.add_box('bunker_entrance', (0, 22.9, 1.3), (3.0, 0.3, 2.6), mats['dark'])
    L.add_box('entrance_frame_t', (0, 22.8, 2.8), (3.6, 0.4, 0.4), mats['concrete'])
    for sx in (-1, 1):
        L.add_box(f'entrance_frame_{sx}', (sx * 1.7, 22.8, 1.4), (0.4, 0.4, 2.8), mats['concrete'])
    L.add_box('bunker_slit', (0, 22.95, 3.3), (6.0, 0.15, 0.35), mats['dark'])
    masts = []
    for i, (x, y) in enumerate(((-6, 34), (6, 34))):
        parts = [L.add_cyl(f'mast_{i}', (0, 0, 7), 0.13, 14, mats['steel'], vertices=8)]
        for h in (4, 8, 12):
            parts.append(L.add_box(f'mast_bar_{i}_{h}', (0, 0, h), (2.2, 0.08, 0.08), mats['steel']))
        parts.append(L.add_cyl(f'mast_dish_{i}', (0, 0, 13.5), 0.2, 0.4, mats['steel'], rot=(math.radians(-50), 0, 0), r2=1.1, vertices=14))
        m = L.join_and_place(parts, f'mast_asm_{i}', Vector((x, y, 0)))  # origin masti jalamil
        key_rot(m, 1, (0, 0, 0))
        masts.append(m)
    sandbag_wall('bags_c', (-8, 18), (8, 18), mats, rows=3)
    parts = [L.add_box('cmd_truck_chassis', (0, 0, 0.8), (2.4, 6.8, 0.6), mats['dark'])]
    parts.append(L.add_box('cmd_truck_box', (0, -0.8, 2.0), (2.4, 4.6, 2.2), mats['olive'], bevel=0.08))
    parts.append(L.add_box('cmd_truck_cab', (0, 2.6, 1.7), (2.2, 1.8, 1.6), mats['olive'], bevel=0.1))
    parts.append(L.add_cyl('cmd_dish', (0, -0.8, 3.6), 0.2, 0.4, mats['steel'], rot=(math.radians(-45), 0, 0), r2=1.0, vertices=14))
    for wy in (-2.3, 2.5):
        for sx in (-1.2, 1.2):
            parts.append(L.add_cyl(f'cmd_wheel_{wy}_{sx}', (sx, wy, 0.55), 0.55, 0.4, mats['dark'], rot=(0, math.pi / 2, 0), vertices=12))
    L.join_and_place(parts, 'cmd_truck', Vector((15, 19, 0)), -0.7)

    def collapse():
        for f, rx, ry in ((43, 0.0, 0.0), (55, 0.5, 0.2), (FRAMES, 1.25, 0.45)):
            key_rot(masts[0], f, (rx, ry, 0))
        for f, rx, ry in ((61, 0.0, 0.0), (FRAMES, -0.9, -0.5)):
            key_rot(masts[1], f, (rx, ry, 0))

    return {
        'impact': (0, 24, 4.6),
        'rocket_start': (86, -66, 80),
        'camera': {'cam_start': (52, -58, 33), 'cam_end': (40, -44, 25), 'target': (0, 26, 4),
                   'blast_frames': [F_IMPACT, 43, 53, 61], 'lens': 40},
        'main_fire_loc': (2.5, 20, 0.3),
        'main_scorch': (0, 20, 0),
        'main_scorch_r': 4.0,
        'secondaries': [
            ('mast_w', (-6, 34, 10), 43, 1.2, (-8, 31, 0.3), (-8, 31)),
            ('cmd_vehicle', (15, 19, 2.2), 53, 1.4, (17, 16, 0.3), (17, 16)),
            ('mast_e', (6, 34, 10), 61, 1.2, (8, 31, 0.3), (8, 31)),
        ],
        'collapse': collapse,
        'trees_inner': [(-28, 12), (28, 14), (-26, 44), (26, 46)],
    }


# ---------------------------------------------------------------------------
# FOB — tents, hedgehogs, sandbags, vehicle, ammo crates
# ---------------------------------------------------------------------------

def tent(name, loc, rot_z, mats, scale=1.0):
    parts = []
    for sy in (-1, 1):
        parts.append(L.add_box(f'{name}_panel_{sy}', (0, sy * 1.05 * scale, 1.35 * scale), (6.0 * scale, 0.12, 3.1 * scale), mats['canvas'], rot=(sy * 0.95, 0, 0)))
    parts.append(L.add_box(f'{name}_entrance', (-3.0 * scale, 0, 0.9 * scale), (0.1, 1.6 * scale, 1.8 * scale), mats['dark']))
    parts.append(L.add_box(f'{name}_floor', (0, 0, 0.06), (6.0 * scale, 2.6 * scale, 0.12), mats['dark']))
    return L.join_and_place(parts, name, V(loc), rot_z)


def build_fob(mats):
    L.set_seed(106)
    L.add_ground(mats['mud'])
    L.add_box('pad', (0, 22, 0.04), (44, 30, 0.08), mats['mud'])
    tents = []
    for i, (x, y, rz) in enumerate(((-8, 18, 0.15), (2, 17, -0.1), (-6, 27, 0.05), (5, 28, -0.2))):
        t = tent(f'tent_{i}', (x, y, 0), rz, mats)
        key_rot(t, 1, (0, 0, rz))   # frame-1 guards (origin already at tent base)
        L.key_scale(t, 1, (1, 1, 1))
        tents.append((t, rz))
    for i, (x, y) in enumerate(((-16, 12), (14, 13), (0, 33))):
        for j, rot in enumerate(((0.7, 0, 0), (0, 0.7, 0.7), (0, -0.7, 0.7))):
            L.add_cyl(f'hedgehog_{i}_{j}', (x, y, 1.0), 0.13, 3.2, mats['steel'], rot=rot, vertices=8)
    sandbag_wall('bags_fob_w', (-18, 16), (-18, 28), mats)
    sandbag_wall('bags_fob_e', (16, 20), (16, 30), mats)
    truck('fob_truck', (-13, 22, 0), 1.3, mats)
    for i in range(4):
        L.add_box(f'ammo_{i}', (10 + (i % 2) * 1.3, 22 + (i // 2) * 1.3, 0.6), (1.2, 1.2, 1.2), mats['crate'], bevel=0.04)
    for i in range(4):
        L.add_cyl(f'barrel_{i}', (12 + i * 1.1, 26, 0.55), 0.45, 1.1, mats['rust'], vertices=14)
    L.add_cyl('flagpole', (-2, 33, 3), 0.07, 6, mats['steel'], vertices=8)
    L.add_box('flag', (-1.2, 33, 5.4), (1.6, 0.05, 0.9), mats['canvas'])

    def collapse():
        for i, (t, rz) in enumerate(tents):
            f0 = F_IMPACT + 2 + i * 4
            for f, sz, rx in ((f0 - 1, 1.0, 0.0), (f0 + 12, 0.55, 0.12), (FRAMES, 0.3, 0.25)):
                L.key_scale(t, f, (1, 1, sz))
                key_rot(t, f, (rx, 0, rz))

    return {
        'impact': (0, 22, 2.2),
        'rocket_start': (84, -64, 78),
        'camera': {'cam_start': (50, -56, 30), 'cam_end': (38, -42, 23), 'target': (0, 22, 2),
                   'blast_frames': [F_IMPACT, 46, 54, 62], 'lens': 38},
        'main_fire_loc': (2.5, 19, 0.3),
        'main_scorch': (0, 19, 0),
        'main_scorch_r': 3.5,
        'secondaries': [
            ('fob_vehicle', (-13, 22, 2.0), 46, 1.4, (-15, 19, 0.3), (-15, 19)),
            ('ammo', (10.6, 22.6, 1.2), 54, 1.6, (12, 20, 0.3), (12, 20)),
            ('barrels', (13.5, 26, 1.0), 62, 1.2, (15, 24, 0.3), (15, 24)),
        ],
        'collapse': collapse,
        'trees_inner': [(-28, 10), (28, 12), (-24, 40), (26, 42)],
    }


# ---------------------------------------------------------------------------
# CITY — urban blocks, building collapses (OWN city lost to the enemy)
# ---------------------------------------------------------------------------

def city_building(name, loc, w, d, h, mats, rot_z=0.0, lit=0.25):
    """Mid-rise block with facade windows; origin at base center so it can
    collapse (scale z + tilt) around its own footprint."""
    parts = [L.add_box(f'{name}_body', (0, 0, h / 2), (w, d, h), mats['concrete'], bevel=0.06)]
    cols = max(2, int(w / 2.2))
    floors = max(2, int(h / 2.8))
    for fl in range(floors):
        for c in range(cols):
            wx = -w / 2 + 1.1 + c * (w - 2.2) / max(1, cols - 1)
            wz = 1.4 + fl * 2.8
            if wz > h - 1.0:
                continue
            mat = mats['window'] if L.rnd.random() < lit else mats['glass']
            parts.append(L.add_box(f'{name}_w_{fl}_{c}', (wx, -d / 2 - 0.03, wz), (0.8, 0.06, 1.1), mat))
    parts.append(L.add_box(f'{name}_roof', (0, 0, h + 0.15), (w + 0.3, d + 0.3, 0.3), mats['dark']))
    obj = L.join_and_place(parts, name, V(loc), rot_z)
    key_rot(obj, 1, (0, 0, rot_z))
    L.key_scale(obj, 1, (1, 1, 1))
    L.key_loc(obj, 1, V(loc))
    return obj, rot_z


def collapse_building(obj, rz, f0, hard=1.0):
    """Building sinks into its footprint + tilts after f0."""
    for f, sz, rx, ry in ((f0 - 1, 1.0, 0.0, 0.0), (f0 + 10, 1.0 - 0.45 * hard, 0.06 * hard, 0.03 * hard),
                          (f0 + 25, 1.0 - 0.75 * hard, 0.14 * hard, 0.07 * hard), (FRAMES, 1.0 - 0.88 * hard, 0.22 * hard, 0.10 * hard)):
        L.key_scale(obj, f, (1, 1, max(0.08, sz)))
        key_rot(obj, f, (rx, ry, rz))


def build_city(mats):
    L.set_seed(107)
    L.add_ground(mats['asphalt'])
    # tänavad: peatee X-suunas + risttee Y-suunas
    L.add_box('street_main', (0, 0, 0.06), (120, 9, 0.12), mats['asphalt'])
    L.add_box('street_cross', (0, 0, 0.07), (9, 120, 0.12), mats['asphalt'])
    for x in range(-55, 56, 8):
        L.add_box(f'lane_{x}', (x, 0, 0.13), (3.5, 0.3, 0.02), mats['concrete'])
    # kõnniteed
    for sy in (-1, 1):
        L.add_box(f'sidewalk_{sy}', (0, sy * 5.5, 0.10), (120, 2, 0.2), mats['concrete'])
    # hooned neljas kvartalis
    b_tower, rz_tower = city_building('b_tower', (15, 15, 0), 8, 8, 22, mats, 0.05, lit=0.35)
    b_east, rz_east = city_building('b_east', (28, 11, 0), 10, 7, 12, mats, -0.08)
    b_west, rz_west = city_building('b_west', (-15, 17, 0), 9, 8, 16, mats, 0.1, lit=0.3)
    b_low, _ = city_building('b_low', (-28, 13, 0), 12, 7, 8, mats, -0.05)
    b_south, rz_south = city_building('b_south', (-16, -15, 0), 10, 9, 14, mats, 0.06)
    b_se, rz_se = city_building('b_se', (16, -16, 0), 8, 8, 18, mats, -0.1, lit=0.3)
    # tehas + korsten (eraldi objekt, et saaks maha kukutada)
    b_factory, rz_factory = city_building('b_factory', (-30, -17, 0), 14, 10, 7, mats, 0.03, lit=0.15)
    chim_parts = [L.add_cyl('chimney_body', (0, 0, 8), 1.1, 16, mats['rust'], vertices=16)]
    for hz in (4, 9, 14):
        chim_parts.append(L.add_cyl(f'chimney_band_{hz}', (0, 0, hz), 1.25, 0.4, mats['dark'], vertices=16))
    chimney = L.join_and_place(chim_parts, 'chimney', Vector((-36, -22, 0)))
    key_rot(chimney, 1, (0, 0, 0))
    # kirik torniga
    church_parts = [L.add_box('church_body', (0, 0, 4.5), (7, 10, 9), mats['concrete'], bevel=0.06)]
    church_parts.append(L.add_box('church_tower', (0, 3.5, 8), (4, 4, 16), mats['concrete'], bevel=0.06))
    church_parts.append(L.add_cyl('church_spire', (0, 3.5, 18.5), 2.6, 5, mats['dark'], r2=0.05, vertices=4))
    for c in range(3):
        church_parts.append(L.add_box(f'church_win_{c}', (-2 + c * 2, -5.03, 5), (0.8, 0.06, 2.2), mats['glass']))
    L.join_and_place(church_parts, 'church', Vector((30, -15, 0)), 0.12)
    # autod tänavatel
    for i, (x, y, rz) in enumerate(((-20, 2.5, 0.02), (8, -2.5, 3.16), (30, 2.5, 0.0), (-6, 20, 1.6), (12, -25, 1.5), (-35, -2.5, 3.1))):
        L.add_box(f'car_{i}', (x, y, 0.55), (1.8, 4.0, 1.1), mats['dark'] if i % 2 else mats['rust'], bevel=0.15, rot=(0, 0, rz))
    # tänavavalgustid
    for x in range(-48, 49, 12):
        for sy in (-1, 1):
            L.add_cyl(f'lamp_{x}_{sy}', (x, sy * 6.2, 2.5), 0.07, 5, mats['steel'], vertices=8)
            L.add_sphere(f'lamp_head_{x}_{sy}', (x, sy * 6.2, 5.1), 0.18, mats['rlight'])

    def collapse():
        collapse_building(b_tower, rz_tower, 32, hard=1.0)
        collapse_building(b_west, rz_west, 46, hard=0.9)
        collapse_building(b_se, rz_se, 56, hard=0.9)
        collapse_building(b_factory, rz_factory, 66, hard=0.6)
        # korsten kukub ümber jalami
        for f, rx, ry in ((71, 0.0, 0.0), (82, 0.5, 0.25), (FRAMES, 1.35, 0.6)):
            key_rot(chimney, f, (rx, ry, 0))

    return {
        'impact': (15, 15, 20),
        'rocket_start': (85, -60, 75),
        'camera': {'cam_start': (58, -68, 36), 'cam_end': (44, -52, 27), 'target': (2, 8, 8),
                   'blast_frames': [F_IMPACT, 44, 54, 64, 70], 'lens': 38},
        'main_fire_loc': (17, 10, 0.3),
        'main_scorch': (15, 10, 0),
        'main_scorch_r': 4.0,
        'secondaries': [
            ('block_w', (-15, 17, 14), 44, 1.4, (-17, 12, 0.3), (-17, 12)),
            ('block_se', (16, -16, 16), 54, 1.4, (18, -11, 0.3), (18, -11)),
            ('factory', (-30, -17, 6), 64, 1.5, (-27, -12, 0.3), (-27, -12)),
            ('chimney_hit', (-36, -22, 13), 70, 1.0, (-33, -18, 0.3), (-33, -18)),
        ],
        'collapse': collapse,
        'trees_inner': [],
    }


BUILDERS = {
    'bridge': build_bridge,
    'sam': build_sam,
    'depot': build_depot,
    'radar': build_radar,
    'command': build_command,
    'fob': build_fob,
    'city': build_city,
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

if KIND not in BUILDERS:
    raise SystemExit(f'Unknown kind: {KIND}. Expected one of {list(BUILDERS)}')

L.reset_scene()
mats = L.make_materials()
ctx = BUILDERS[KIND](mats)
L.scatter_trees(mats, count=22, seed=L.stable_hash(KIND) % 10000, inner=ctx.get('trees_inner', ()))
L.setup_world_and_lights()
L.setup_camera(**ctx['camera'])

impact = ctx['impact']
L.add_rocket(impact, ctx['rocket_start'], F_IMPACT, mats)

L.fireball('main', impact, F_IMPACT, size=1.5)
L.debris_burst('main', (impact[0], impact[1], impact[2] + 0.5), F_IMPACT, mats, count=30, power=1.3)
L.scorch('scorch_main', ctx['main_scorch'], F_IMPACT, ctx['main_scorch_r'])
L.smoke_column('maincol', impact, F_IMPACT + 1, count=40, scale=1.1)
L.fire_spot('fire_main', ctx['main_fire_loc'], F_IMPACT + 2, scale=1.15)

for name, loc, f0, size, fire_loc, scorch_loc in ctx['secondaries']:
    L.fireball(name, loc, f0, size=size)
    L.debris_burst(name, loc, f0, mats, count=16, power=size)
    L.scorch(f'scorch_{name}', scorch_loc, f0, 2.5 * size)
    L.fire_spot(f'fire_{name}', fire_loc, f0 + 1, scale=size * 0.9)

if 'collapse' in ctx:
    ctx['collapse']()

L.setup_compositor()
L.setup_render_engine()
L.render_mode(MODE, KIND)
print(f'KIND {KIND} MODE {MODE} DONE')
