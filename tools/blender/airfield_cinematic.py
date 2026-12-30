# DroneWars — airfield destruction cinematic (Blender 4.5 LTS, headless) — v3
# Owner-approved direction A: pre-rendered video cinematics.
# Reference: overcast military airfield, wet ground with puddles, bare trees,
# curved-roof hangar, control tower, parked cargo planes. 5s destruction.
#
# Usage:
#   blender -b --python tools/blender/airfield_cinematic.py -- still      # võtmekaadrid PNG
#   blender -b --python tools/blender/airfield_cinematic.py -- preview    # madal-res video
#   blender -b --python tools/blender/airfield_cinematic.py -- final      # 1080p MP4 -> public/cinematics/
#
# v3 parandused (v2 visuaalse kontrolli põhjal):
#  - hangari katuse rotatsiooni võtmed algavad frame 1 pealt (v2-s kirjut
#    constant-extrapolation algse pi/2 pöörde üle -> katus seisis püsti);
#  - lennukid: pärast join'i seatakse päritolu maailma origo (v2-s nihkus
#    kogu mudel 2.6 ühikut maa sisse -> "lamedad ristid"); nina/saba koonused
#    õigetpidi; reaktiivmootorid propellerite asemel; tiiva nooljasus;
#  - tuli: oranž emissioon mõistliku tugevusega (AgX ei pese valgeks);
#    leegid turbulentsete keradena, mitte valged koonused;
#  - suits: tumedam, tihedam, rohkem väiksemaid overlappuvaid puhve,
#    tuulesuund +X; põhplahvatuse oma suitsusammas;
#  - puddle'd: neutraalne peegel (metallic 1.0, hele hall) -> peegeldab
#    ülecast taevast nagu referentsil, mitte sinine värv;
#  - maapind 20000 ühikut + maailma volume-haze (horisondi serv kaob);
#  - materjalid tumedamad/märjad (concrete, tower, hangar), wet sheen;
#  - lööklaine ring = tolm (ilma emissioonita), mitte valge rõngas.

import bpy
import bmesh
import math
import random
import sys
import os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MODE = argv[0] if argv else 'still'

FPS = 24
DURATION = 5.0
FRAMES = int(FPS * DURATION)  # 120

PREVIEW_DIR = 'C:/DroneWars-dev/.test-output/cinematic'
FINAL_OUT = 'C:/DroneWars-dev/public/cinematics/airfield-destroyed.mp4'
os.makedirs(PREVIEW_DIR, exist_ok=True)
os.makedirs(os.path.dirname(FINAL_OUT), exist_ok=True)

rnd = random.Random(20260430)


def stable_hash(s):
    return sum(ord(c) * (i + 1) for i, c in enumerate(s))

# ---------------------------------------------------------------------------
# Reset
# ---------------------------------------------------------------------------
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for block in (bpy.data.meshes, bpy.data.materials, bpy.data.curves, bpy.data.lights, bpy.data.cameras, bpy.data.textures):
    for item in list(block):
        if item.users == 0:
            block.remove(item)

scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start = 1
scene.frame_end = FRAMES

# ---------------------------------------------------------------------------
# Materjalid
# ---------------------------------------------------------------------------

def principled(name, color, rough=0.8, metal=0.0, emission=None, estr=0.0, alpha=1.0, blended=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
        bsdf.inputs['Emission Strength'].default_value = estr
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED' if blended else 'DITHERED'
    return m


def add_noise_bump(mat, scale=8.0, strength=0.25, detail=4.0):
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Detail'].default_value = detail
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    nt.links.new(tex.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])


def add_color_variation(mat, c1, c2, scale=5.0):
    """Müra → ColorRamp → Base Color: laiguline kulunud pind."""
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Detail'].default_value = 5.0
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (*c1, 1.0)
    ramp.color_ramp.elements[1].position = 0.65
    ramp.color_ramp.elements[1].color = (*c2, 1.0)
    nt.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])


def add_wave_bump(mat, scale=20.0, strength=0.35, direction='X'):
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexWave')
    tex.wave_type = 'BANDS'
    tex.bands_direction = direction
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Distortion'].default_value = 1.5
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    nt.links.new(tex.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])


def fire_material(name, estr=8.0):
    """Proceduralne animeeritud leek: 4D müra (W keyframe'itud üle klipi) →
    ColorRamp → emissiooni värv + müra-põhine alpha (pehmed, "keevad" servad).
    'fade' Value sõlm lubab key_alpha'l alpha't ajas juhtida."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.surface_render_method = 'BLENDED'
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.0, 0.0, 0.0, 1.0)
    bsdf.inputs['Roughness'].default_value = 1.0
    tex = nt.nodes.new('ShaderNodeTexNoise')
    tex.noise_dimensions = '4D'
    tex.inputs['Scale'].default_value = 4.0
    tex.inputs['Detail'].default_value = 6.0
    tex.inputs['Roughness'].default_value = 0.6
    tex.inputs['W'].default_value = 0.0
    tex.inputs['W'].keyframe_insert('default_value', frame=1)
    tex.inputs['W'].default_value = 3.0
    tex.inputs['W'].keyframe_insert('default_value', frame=FRAMES)
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    cr = ramp.color_ramp
    cr.elements[0].position = 0.30
    cr.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    cr.elements[1].position = 0.78
    cr.elements[1].color = (1.0, 0.85, 0.4, 1.0)
    e = cr.elements.new(0.45); e.color = (0.7, 0.06, 0.01, 1.0)
    e = cr.elements.new(0.62); e.color = (1.0, 0.32, 0.03, 1.0)
    nt.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = estr
    aramp = nt.nodes.new('ShaderNodeValToRGB')
    acr = aramp.color_ramp
    acr.elements[0].position = 0.32
    acr.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    acr.elements[1].position = 0.58
    acr.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(tex.outputs['Fac'], aramp.inputs['Fac'])
    fade = nt.nodes.new('ShaderNodeValue'); fade.name = 'fade'
    fade.outputs[0].default_value = 1.0
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
    nt.links.new(aramp.outputs['Color'], mul.inputs[0])
    nt.links.new(fade.outputs[0], mul.inputs[1])
    nt.links.new(mul.outputs[0], bsdf.inputs['Alpha'])
    return m


MAT_MUD = principled('mud', (0.05, 0.045, 0.038), rough=0.82)
add_color_variation(MAT_MUD, (0.032, 0.029, 0.025), (0.085, 0.075, 0.06), scale=2.5)
add_noise_bump(MAT_MUD, scale=3.0, strength=0.55, detail=6.0)
MAT_ASPHALT = principled('asphalt', (0.028, 0.028, 0.031), rough=0.42)
add_color_variation(MAT_ASPHALT, (0.022, 0.022, 0.025), (0.042, 0.042, 0.046), scale=8.0)
add_noise_bump(MAT_ASPHALT, scale=40.0, strength=0.15)
MAT_CONCRETE = principled('concrete', (0.10, 0.10, 0.096), rough=0.5)
add_color_variation(MAT_CONCRETE, (0.075, 0.075, 0.072), (0.13, 0.13, 0.125), scale=6.0)
add_noise_bump(MAT_CONCRETE, scale=12.0, strength=0.2)
MAT_HANGAR = principled('hangar_metal', (0.11, 0.13, 0.11), rough=0.42, metal=0.55)
add_color_variation(MAT_HANGAR, (0.085, 0.10, 0.085), (0.15, 0.17, 0.14), scale=4.0)
add_wave_bump(MAT_HANGAR, scale=28.0, strength=0.45, direction='Z')
MAT_TOWER = principled('tower_concrete', (0.16, 0.16, 0.155), rough=0.75)
add_color_variation(MAT_TOWER, (0.12, 0.12, 0.115), (0.20, 0.20, 0.19), scale=5.0)
add_noise_bump(MAT_TOWER, scale=10.0, strength=0.15)
MAT_WINDOW = principled('window', (0.05, 0.06, 0.07), rough=0.2, emission=(1.0, 0.82, 0.55), estr=1.5)
MAT_GLASS = principled('glass', (0.03, 0.04, 0.05), rough=0.12, metal=0.6)
MAT_PLANE = principled('plane_body', (0.19, 0.21, 0.19), rough=0.45, metal=0.45)
add_color_variation(MAT_PLANE, (0.15, 0.17, 0.15), (0.24, 0.26, 0.23), scale=6.0)
add_noise_bump(MAT_PLANE, scale=25.0, strength=0.08)
MAT_PLANE_DARK = principled('plane_dark', (0.06, 0.07, 0.06), rough=0.55, metal=0.3)
MAT_TANK = principled('tank_metal', (0.18, 0.20, 0.14), rough=0.4, metal=0.65)
add_color_variation(MAT_TANK, (0.14, 0.16, 0.11), (0.23, 0.25, 0.18), scale=5.0)
add_noise_bump(MAT_TANK, scale=15.0, strength=0.1)
MAT_BARK = principled('bark', (0.04, 0.034, 0.028), rough=1.0)
MAT_CONIFER = principled('conifer', (0.022, 0.045, 0.025), rough=0.95)
# neutraalne peegel: peegeldab helehalli ülecast taevast nagu referentsi loigud
MAT_PUDDLE = principled('puddle', (0.62, 0.62, 0.63), rough=0.07, metal=1.0)
MAT_FENCE = principled('fence', (0.10, 0.10, 0.095), rough=0.7, metal=0.5)
MAT_DEBRIS = principled('debris', (0.07, 0.065, 0.06), rough=0.9)
MAT_ROCKET = principled('rocket', (0.9, 0.85, 0.7), rough=0.4, emission=(1.0, 0.85, 0.55), estr=14.0)
MAT_FLAME = principled('flame', (1.0, 0.35, 0.06), rough=0.5, emission=(1.0, 0.30, 0.05), estr=6.0, alpha=0.9, blended=True)
MAT_FLAME_CORE = principled('flame_core', (1.0, 0.6, 0.2), rough=0.5, emission=(1.0, 0.5, 0.15), estr=9.0, alpha=0.95, blended=True)
MAT_RLIGHT = principled('runway_light', (0.9, 0.8, 0.5), rough=0.4, emission=(1.0, 0.85, 0.5), estr=4.0)
MAT_BEACON = principled('beacon', (0.8, 0.1, 0.1), rough=0.4, emission=(1.0, 0.05, 0.05), estr=12.0)

_smoke_counter = [0]
def smoke_mat():
    """Suitsumaterjal pehmete servadega: Layer Weight (Facing) serva fade +
    animeeritud 4D müra (wispy struktuur) + 'fade' Value key_alpha jaoks.
    Tulemus: suitsupuhvid ei näe enam välja nagu kõvad mullid."""
    _smoke_counter[0] += 1
    m = bpy.data.materials.new(f'smoke_{_smoke_counter[0]}')
    m.use_nodes = True
    m.surface_render_method = 'BLENDED'
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.09, 0.09, 0.10, 1.0)
    bsdf.inputs['Roughness'].default_value = 1.0
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.35
    framp = nt.nodes.new('ShaderNodeValToRGB')
    fcr = framp.color_ramp
    fcr.elements[0].position = 0.25
    fcr.elements[0].color = (1.0, 1.0, 1.0, 1.0)
    fcr.elements[1].position = 0.85
    fcr.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(lw.outputs['Facing'], framp.inputs['Fac'])
    tex = nt.nodes.new('ShaderNodeTexNoise')
    tex.noise_dimensions = '4D'
    tex.inputs['Scale'].default_value = 3.5
    tex.inputs['Detail'].default_value = 5.0
    tex.inputs['W'].default_value = 0.0
    tex.inputs['W'].keyframe_insert('default_value', frame=1)
    tex.inputs['W'].default_value = 2.0
    tex.inputs['W'].keyframe_insert('default_value', frame=FRAMES)
    nramp = nt.nodes.new('ShaderNodeValToRGB')
    ncr = nramp.color_ramp
    ncr.elements[0].position = 0.30
    ncr.elements[0].color = (0.35, 0.35, 0.35, 1.0)
    ncr.elements[1].position = 0.70
    ncr.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(tex.outputs['Fac'], nramp.inputs['Fac'])
    mul1 = nt.nodes.new('ShaderNodeMath'); mul1.operation = 'MULTIPLY'
    nt.links.new(framp.outputs['Color'], mul1.inputs[0])
    nt.links.new(nramp.outputs['Color'], mul1.inputs[1])
    fade = nt.nodes.new('ShaderNodeValue'); fade.name = 'fade'
    fade.outputs[0].default_value = 1.0
    mul2 = nt.nodes.new('ShaderNodeMath'); mul2.operation = 'MULTIPLY'
    nt.links.new(mul1.outputs[0], mul2.inputs[0])
    nt.links.new(fade.outputs[0], mul2.inputs[1])
    nt.links.new(mul2.outputs[0], bsdf.inputs['Alpha'])
    return m

# ---------------------------------------------------------------------------
# Geomeetria abifunktsioonid
# ---------------------------------------------------------------------------

def add_box(name, loc, size, mat, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        mod = o.modifiers.new('bev', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
    o.data.materials.append(mat)
    return o


def add_cyl(name, loc, radius, depth, mat, rot=(0, 0, 0), vertices=24, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(mat)
    return o


def add_sphere(name, loc, radius, mat, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=radius, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    o.data.materials.append(mat)
    return o


def key_loc(obj, frame, loc):
    obj.location = loc
    obj.keyframe_insert(data_path='location', frame=frame)


def key_scale(obj, frame, s):
    obj.scale = (s, s, s) if isinstance(s, (int, float)) else s
    obj.keyframe_insert(data_path='scale', frame=frame)


def key_alpha(mat, frame, a):
    nt = mat.node_tree
    fade = nt.nodes.get('fade')
    if fade is not None:
        # materjalil on 'fade' Value sõlm (müra-põhine alpha) — keyframe'i seda
        fade.outputs[0].default_value = a
        fade.outputs[0].keyframe_insert('default_value', frame=frame)
    else:
        bsdf = nt.nodes.get('Principled BSDF')
        bsdf.inputs['Alpha'].default_value = a
        bsdf.inputs['Alpha'].keyframe_insert('default_value', frame=frame)


def key_emission(mat, frame, strength):
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Emission Strength'].default_value = strength
    bsdf.inputs['Emission Strength'].keyframe_insert('default_value', frame=frame)


def key_light_energy(light_obj, frame, energy):
    light_obj.data.energy = energy
    light_obj.data.keyframe_insert(data_path='energy', frame=frame)


def set_linear(obj):
    if obj.animation_data and obj.animation_data.action:
        for fc in obj.animation_data.action.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'

# ---------------------------------------------------------------------------
# MAAPIND + puddles
# ---------------------------------------------------------------------------
bpy.ops.mesh.primitive_plane_add(size=20000, location=(0, 0, 0))
ground = bpy.context.object
ground.name = 'ground'
ground.data.materials.append(MAT_MUD)
tex = bpy.data.textures.new('ground_noise', type='CLOUDS')
tex.noise_scale = 14.0
disp = ground.modifiers.new('disp', 'DISPLACE')
disp.texture = tex
disp.texture_coords = 'GLOBAL'
disp.strength = 0.9
disp.mid_level = 0.55

for i in range(16):
    x = rnd.uniform(-75, 75)
    y = rnd.uniform(-50, 65)
    if abs(y) < 8 and abs(x) < 68:
        continue
    r = rnd.uniform(1.8, 5.5)
    p = add_cyl(f'puddle_{i}', (x, y, 0.03), r, 0.02, MAT_PUDDLE, vertices=20)
    p.scale = (1.0, rnd.uniform(0.5, 0.9), 1.0)

# ---------------------------------------------------------------------------
# Lennurada, ruleerimistee, apron
# ---------------------------------------------------------------------------
add_box('runway', (0, 0, 0.06), (130, 12, 0.12), MAT_ASPHALT)
for x in range(-60, 61, 8):
    add_box(f'dash_{x}', (x, 0, 0.13), (3.5, 0.35, 0.02), MAT_CONCRETE)
for x in range(-62, 63, 6):
    for y in (-6.4, 6.4):
        add_sphere(f'rlight_{x}_{y}', (x, y, 0.15), 0.07, MAT_RLIGHT)
add_box('taxiway', (0, 14, 0.05), (5, 18, 0.1), MAT_ASPHALT)
add_box('apron', (0, 30, 0.05), (56, 26, 0.1), MAT_CONCRETE)

# raja detailid: läve märgistus, rehvijäljed, ruleerimistee kollane keskjoon
for end_x in (-61, 61):
    for i in range(6):
        add_box(f'thr_{end_x}_{i}', (end_x, -4.5 + i * 1.8, 0.13), (3.0, 0.9, 0.02), MAT_CONCRETE)
MAT_TIRE = principled('tire', (0.015, 0.015, 0.016), rough=0.9)
for i in range(10):
    add_box(f'tire_{i}', (rnd.uniform(-55, 55), rnd.uniform(-1.5, 1.5), 0.127),
            (rnd.uniform(6, 14), 0.28, 0.012), MAT_TIRE)
MAT_YELLOW = principled('taxi_yellow', (0.55, 0.42, 0.05), rough=0.7)
add_box('taxi_line', (0, 14, 0.11), (0.25, 17, 0.02), MAT_YELLOW)
# õlilaigud apronil lennukite all
MAT_OIL = principled('oil', (0.012, 0.011, 0.010), rough=0.25)
for i, (x, y, r) in enumerate([(-18, 24, 1.6), (12, 18, 1.3), (-8, 30, 1.1), (16, 34, 0.9)]):
    o = add_cyl(f'oil_{i}', (x, y, 0.115), r, 0.01, MAT_OIL, vertices=18)
    o.scale = (1.0, rnd.uniform(0.6, 0.9), 1.0)

# ---------------------------------------------------------------------------
# Hangaar — kaarega katus
# ---------------------------------------------------------------------------
HANGAR = Vector((30, 34, 0))
add_box('hangar_base', HANGAR + Vector((0, 0, 4)), (26, 16, 8), MAT_HANGAR, bevel=0.15)
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=8.4, depth=26, location=HANGAR + Vector((0, 0, 8)), rotation=(0, math.pi / 2, 0))
roof = bpy.context.object
roof.name = 'hangar_roof'
# lokaalsed teljed pärast Ry(90°): local X -> world -Z (kaare kõrgus), local Z -> world X (pikkus)
roof.scale = (0.52, 1.0, 1.0)  # lamenda kaare kõrgust, mitte pikkust
roof.data.materials.append(MAT_HANGAR)
# NB! Võti kogu rotatsioon ja asukoht juba frame 1 peal. Ilma selleta kirjutab
# hilisemate rotation_euler võtmete constant-extrapolation algse pi/2 pöörde üle
# ja katus jääb kõikides kaadrites püsti seisma.
roof.rotation_euler = (0, math.pi / 2, 0)
roof.keyframe_insert(data_path='rotation_euler', frame=1)
roof.keyframe_insert(data_path='location', frame=1)
add_box('hangar_door', HANGAR + Vector((-13.05, 0, 3.2)), (0.2, 10, 6.4), MAT_PLANE_DARK)
add_box('hangar_doorframe_t', HANGAR + Vector((-13.05, 0, 6.6)), (0.3, 10.6, 0.4), MAT_PLANE_DARK)
for sy in (-1, 1):
    add_box(f'hangar_doorframe_s{sy}', HANGAR + Vector((-13.05, sy * 5.2, 3.2)), (0.3, 0.4, 6.8), MAT_PLANE_DARK)
for i in range(9):
    x = HANGAR.x - 12 + i * 3
    add_box(f'hangar_rib_{i}', (x, HANGAR.y - 8.05, 4), (0.12, 0.1, 8), MAT_PLANE_DARK)

# ---------------------------------------------------------------------------
# Juhtimistorn
# ---------------------------------------------------------------------------
TOWER = Vector((-34, 40, 0))
add_box('tower_shaft', TOWER + Vector((0, 0, 8)), (4, 4, 16), MAT_TOWER, bevel=0.1)
add_box('tower_cabin', TOWER + Vector((0, 0, 17.2)), (6.5, 6.5, 2.6), MAT_TOWER, bevel=0.1)
add_box('tower_windows', TOWER + Vector((0, 0, 17.4)), (6.7, 6.7, 1.0), MAT_WINDOW)
add_box('tower_roof', TOWER + Vector((0, 0, 18.7)), (7.2, 7.2, 0.3), MAT_PLANE_DARK)
add_cyl('tower_antenna', TOWER + Vector((0, 0, 20.2)), 0.08, 3.0, MAT_FENCE)
add_box('tower_radar', TOWER + Vector((0, 0, 21.4)), (2.6, 0.15, 0.3), MAT_FENCE)
add_sphere('tower_beacon', TOWER + Vector((2.6, 2.6, 19.0)), 0.16, MAT_BEACON)
# kabiini katuse piire + taldrikantenn
for i in range(8):
    ang = i * math.tau / 8
    add_box(f'tower_rail_post_{i}', TOWER + Vector((math.cos(ang) * 3.4, math.sin(ang) * 3.4, 19.3)), (0.08, 0.08, 0.9), MAT_FENCE)
bpy.ops.mesh.primitive_torus_add(major_radius=3.4, minor_radius=0.05, location=TOWER + Vector((0, 0, 19.75)))
bpy.context.object.name = 'tower_rail_ring'
bpy.context.object.data.materials.append(MAT_FENCE)
add_cyl('tower_dish', TOWER + Vector((0, -3.4, 18.0)), 0.9, 0.25, MAT_FENCE, rot=(math.radians(60), 0, 0), r2=0.15, vertices=16)

# ---------------------------------------------------------------------------
# Administratiivhooned
# ---------------------------------------------------------------------------

def admin_building(name, loc, size, floors):
    add_box(name, loc + Vector((0, 0, size[2] / 2)), size, MAT_TOWER, bevel=0.08)
    # parapet, katuse konditsioneer, sissepääs varikatusega
    add_box(f'{name}_parapet', loc + Vector((0, 0, size[2] + 0.15)), (size[0] + 0.3, size[1] + 0.3, 0.3), MAT_TOWER)
    add_box(f'{name}_ac', loc + Vector((size[0] * 0.25, 0, size[2] + 0.55)), (1.6, 1.2, 0.8), MAT_FENCE)
    add_box(f'{name}_door', loc + Vector((0, -size[1] / 2 - 0.04, 1.1)), (1.4, 0.08, 2.2), MAT_PLANE_DARK)
    add_box(f'{name}_canopy', loc + Vector((0, -size[1] / 2 - 0.5, 2.5)), (2.2, 1.0, 0.12), MAT_PLANE_DARK)
    cols = max(2, int(size[0] / 3))
    for fl in range(floors):
        z = 1.6 + fl * 2.6
        for c in range(cols):
            x = loc.x - size[0] / 2 + 1.5 + c * (size[0] - 3) / max(1, cols - 1)
            add_box(f'{name}_win_{fl}_{c}', (x, loc.y - size[1] / 2 - 0.03, loc.z + z), (0.9, 0.06, 1.0), MAT_WINDOW)

admin_building('admin1', Vector((-12, 52, 0)), (16, 8, 7), 2)
admin_building('admin2', Vector((8, 54, 0)), (12, 7, 5.5), 2)

# ---------------------------------------------------------------------------
# Kütusemahutid
# ---------------------------------------------------------------------------
TANKS = [Vector((-14, 24, 0)), Vector((-7, 28, 0))]
for i, t in enumerate(TANKS):
    add_cyl(f'tank_{i}', t + Vector((0, 0, 2.2)), 2.6, 4.4, MAT_TANK, vertices=32)
    add_sphere(f'tank_dome_{i}', t + Vector((0, 0, 4.4)), 2.6, MAT_TANK, scale=(1, 1, 0.45))
    add_cyl(f'tank_pipe_{i}', t + Vector((2.2, 0, 0.5)), 0.12, 3.5, MAT_FENCE, rot=(0, math.pi / 2, 0))
    # redel mahuti küljel
    for r in range(6):
        add_box(f'tank_ladder_{i}_{r}', (t.x - 2.75, t.y, 0.6 + r * 0.7), (0.5, 0.08, 0.06), MAT_FENCE)
    for sx in (-2.95, -2.55):
        add_box(f'tank_ladder_rail_{i}_{sx}', (t.x + sx, t.y, 2.2), (0.06, 0.08, 4.4), MAT_FENCE)
# mahutite vaheline toru + betoonist kaitsevall (bund) ümber mahutite
add_cyl('tank_link', (-10.5, 26, 1.2), 0.15, 7.0, MAT_FENCE, rot=(0, math.pi / 2, 0))
add_box('bund_back', (-10.5, 31.5, 0.5), (16.5, 0.5, 1.0), MAT_CONCRETE)
add_box('bund_front', (-10.5, 20.5, 0.5), (16.5, 0.5, 1.0), MAT_CONCRETE)
add_box('bund_left', (-18.75, 26, 0.5), (0.5, 11.5, 1.0), MAT_CONCRETE)
add_box('bund_right', (-2.25, 26, 0.5), (0.5, 11.5, 1.0), MAT_CONCRETE)

# ---------------------------------------------------------------------------
# Transpordilennukid — ehitatakse LOKAALSES ruumis ümber origo, siis paigutatakse
# ---------------------------------------------------------------------------

def cargo_plane(name, loc, rot_z, scale=1.0):
    parts = []
    def P(v):
        return Vector(v) * scale
    # kere: toru mööda X-telge, kõht ~1.3 ühiku maapinnast
    parts.append(add_cyl(f'{name}_fus', P((0, 0, 2.6)), 1.3, 16, MAT_PLANE, rot=(0, math.pi / 2, 0), vertices=20))
    # nina: koonus, lai ots kere pool (-X), tipp +X (Ry(+90): local +Z -> world +X)
    parts.append(add_cyl(f'{name}_nose', P((9.2, 0, 2.6)), 1.3, 2.4, MAT_PLANE, rot=(0, math.pi / 2, 0), r2=0.3, vertices=20))
    # saba: koonus, lai ots kere pool (+X), tipp -X (Ry(-90): local +Z -> world -X)
    parts.append(add_cyl(f'{name}_tail', P((-9.2, 0, 2.9)), 1.25, 2.4, MAT_PLANE, rot=(0, -math.pi / 2, 0), r2=0.25, vertices=20))
    # tiib: üks kast läbi kere, nooljasus ümber Z (tipud tahapoole -X)
    wing = add_box(f'{name}_wing', P((0.3, 0, 3.4)), (2.8, 22, 0.3), MAT_PLANE, bevel=0.08)
    wing.rotation_euler = (0, 0, 0.26)
    parts.append(wing)
    # 4 reaktiivmootorit tiiva all (ilma propelleriteta)
    for wy in (-7.0, -3.6, 3.6, 7.0):
        parts.append(add_cyl(f'{name}_eng_{wy}', P((1.0, wy, 2.2)), 0.5, 2.8, MAT_PLANE_DARK, rot=(0, math.pi / 2, 0), vertices=16))
        parts.append(add_cyl(f'{name}_intake_{wy}', P((2.45, wy, 2.2)), 0.42, 0.15, MAT_FENCE, rot=(0, math.pi / 2, 0), vertices=16))
    # verticale stabilisaator, tahapoole kaldu (Ry negatiivne: tipp -X suunas)
    fin = add_box(f'{name}_fin', P((-7.4, 0, 5.4)), (1.8, 0.22, 3.4), MAT_PLANE, bevel=0.06)
    fin.rotation_euler = (0, -0.38, 0)
    parts.append(fin)
    parts.append(add_box(f'{name}_stab', P((-8.6, 0, 3.3)), (1.3, 8.5, 0.2), MAT_PLANE))
    # telik: nina + 2 põhitelge
    for gx, gy in ((6.2, 0), (-1.2, -2.2), (-1.2, 2.2)):
        parts.append(add_cyl(f'{name}_strut_{gx}_{gy}', P((gx, gy, 1.0)), 0.12, 1.6, MAT_FENCE, vertices=8))
        parts.append(add_cyl(f'{name}_wheel_{gx}_{gy}', P((gx, gy, 0.42)), 0.42, 0.26, MAT_PLANE_DARK, rot=(math.pi / 2, 0, 0), vertices=14))
    parts.append(add_box(f'{name}_cockpit', P((7.0, 0, 3.4)), (1.5, 1.7, 0.55), MAT_GLASS))
    # akende rida ja livery triip kere külgedel
    for wx in range(-5, 6):
        for sy in (-1, 1):
            parts.append(add_box(f'{name}_win_{wx}_{sy}', P((wx * 1.1, sy * 1.28, 3.0)), (0.5, 0.06, 0.35), MAT_GLASS))
    parts.append(add_box(f'{name}_stripe', P((0, 0, 2.0)), (14, 2.64, 0.18), MAT_PLANE_DARK))
    # skaleeri osad ümber nende endi päritolu
    for p in parts:
        p.scale = (scale, scale, scale)
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    plane = bpy.context.object
    plane.name = name
    # rakenda rotatsioon+skaleering mesh'i; asukoht jääb objekti transformiks
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    # NB! sea päritolu maailma origo — muidu nihkub kogu mudel join'i aktiivse
    # objekti (kere) asukoha võrra (v2 viga: lennuk vajus 2.6 ühikut maa sisse)
    scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    # nüüd paiguta ja pööra ümber maapinna punkti kere all
    plane.location = loc
    plane.rotation_euler = (0, 0, rot_z)
    return plane

PLANE1 = Vector((-20, 26, 0))
PLANE2 = Vector((10, 20, 0))
cargo_plane('cargo1', PLANE1, rot_z=0.35, scale=1.0)
cargo_plane('cargo2', PLANE2, rot_z=-0.5, scale=0.85)

# ---------------------------------------------------------------------------
# Puud
# ---------------------------------------------------------------------------

def bare_tree(name, loc, height, seed):
    r = random.Random(seed)
    bm = bmesh.new()

    def segment(p1, p2, r1, r2):
        vec = p2 - p1
        length = vec.length
        if length < 0.05:
            return
        ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=r1, radius2=r2, depth=length)
        quat = vec.to_track_quat('Z', 'Y')
        mat = quat.to_matrix().to_4x4()
        mat.translation = (p1 + p2) / 2
        bmesh.ops.transform(bm, matrix=mat, verts=ret['verts'])

    def branch(start, direction, length, radius, depth):
        end = start + direction * length
        segment(start, end, radius, radius * 0.62)
        if depth <= 0:
            return
        n = 2 if depth == 1 else r.choice((2, 3, 3))
        for i in range(n):
            ang = r.uniform(0.30, 0.80)
            yaw = r.uniform(0, math.tau)
            side = Vector((math.cos(yaw), math.sin(yaw), 0))
            nd = (direction * math.cos(ang) + side * math.sin(ang)).normalized()
            nd.z = max(0.12, nd.z)
            branch(end, nd.normalized(), length * r.uniform(0.55, 0.72), radius * 0.6, depth - 1)

    trunk_top = Vector((loc[0], loc[1], height * 0.40))
    segment(Vector((loc[0], loc[1], 0)), trunk_top, height * 0.038, height * 0.024)
    for i in range(3):
        yaw = r.uniform(0, math.tau)
        d = Vector((math.cos(yaw) * 0.5, math.sin(yaw) * 0.5, 1.0)).normalized()
        branch(trunk_top, d, height * 0.32, height * 0.019, 4)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(MAT_BARK)
    return obj


def conifer(name, loc, height):
    add_cyl(f'{name}_trunk', (loc[0], loc[1], height * 0.15), height * 0.03, height * 0.3, MAT_BARK, vertices=8)
    for i, (z, r) in enumerate(((0.35, 0.30), (0.55, 0.24), (0.75, 0.17), (0.92, 0.09))):
        add_cyl(f'{name}_c{i}', (loc[0], loc[1], height * z), height * r, height * 0.30, MAT_CONIFER, r2=0.02, vertices=12)

tree_id = 0
for i in range(40):
    side = rnd.random()
    if side < 0.40:
        x, y = rnd.uniform(-95, 95), rnd.uniform(-60, -18)
    elif side < 0.70:
        x, y = rnd.uniform(-100, -55), rnd.uniform(-20, 75)
    else:
        x, y = rnd.uniform(55, 100), rnd.uniform(-20, 75)
    if rnd.random() < 0.75:
        bare_tree(f'tree_{tree_id}', (x, y), rnd.uniform(7, 14), seed=1000 + tree_id)
    else:
        conifer(f'conifer_{tree_id}', (x, y), rnd.uniform(6, 12))
    tree_id += 1
for i, (x, y) in enumerate([(-48, -12), (-42, 14), (48, -14), (52, 10), (-58, 30), (60, 40), (-30, -20), (36, -22)]):
    bare_tree(f'tree_in_{i}', (x, y), rnd.uniform(6, 11), seed=2000 + i)

# ---------------------------------------------------------------------------
# Piirdeaed + tuulesukk + sõidukid
# ---------------------------------------------------------------------------
for x in range(-64, 65, 5):
    add_box(f'fpost_{x}', (x, -16, 0.7), (0.09, 0.09, 1.4), MAT_FENCE)
for z in (0.5, 1.1):
    add_box(f'fwire_{z}', (0, -16, z), (128, 0.03, 0.03), MAT_FENCE)
add_cyl('windsock_pole', (-52, 10, 2.2), 0.06, 4.4, MAT_FENCE, vertices=8)
add_cyl('windsock', (-51.2, 10, 4.1), 0.28, 1.1, principled('windsock_mat', (0.85, 0.35, 0.08), rough=0.8), rot=(0, math.pi / 2.3, 0), r2=0.12, vertices=10)
for i, (x, y) in enumerate([(-24, 18), (18, 40), (-2, 44)]):
    add_box(f'vehicle_{i}', (x, y, 0.8), (2.2, 4.5, 1.4), principled(f'veh_mat_{i}', (0.11, 0.13, 0.10), rough=0.7, metal=0.3), bevel=0.15)

# kütuseauto lennukite kõrval
def fuel_truck(name, loc, rot_z):
    parts = []
    parts.append(add_box(f'{name}_chassis', (0, 0, 0.7), (2.2, 6.5, 0.4), MAT_PLANE_DARK))
    parts.append(add_box(f'{name}_cab', (0, 2.6, 1.5), (2.1, 1.8, 1.6), MAT_TANK, bevel=0.1))
    parts.append(add_cyl(f'{name}_tank', (0, -1.2, 1.7), 1.0, 3.6, MAT_TANK, rot=(math.pi / 2, 0, 0), vertices=16))
    for wy in (-2.2, 0.2, 2.6):
        for sx in (-1.05, 1.05):
            parts.append(add_cyl(f'{name}_wheel_{wy}_{sx}', (sx, wy, 0.45), 0.45, 0.3, MAT_PLANE_DARK, rot=(0, math.pi / 2, 0), vertices=12))
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    truck = bpy.context.object
    truck.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    truck.location = loc
    truck.rotation_euler = (0, 0, rot_z)
    return truck

fuel_truck('fuel_truck', Vector((-4, 20, 0)), rot_z=1.2)

# ---------------------------------------------------------------------------
# VALGUSTUS — ülecast, gradient-taevas + volume-haze horisondi peitmiseks
# ---------------------------------------------------------------------------
world = bpy.data.worlds.new('OvercastWorld')
scene.world = world
world.use_nodes = True
wnt = world.node_tree
wnt.nodes.clear()
wout = wnt.nodes.new('ShaderNodeOutputWorld')
wbg = wnt.nodes.new('ShaderNodeBackground')
wbg.inputs['Strength'].default_value = 0.85
wtex = wnt.nodes.new('ShaderNodeTexCoord')
wsep = wnt.nodes.new('ShaderNodeSeparateXYZ')
wramp = wnt.nodes.new('ShaderNodeValToRGB')
wramp.color_ramp.elements[0].position = 0.0
wramp.color_ramp.elements[0].color = (0.60, 0.60, 0.61, 1.0)  # horisont heledam
wramp.color_ramp.elements[1].position = 0.7
wramp.color_ramp.elements[1].color = (0.36, 0.36, 0.38, 1.0)  # senit tumedam
wnt.links.new(wtex.outputs['Generated'], wsep.inputs['Vector'])
wnt.links.new(wsep.outputs['Z'], wramp.inputs['Fac'])
wnt.links.new(wramp.outputs['Color'], wbg.inputs['Color'])
wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])
# NB! Maailma VOLUME siia EI Lisa — lõpmatu volume blokeerib Eevee's kogu
# maailma pinna valguse (stseen läheb ööpimedaks). Kaugusudu tehakse
# mist-pass'iga komposiitoris (vt renderi seaded allpool).

bpy.ops.object.light_add(type='SUN', location=(0, 0, 50))
sun = bpy.context.object
sun.name = 'sun'
sun.data.energy = 2.5
sun.data.angle = math.radians(12)
sun.rotation_euler = (math.radians(30), math.radians(-15), math.radians(-35))

bpy.ops.object.light_add(type='AREA', location=(40, -60, 45))
fill = bpy.context.object
fill.name = 'fill'
fill.data.energy = 90000
fill.data.shape = 'DISK'
fill.data.size = 60
fill.rotation_euler = (math.radians(38), 0, math.radians(28))

# ---------------------------------------------------------------------------
# KAAMERA
# ---------------------------------------------------------------------------
bpy.ops.object.empty_add(location=(0, 22, 3))
target_empty = bpy.context.object
target_empty.name = 'cam_target'

bpy.ops.object.camera_add(location=(74, -84, 46))
cam = bpy.context.object
cam.name = 'cinematic_cam'
cam.data.lens = 40
scene.camera = cam
con = cam.constraints.new('TRACK_TO')
con.target = target_empty
con.track_axis = 'TRACK_NEGATIVE_Z'
con.up_axis = 'UP_Y'

CAM_START = Vector((74, -84, 46))
CAM_END = Vector((54, -64, 36))
BLAST_FRAMES = [30, 42, 54, 60, 66, 72]

for f in range(1, FRAMES + 1):
    p = (f - 1) / (FRAMES - 1)
    base = CAM_START.lerp(CAM_END, p)
    shake = Vector((0, 0, 0))
    for bf in BLAST_FRAMES:
        d = f - bf
        if 0 <= d < 10:
            amp = (1.0 - d / 10.0) * 0.5
            shake += Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.6, 0.6))) * amp
    key_loc(cam, f, base + shake)

# ---------------------------------------------------------------------------
# ANIMATSIOON
# ---------------------------------------------------------------------------
IMPACT = Vector((0, 26, 0.4))
ROCKET_START = Vector((95, -70, 85))
F_IMPACT = 30


def rocket_pos(f):
    p = min(1.0, max(0.0, (f - 1) / (F_IMPACT - 1)))
    e = p * p
    return ROCKET_START.lerp(IMPACT, e)

bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.55, location=ROCKET_START)
rocket = bpy.context.object
rocket.name = 'rocket'
rocket.scale = (1.0, 1.0, 3.2)
rocket.data.materials.append(MAT_ROCKET)
# NB! skaala võti juba frame 1 peal — muidu constant-extrapolation esimesest
# (frame 30) võtmest teeb raketi kõikides kaadrites 0.01 suuruseks (nähtamatuks)
key_scale(rocket, 1, (1.0, 1.0, 3.2))
bpy.ops.object.light_add(type='POINT', location=ROCKET_START)
rocket_light = bpy.context.object
rocket_light.name = 'rocket_light'
rocket_light.data.energy = 12000
rocket_light.data.color = (1.0, 0.75, 0.45)
rocket_light.data.shadow_soft_size = 1.5
rocket_light.data.use_shadow = False  # punktvalgustite varjud on ülikallid (6 kaarti/valgusti)

for f in range(1, F_IMPACT + 1):
    pos = rocket_pos(f)
    key_loc(rocket, f, pos)
    key_loc(rocket_light, f, pos)
    if f < F_IMPACT:
        nxt = rocket_pos(f + 1)
        d = (nxt - pos)
        if d.length > 0.001:
            rocket.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
            rocket.keyframe_insert(data_path='rotation_euler', frame=f)
key_scale(rocket, F_IMPACT, (0.01, 0.01, 0.01))
key_light_energy(rocket_light, F_IMPACT, 0)
set_linear(rocket)
set_linear(rocket_light)

# raketi suitsurada — tihedad overlappuvad puhvid
for i in range(26):
    f0 = 2 + i
    if f0 >= F_IMPACT:
        break
    pos = rocket_pos(f0)
    m = smoke_mat()
    puff = add_sphere(f'trail_{i}', pos, 0.5, m)
    key_scale(puff, f0, 0.3)
    key_scale(puff, f0 + 6, 0.9)
    key_scale(puff, f0 + 20, 1.6)
    key_scale(puff, f0 + 40, 2.4)
    key_alpha(m, f0, 0.0)
    key_alpha(m, f0 + 1, 0.30)
    key_alpha(m, f0 + 16, 0.18)
    key_alpha(m, f0 + 42, 0.0)
    key_loc(puff, f0, pos)
    key_loc(puff, f0 + 42, pos + Vector((rnd.uniform(-1.5, 1.5), rnd.uniform(-1.5, 1.5), rnd.uniform(2.0, 4.5))))

# ---------------------------------------------------------------------------
# Plahvatused — IGAÜhel OMA materjalid (keyframe konflikte pole)
# ---------------------------------------------------------------------------

def turbulent_sphere(name, loc, mat, f0, scale_keys, alpha_keys=None, emis_keys=None):
    """UV sphere + subsurf + displace (turbulents) + skaleerimise/alpha/emission keyframe'id.
    scale_keys: list of (frame, scale)."""
    obj = add_sphere(name, loc, 1.0, mat)
    sub = obj.modifiers.new('sub', 'SUBSURF')
    sub.levels = 2
    sub.render_levels = 2
    tex = bpy.data.textures.new(f'{name}_turb', type='CLOUDS')
    tex.noise_scale = 0.55
    tex.noise_depth = 2
    dsp = obj.modifiers.new('turb', 'DISPLACE')
    dsp.texture = tex
    dsp.mid_level = 0.5
    dsp.strength = 0.0
    dsp.keyframe_insert(data_path='strength', frame=f0 - 1)
    dsp.strength = 0.35
    dsp.keyframe_insert(data_path='strength', frame=f0 + 3)
    dsp.strength = 0.22
    dsp.keyframe_insert(data_path='strength', frame=f0 + 20)
    for f, s in scale_keys:
        key_scale(obj, f, s)
    if alpha_keys:
        for f, a in alpha_keys:
            key_alpha(mat, f, a)
    if emis_keys:
        for f, e in emis_keys:
            key_emission(mat, f, e)
    return obj


def fireball(name, loc, f0, size=1.0):
    m_core = fire_material(f'{name}_core_m', estr=0.0)
    m_mid = fire_material(f'{name}_mid_m', estr=0.0)
    m_out = smoke_mat()
    # lööklaine = tolmurõngas, MITTE emissiivne valge rõngas
    m_ring = principled(f'{name}_ring_m', (0.32, 0.27, 0.21), rough=1.0, alpha=0.0, blended=True)

    turbulent_sphere(f'{name}_core', loc, m_core, f0,
                     [(f0 - 1, 0.01), (f0 + 2, size * 2.4), (f0 + 7, size * 3.4), (f0 + 14, 0.01)],
                     emis_keys=[(f0 - 1, 0.0), (f0 + 1, 18.0), (f0 + 8, 7.0), (f0 + 14, 0.0)])
    turbulent_sphere(f'{name}_mid', loc, m_mid, f0,
                     [(f0 - 1, 0.01), (f0 + 3, size * 3.4), (f0 + 10, size * 5.0), (f0 + 22, size * 6.5)],
                     alpha_keys=[(f0 - 1, 0.0), (f0 + 2, 0.8), (f0 + 12, 0.45), (f0 + 24, 0.0)],
                     emis_keys=[(f0 - 1, 0.0), (f0 + 2, 9.0), (f0 + 12, 3.0), (f0 + 24, 0.0)])
    turbulent_sphere(f'{name}_outer', loc + Vector((0, 0, size * 1.5)), m_out, f0,
                     [(f0 - 1, 0.01), (f0 + 6, size * 4.5), (f0 + 18, size * 7.0), (f0 + 36, size * 8.5)],
                     alpha_keys=[(f0 - 1, 0.0), (f0 + 4, 0.55), (f0 + 20, 0.30), (f0 + 38, 0.0)])

    bpy.ops.object.light_add(type='POINT', location=loc + Vector((0, 0, 2)))
    li = bpy.context.object
    li.name = f'{name}_light'
    li.data.color = (1.0, 0.5, 0.18)
    li.data.shadow_soft_size = 2.0
    li.data.use_shadow = False  # vt raketi valgusti kommentaari — shadow buffer täitus
    key_light_energy(li, f0 - 1, 0)
    key_light_energy(li, f0 + 1, 60000 * size)
    key_light_energy(li, f0 + 6, 25000 * size)
    key_light_energy(li, f0 + 16, 0)

    bpy.ops.mesh.primitive_torus_add(major_radius=1.0, minor_radius=0.05, location=(loc.x, loc.y, 0.15))
    ring = bpy.context.object
    ring.name = f'{name}_ring'
    ring.data.materials.append(m_ring)
    key_scale(ring, f0 - 1, 0.01)
    key_scale(ring, f0 + 6, size * 12)
    key_scale(ring, f0 + 13, size * 20)
    key_alpha(m_ring, f0 - 1, 0.0)
    key_alpha(m_ring, f0 + 1, 0.5)
    key_alpha(m_ring, f0 + 9, 0.2)
    key_alpha(m_ring, f0 + 14, 0.0)

    # sädemed: väikesed emissiivsed tükid ballistilise trajektooriga
    m_spark = principled(f'{name}_spark_m', (1.0, 0.6, 0.2), rough=0.4,
                         emission=(1.0, 0.55, 0.15), estr=25.0)
    for i in range(14):
        sp = add_box(f'{name}_spark_{i}', loc, (0.07, 0.07, rnd.uniform(0.15, 0.3)), m_spark)
        ang = rnd.uniform(0, math.tau)
        speed = rnd.uniform(10, 22) * size
        pos = loc.copy()
        vel = Vector((math.cos(ang) * speed, math.sin(ang) * speed, rnd.uniform(10, 20) * size))
        dt = 1.0 / FPS
        key_scale(sp, f0 - 1, 0.01)
        key_scale(sp, f0, 1.0)
        for f in range(f0, min(FRAMES + 1, f0 + 26), 2):
            key_loc(sp, f, pos)
            for _ in range(2):
                vel.z -= 9.81 * dt
                pos = pos + vel * dt
                if pos.z < 0.05:
                    pos.z = 0.05
                    vel.z = -vel.z * 0.25
                    vel.x *= 0.5
                    vel.y *= 0.5
        key_scale(sp, f0 + 24, 0.01)


def debris_burst(name, loc, f0, count=22, power=1.0):
    for i in range(count):
        s = rnd.uniform(0.12, 0.38) * power
        obj = add_box(f'{name}_deb_{i}', loc, (s, s * rnd.uniform(0.6, 1.4), s * rnd.uniform(0.5, 1.0)), MAT_DEBRIS)
        # NB! skaala võtmed: enne plahvatust 0.01 (nähtamatu), plahvatusel täissuurus.
        # Ilma esimese võtmeta teeb constant-extrapolation prahi alati nähtamatuks.
        key_scale(obj, f0 - 1, 0.01)
        key_scale(obj, f0, 1.0)
        ang = rnd.uniform(0, math.tau)
        speed = rnd.uniform(6, 16) * power
        pos = loc.copy()
        vel = Vector((math.cos(ang) * speed * rnd.uniform(0.3, 1.0), math.sin(ang) * speed * rnd.uniform(0.3, 1.0), rnd.uniform(7, 15) * power))
        spin = Vector((rnd.uniform(-8, 8), rnd.uniform(-8, 8), rnd.uniform(-8, 8)))
        rot = Vector((rnd.uniform(0, 3), rnd.uniform(0, 3), rnd.uniform(0, 3)))
        dt = 1.0 / FPS
        for f in range(f0, min(FRAMES + 1, f0 + 40), 2):
            key_loc(obj, f, pos)
            obj.rotation_euler = rot
            obj.keyframe_insert(data_path='rotation_euler', frame=f)
            for _ in range(2):
                vel.z -= 9.81 * dt
                pos = pos + vel * dt
                rot = rot + spin * dt
                if pos.z < s * 0.5:
                    pos.z = s * 0.5
                    vel.z = -vel.z * 0.32
                    vel.x *= 0.55
                    vel.y *= 0.55
                    spin *= 0.5
        key_scale(obj, f0 + 38, (0.01, 0.01, 0.01))


def fire_spot(name, loc, f0, scale=1.0):
    h = stable_hash(name)
    # leek: 7 turbulentset kera animeeritud tule-shader'iga, virvendus skaleerimise kaudu
    for ci in range(7):
        m = fire_material(f'{name}_flame_m_{ci}', estr=7.0)
        off = Vector(((ci - 3) * 0.42 * scale, ((ci % 2) - 0.5) * 0.8 * scale, 0.6 * scale + (ci % 3) * 0.22 * scale))
        keys = [(f0 - 1, 0.01)]
        for f in range(f0, FRAMES + 1, 3):
            fl = 0.45 + 0.22 * math.sin(f * 1.9 + ci * 2.3 + h % 7) + rnd.uniform(-0.07, 0.07)
            keys.append((f, scale * fl))
        turbulent_sphere(f'{name}_flame_{ci}', loc + off, m, f0, keys)
    bpy.ops.object.light_add(type='POINT', location=loc + Vector((0, 0, 2.2)))
    li = bpy.context.object
    li.name = f'{name}_firelight'
    li.data.color = (1.0, 0.45, 0.15)
    li.data.shadow_soft_size = 1.2
    li.data.use_shadow = False
    key_light_energy(li, f0 - 1, 0)
    for f in range(f0, FRAMES + 1, 3):
        key_light_energy(li, f, scale * (6000 + 3000 * math.sin(f * 2.3 + h % 5) + rnd.uniform(-900, 900)))
    # suitsusammas — tihe, tume, palju väikseid overlappuvaid puhve, tuul +X
    for j in range(26):
        m = smoke_mat()
        puff = add_sphere(f'{name}_smoke_{j}', loc, 1.0, m)
        start = f0 + j * 2
        base = loc + Vector((rnd.uniform(-0.8, 0.8), rnd.uniform(-0.8, 0.8), 1.0 + j * 0.08))
        key_scale(puff, start - 1, 0.01)
        key_scale(puff, start + 4, 0.9 * scale)
        key_scale(puff, start + 20, 1.8 * scale)
        key_scale(puff, start + 55, 2.8 * scale)
        key_alpha(m, start - 1, 0.0)
        key_alpha(m, start + 2, 0.30)
        key_alpha(m, start + 20, 0.20)
        key_alpha(m, start + 58, 0.0)
        key_loc(puff, start, base)
        key_loc(puff, start + 58, base + Vector((rnd.uniform(3, 6), rnd.uniform(-2, 2), rnd.uniform(10, 16))))


def smoke_column(name, loc, f0, count=40, scale=1.1):
    """Suur tume suitsusammas (põhplahvatus)."""
    for j in range(count):
        m = smoke_mat()
        puff = add_sphere(f'{name}_puff_{j}', loc, 1.0, m)
        start = f0 + j * 2
        base = loc + Vector((rnd.uniform(-1.5, 1.5), rnd.uniform(-1.5, 1.5), 1.5 + j * 0.12))
        key_scale(puff, start - 1, 0.01)
        key_scale(puff, start + 5, 0.9 * scale)
        key_scale(puff, start + 25, 1.6 * scale)
        key_scale(puff, start + 70, 2.5 * scale)
        key_alpha(m, start - 1, 0.0)
        key_alpha(m, start + 3, 0.32)
        key_alpha(m, start + 30, 0.20)
        key_alpha(m, start + 75, 0.0)
        key_loc(puff, start, base)
        key_loc(puff, start + 75, base + Vector((rnd.uniform(5, 9), rnd.uniform(-3, 3), rnd.uniform(14, 24))))


def scorch(name, loc, f0, r):
    m = principled(f'scorch_{name}', (0.018, 0.015, 0.012), rough=1.0, alpha=0.0, blended=True)
    bpy.ops.mesh.primitive_circle_add(vertices=32, radius=r, fill_type='NGON', location=(loc.x, loc.y, 0.14))
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    key_alpha(m, f0 - 1, 0.0)
    key_alpha(m, f0 + 3, 0.9)

# ---------------------------------------------------------------------------
# Põhisündmused — sekundaarsed NÄHTAVATES kohtades (mitte objektide sees)
# ---------------------------------------------------------------------------
fireball('main', IMPACT, F_IMPACT, size=1.5)
debris_burst('main', IMPACT + Vector((0, 0, 0.5)), F_IMPACT, count=30, power=1.3)
scorch('scorch_main', IMPACT, F_IMPACT, 4.5)
smoke_column('maincol', IMPACT, F_IMPACT + 1, count=40, scale=1.1)
fire_spot('fire_main', Vector((2.5, 24, 0.3)), F_IMPACT + 2, scale=1.15)

# (nimi, plahvatuse asukoht, frame, suurus, tule asukoht maapinnal, scorch asukoht)
SECONDARY = [
    ('hangar', HANGAR + Vector((-2, 0, 9.5)), 42, 1.5, Vector((14, 24, 0.3)), Vector((16, 25))),
    ('tank1', TANKS[0] + Vector((0, 0, 3.5)), 54, 1.5, Vector((-9.5, 22, 0.3)), Vector((-10, 22))),
    ('tank2', TANKS[1] + Vector((0, 0, 3.5)), 60, 1.3, Vector((-2.5, 26, 0.3)), Vector((-3, 26))),
    ('plane1', PLANE1 + Vector((0, 0, 2.5)), 66, 1.25, Vector((-20, 31, 0.3)), Vector((-20, 31))),
    ('plane2', PLANE2 + Vector((0, 0, 2.5)), 72, 1.15, Vector((10, 15.5, 0.3)), Vector((10, 15.5))),
]
for name, loc, f0, size, fire_loc, scorch_loc in SECONDARY:
    fireball(name, loc, f0, size=size)
    debris_burst(name, loc, f0, count=16, power=size)
    scorch(f'scorch_{name}', Vector((scorch_loc.x, scorch_loc.y, 0)), f0, 2.5 * size)
    fire_spot(f'fire_{name}', fire_loc, f0 + 1, scale=size * 0.9)

# hangari katuse kokkuvajumine pärast tabamust (f42+): vajub sisse, väike kalle
# NB! rotatsiooni võti peab sisaldama algset pi/2 pööret (vt ülal frame 1)
for f, rz, dz in ((41, 0.0, 8.0), (48, 0.04, 7.3), (60, 0.09, 6.6), (FRAMES, 0.13, 6.0)):
    roof.rotation_euler = (0, math.pi / 2 + rz, 0)
    roof.keyframe_insert(data_path='rotation_euler', frame=f)
    roof.location.z = dz
    roof.keyframe_insert(data_path='location', frame=f)

# lennukite vajumine pärast tabamusi
for pname, f0 in (('cargo1', 66), ('cargo2', 72)):
    obj = bpy.data.objects.get(pname)
    if obj:
        for f, tilt in ((f0 - 1, 0.0), (f0 + 10, 0.09), (FRAMES, 0.15)):
            obj.rotation_euler.y = tilt
            obj.keyframe_insert(data_path='rotation_euler', frame=f)

# ---------------------------------------------------------------------------
# RENDER SEADED
# ---------------------------------------------------------------------------
scene.render.engine = 'BLENDER_EEVEE_NEXT'
scene.eevee.taa_render_samples = 48
scene.render.use_motion_blur = True
scene.render.motion_blur_shutter = 0.35
try:
    scene.eevee.shadow_pool_size = '1024'  # MB — vaikimisi pool täitus (2048 lehekülge)
except Exception:
    pass
try:
    scene.eevee.use_raytracing = True
except Exception:
    pass

# kaugusudu: mist-pass (ei mõjuta valgustust, erinevalt maailma volume'st)
scene.world.mist_settings.start = 70.0
scene.world.mist_settings.depth = 450.0
scene.world.mist_settings.falloff = 'QUADRATIC'
bpy.context.view_layer.use_pass_mist = True

scene.use_nodes = True
nt = scene.node_tree
nt.nodes.clear()
rl = nt.nodes.new('CompositorNodeRLayers')
glare = nt.nodes.new('CompositorNodeGlare')
glare.glare_type = 'FOG_GLOW'
glare.quality = 'HIGH'
glare.threshold = 1.4
glare.size = 8
glare.mix = -0.72
comp = nt.nodes.new('CompositorNodeComposite')
nt.links.new(rl.outputs['Image'], glare.inputs['Image'])
# udu: sega pilt horisondi taeva tooniga mist-pass'i järgi
try:
    fog = nt.nodes.new('CompositorNodeMixRGB')
    fog.blend_type = 'MIX'
    fog.inputs[2].default_value = (0.60, 0.60, 0.61, 1.0)
    nt.links.new(glare.outputs['Image'], fog.inputs[1])
    nt.links.new(rl.outputs['Mist'], fog.inputs[0])
    nt.links.new(fog.outputs['Image'], comp.inputs['Image'])
except Exception as e:
    print(f'FOG MIX skipped: {e}')
    nt.links.new(glare.outputs['Image'], comp.inputs['Image'])

scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass

if MODE == 'still':
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.image_settings.file_format = 'PNG'
    scene.eevee.taa_render_samples = 24
    for f in (1, 14, 29, 31, 34, 43, 55, 67, 90, 120):
        scene.frame_set(f)
        scene.render.filepath = f'{PREVIEW_DIR}/still_{f:03d}.png'
        bpy.ops.render.render(write_still=True)
        print(f'STILL {f} done')
elif MODE == 'preview':
    scene.render.resolution_x = 640
    scene.render.resolution_y = 360
    scene.eevee.taa_render_samples = 16
    scene.render.image_settings.file_format = 'FFMPEG'
    scene.render.ffmpeg.format = 'MPEG4'
    scene.render.ffmpeg.codec = 'H264'
    scene.render.ffmpeg.constant_rate_factor = 'HIGH'
    scene.render.filepath = f'{PREVIEW_DIR}/preview.mp4'
    bpy.ops.render.render(animation=True)
    print('PREVIEW DONE')
else:  # final
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.eevee.taa_render_samples = 32
    scene.render.image_settings.file_format = 'FFMPEG'
    scene.render.ffmpeg.format = 'MPEG4'
    scene.render.ffmpeg.codec = 'H264'
    scene.render.ffmpeg.constant_rate_factor = 'HIGH'
    scene.render.ffmpeg.ffmpeg_preset = 'GOOD'
    scene.render.filepath = FINAL_OUT
    bpy.ops.render.render(animation=True)
    print('FINAL DONE')
