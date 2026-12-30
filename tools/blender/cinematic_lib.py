# DroneWars — shared cinematic framework (Blender 4.5 LTS, headless, Eevee Next)
# Extracted from tools/blender/airfield_cinematic.py (owner-approved look).
# Import-safe: only definitions, no side effects at import time.
#
# Usage from a kind script:
#   import cinematic_lib as L
#   L.reset_scene(); L.set_seed(123)
#   mats = L.make_materials()
#   ... build geometry with L.add_box / L.add_cyl / L.add_sphere ...
#   L.setup_world_and_lights(); L.setup_camera(...)
#   L.add_rocket(impact, start, f_impact)
#   L.fireball(...); L.debris_burst(...); L.fire_spot(...); L.smoke_column(...); L.scorch(...)
#   L.setup_compositor(); L.render_mode(mode, kind)
#
# CRITICAL lessons (do not regress):
#  - point lights MUST have use_shadow=False (shadow pool overflow -> 38 min/frame)
#  - first keyframe of a channel defines all earlier frames (constant extrapolation)
#  - no world volume in Eevee (kills lighting) — mist pass fog in compositor instead
#  - emission strength >20 + AgX blows out to white

import bpy
import math
import random
import os
from mathutils import Vector

FPS = 24
DURATION = 5.0
FRAMES = int(FPS * DURATION)  # 120

PREVIEW_DIR = 'C:/DroneWars-dev/.test-output/cinematic'
FINAL_DIR = 'C:/DroneWars-dev/public/cinematics'

rnd = random.Random(20260430)


def set_seed(n):
    rnd.seed(n)


def stable_hash(s):
    return sum(ord(c) * (i + 1) for i, c in enumerate(s))


# ---------------------------------------------------------------------------
# Scene reset / frames
# ---------------------------------------------------------------------------

def reset_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.curves,
                  bpy.data.lights, bpy.data.cameras, bpy.data.textures):
        for item in list(block):
            if item.users == 0:
                block.remove(item)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = FRAMES
    return scene


# ---------------------------------------------------------------------------
# Materials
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


def fire_material(name, estr=8.0):
    """Animated procedural fire: 4D noise (W keyframed) -> ColorRamp -> emission
    + noise alpha. 'fade' Value node lets key_alpha drive alpha over time."""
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


_smoke_counter = [0]


def smoke_mat():
    """Soft-edged smoke: Layer Weight facing fade + animated 4D noise + 'fade'."""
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


def make_materials():
    """Common material set (same look as the approved airfield cinematic)."""
    M = {}
    M['mud'] = principled('mud', (0.05, 0.045, 0.038), rough=0.82)
    add_color_variation(M['mud'], (0.032, 0.029, 0.025), (0.085, 0.075, 0.06), scale=2.5)
    add_noise_bump(M['mud'], scale=3.0, strength=0.55, detail=6.0)
    M['asphalt'] = principled('asphalt', (0.028, 0.028, 0.031), rough=0.42)
    add_color_variation(M['asphalt'], (0.022, 0.022, 0.025), (0.042, 0.042, 0.046), scale=8.0)
    add_noise_bump(M['asphalt'], scale=40.0, strength=0.15)
    M['concrete'] = principled('concrete', (0.10, 0.10, 0.096), rough=0.5)
    add_color_variation(M['concrete'], (0.075, 0.075, 0.072), (0.13, 0.13, 0.125), scale=6.0)
    add_noise_bump(M['concrete'], scale=12.0, strength=0.2)
    M['metal'] = principled('metal', (0.11, 0.13, 0.11), rough=0.42, metal=0.55)
    add_color_variation(M['metal'], (0.085, 0.10, 0.085), (0.15, 0.17, 0.14), scale=4.0)
    M['steel'] = principled('steel', (0.16, 0.17, 0.18), rough=0.38, metal=0.7)
    add_color_variation(M['steel'], (0.12, 0.13, 0.14), (0.21, 0.22, 0.23), scale=5.0)
    M['dark'] = principled('dark', (0.06, 0.07, 0.06), rough=0.55, metal=0.3)
    M['olive'] = principled('olive', (0.18, 0.20, 0.14), rough=0.4, metal=0.65)
    add_color_variation(M['olive'], (0.14, 0.16, 0.11), (0.23, 0.25, 0.18), scale=5.0)
    add_noise_bump(M['olive'], scale=15.0, strength=0.1)
    M['glass'] = principled('glass', (0.03, 0.04, 0.05), rough=0.12, metal=0.6)
    M['window'] = principled('window', (0.05, 0.06, 0.07), rough=0.2, emission=(1.0, 0.82, 0.55), estr=1.5)
    M['bark'] = principled('bark', (0.04, 0.034, 0.028), rough=1.0)
    M['conifer'] = principled('conifer', (0.022, 0.045, 0.025), rough=0.95)
    M['fence'] = principled('fence', (0.10, 0.10, 0.095), rough=0.7, metal=0.5)
    M['debris'] = principled('debris', (0.07, 0.065, 0.06), rough=0.9)
    M['puddle'] = principled('puddle', (0.62, 0.62, 0.63), rough=0.07, metal=1.0)
    M['water'] = principled('water', (0.05, 0.07, 0.08), rough=0.08, metal=0.9)
    M['rocket'] = principled('rocket', (0.9, 0.85, 0.7), rough=0.4, emission=(1.0, 0.85, 0.55), estr=14.0)
    M['rlight'] = principled('runway_light', (0.9, 0.8, 0.5), rough=0.4, emission=(1.0, 0.85, 0.5), estr=4.0)
    M['beacon'] = principled('beacon', (0.8, 0.1, 0.1), rough=0.4, emission=(1.0, 0.05, 0.05), estr=12.0)
    M['sandbag'] = principled('sandbag', (0.16, 0.14, 0.10), rough=0.95)
    add_color_variation(M['sandbag'], (0.12, 0.105, 0.075), (0.20, 0.18, 0.13), scale=8.0)
    add_noise_bump(M['sandbag'], scale=20.0, strength=0.3)
    M['canvas'] = principled('canvas', (0.14, 0.15, 0.11), rough=0.9)
    add_color_variation(M['canvas'], (0.11, 0.12, 0.085), (0.18, 0.19, 0.14), scale=6.0)
    M['crate'] = principled('crate', (0.13, 0.11, 0.07), rough=0.85)
    add_color_variation(M['crate'], (0.10, 0.085, 0.055), (0.17, 0.14, 0.09), scale=10.0)
    M['rust'] = principled('rust', (0.14, 0.08, 0.05), rough=0.8, metal=0.3)
    add_color_variation(M['rust'], (0.10, 0.06, 0.04), (0.19, 0.11, 0.06), scale=7.0)
    return M


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------

def add_box(name, loc, size, mat, bevel=0.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = size
    o.rotation_euler = rot
    bpy.ops.object.transform_apply(scale=True, rotation=True)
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


def add_ground(mat, size=20000, displace=True):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, 0))
    g = bpy.context.object
    g.name = 'ground'
    g.data.materials.append(mat)
    if displace:
        tex = bpy.data.textures.new('ground_noise', type='CLOUDS')
        tex.noise_scale = 14.0
        disp = g.modifiers.new('disp', 'DISPLACE')
        disp.texture = tex
        disp.texture_coords = 'GLOBAL'
        disp.strength = 0.9
        disp.mid_level = 0.55
    return g


def join_and_place(parts, name, loc, rot_z=0.0, scale=1.0):
    """Join parts (built around local origin), bake transforms, set origin to
    world origin, then place. Avoids the 'model sinks by fuselage offset' bug."""
    for p in parts:
        p.scale = (scale, scale, scale)
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    obj.location = loc
    obj.rotation_euler = (0, 0, rot_z)
    return obj


# ---------------------------------------------------------------------------
# Keyframe helpers
# ---------------------------------------------------------------------------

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


def add_point_light(name, loc, color, energy_keys, shadow=False, soft=1.5):
    """Point light with keyframed energy. shadow=False is MANDATORY for fire
    lights (shadow pool overflow otherwise). energy_keys: list of (frame, energy)."""
    bpy.ops.object.light_add(type='POINT', location=loc)
    li = bpy.context.object
    li.name = name
    li.data.color = color
    li.data.shadow_soft_size = soft
    li.data.use_shadow = shadow
    for f, e in energy_keys:
        key_light_energy(li, f, e)
    return li


# ---------------------------------------------------------------------------
# World, lights, camera, fog
# ---------------------------------------------------------------------------

def setup_world_and_lights(sun_energy=2.5, fill_energy=90000, bg_strength=0.85):
    scene = bpy.context.scene
    world = bpy.data.worlds.new('OvercastWorld')
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    wbg.inputs['Strength'].default_value = bg_strength
    wtex = wnt.nodes.new('ShaderNodeTexCoord')
    wsep = wnt.nodes.new('ShaderNodeSeparateXYZ')
    wramp = wnt.nodes.new('ShaderNodeValToRGB')
    wramp.color_ramp.elements[0].position = 0.0
    wramp.color_ramp.elements[0].color = (0.60, 0.60, 0.61, 1.0)
    wramp.color_ramp.elements[1].position = 0.7
    wramp.color_ramp.elements[1].color = (0.36, 0.36, 0.38, 1.0)
    wnt.links.new(wtex.outputs['Generated'], wsep.inputs['Vector'])
    wnt.links.new(wsep.outputs['Z'], wramp.inputs['Fac'])
    wnt.links.new(wramp.outputs['Color'], wbg.inputs['Color'])
    wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])

    bpy.ops.object.light_add(type='SUN', location=(0, 0, 50))
    sun = bpy.context.object
    sun.name = 'sun'
    sun.data.energy = sun_energy
    sun.data.angle = math.radians(12)
    sun.rotation_euler = (math.radians(30), math.radians(-15), math.radians(-35))

    bpy.ops.object.light_add(type='AREA', location=(40, -60, 45))
    fill = bpy.context.object
    fill.name = 'fill'
    fill.data.energy = fill_energy
    fill.data.shape = 'DISK'
    fill.data.size = 60
    fill.rotation_euler = (math.radians(38), 0, math.radians(28))
    return sun, fill


def setup_camera(cam_start, cam_end, target, blast_frames, lens=40, shake_amp=0.5):
    """Tracking camera with slow push-in and blast shake. blast_frames: list of
    frame numbers where shakes occur."""
    scene = bpy.context.scene
    bpy.ops.object.empty_add(location=target)
    tgt = bpy.context.object
    tgt.name = 'cam_target'
    bpy.ops.object.camera_add(location=cam_start)
    cam = bpy.context.object
    cam.name = 'cinematic_cam'
    cam.data.lens = lens
    scene.camera = cam
    con = cam.constraints.new('TRACK_TO')
    con.target = tgt
    con.track_axis = 'TRACK_NEGATIVE_Z'
    con.up_axis = 'UP_Y'
    cs = Vector(cam_start)
    ce = Vector(cam_end)
    for f in range(1, FRAMES + 1):
        p = (f - 1) / (FRAMES - 1)
        base = cs.lerp(ce, p)
        shake = Vector((0, 0, 0))
        for bf in blast_frames:
            d = f - bf
            if 0 <= d < 10:
                amp = (1.0 - d / 10.0) * shake_amp
                shake += Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.6, 0.6))) * amp
        key_loc(cam, f, base + shake)
    return cam


def setup_compositor(fog_color=(0.60, 0.60, 0.61), mist_start=70.0, mist_depth=450.0):
    scene = bpy.context.scene
    scene.world.mist_settings.start = mist_start
    scene.world.mist_settings.depth = mist_depth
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
    try:
        fog = nt.nodes.new('CompositorNodeMixRGB')
        fog.blend_type = 'MIX'
        fog.inputs[2].default_value = (*fog_color, 1.0)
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


# ---------------------------------------------------------------------------
# Rocket + effects
# ---------------------------------------------------------------------------

def add_rocket(impact, start, f_impact, mats, trail_count=26):
    """Incoming rocket with smoke trail. Returns nothing; impact effects are
    added separately by the caller."""
    impact = Vector(impact)
    start = Vector(start)

    def rocket_pos(f):
        p = min(1.0, max(0.0, (f - 1) / (f_impact - 1)))
        return start.lerp(impact, p * p)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.55, location=start)
    rocket = bpy.context.object
    rocket.name = 'rocket'
    rocket.scale = (1.0, 1.0, 3.2)
    rocket.data.materials.append(mats['rocket'])
    key_scale(rocket, 1, (1.0, 1.0, 3.2))  # first-key extrapolation guard
    rlight = add_point_light('rocket_light', start, (1.0, 0.75, 0.45),
                             [(1, 12000), (f_impact, 0)], soft=1.5)
    for f in range(1, f_impact + 1):
        pos = rocket_pos(f)
        key_loc(rocket, f, pos)
        key_loc(rlight, f, pos)  # valgus järgib raketti
        if f < f_impact:
            d = rocket_pos(f + 1) - pos
            if d.length > 0.001:
                rocket.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
                rocket.keyframe_insert(data_path='rotation_euler', frame=f)
    key_scale(rocket, f_impact, (0.01, 0.01, 0.01))
    set_linear(rocket)
    for i in range(trail_count):
        f0 = 2 + i
        if f0 >= f_impact:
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


def turbulent_sphere(name, loc, mat, f0, scale_keys, alpha_keys=None, emis_keys=None):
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


def fireball(name, loc, f0, size=1.0, sparks=14):
    loc = Vector(loc)
    m_core = fire_material(f'{name}_core_m', estr=0.0)
    m_mid = fire_material(f'{name}_mid_m', estr=0.0)
    m_out = smoke_mat()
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

    add_point_light(f'{name}_light', loc + Vector((0, 0, 2)), (1.0, 0.5, 0.18),
                    [(f0 - 1, 0), (f0 + 1, 60000 * size), (f0 + 6, 25000 * size), (f0 + 16, 0)], soft=2.0)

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

    if sparks > 0:
        m_spark = principled(f'{name}_spark_m', (1.0, 0.6, 0.2), rough=0.4,
                             emission=(1.0, 0.55, 0.15), estr=25.0)
        for i in range(sparks):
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


def debris_burst(name, loc, f0, mats, count=22, power=1.0):
    loc = Vector(loc)
    for i in range(count):
        s = rnd.uniform(0.12, 0.38) * power
        obj = add_box(f'{name}_deb_{i}', loc, (s, s * rnd.uniform(0.6, 1.4), s * rnd.uniform(0.5, 1.0)), mats['debris'])
        key_scale(obj, f0 - 1, 0.01)  # first-key extrapolation guard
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


def fire_spot(name, loc, f0, scale=1.0, flames=7, smoke=26):
    loc = Vector(loc)
    h = stable_hash(name)
    for ci in range(flames):
        m = fire_material(f'{name}_flame_m_{ci}', estr=5.5)
        off = Vector(((ci - (flames - 1) / 2) * 0.42 * scale, ((ci % 2) - 0.5) * 0.8 * scale, 0.6 * scale + (ci % 3) * 0.22 * scale))
        keys = [(f0 - 1, 0.01)]
        for f in range(f0, FRAMES + 1, 3):
            fl = 0.45 + 0.22 * math.sin(f * 1.9 + ci * 2.3 + h % 7) + rnd.uniform(-0.07, 0.07)
            keys.append((f, scale * fl))
        turbulent_sphere(f'{name}_flame_{ci}', loc + off, m, f0, keys)
    add_point_light(f'{name}_firelight', loc + Vector((0, 0, 2.2)), (1.0, 0.45, 0.15),
                    [(f0 - 1, 0)] + [(f, scale * (3000 + 1500 * math.sin(f * 2.3 + h % 5) + rnd.uniform(-500, 500)))
                                     for f in range(f0, FRAMES + 1, 3)], soft=1.2)
    for j in range(smoke):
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
    loc = Vector(loc)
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
    bpy.ops.mesh.primitive_circle_add(vertices=32, radius=r, fill_type='NGON', location=(loc[0], loc[1], 0.14))
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    key_alpha(m, f0 - 1, 0.0)
    key_alpha(m, f0 + 3, 0.9)


def bare_tree(name, loc, height, seed, mat):
    import bmesh
    r = random.Random(seed)
    bm = bmesh.new()

    def segment(p1, p2, r1, r2):
        vec = p2 - p1
        length = vec.length
        if length < 0.05:
            return
        ret = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=r1, radius2=r2, depth=length)
        quat = vec.to_track_quat('Z', 'Y')
        m = quat.to_matrix().to_4x4()
        m.translation = (p1 + p2) / 2
        bmesh.ops.transform(bm, matrix=m, verts=ret['verts'])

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
    obj.data.materials.append(mat)
    return obj


def scatter_trees(mats, count=24, seed=999, inner=()):
    """Ring of bare trees/conifers around the scene (like the airfield)."""
    set_seed(seed)
    tid = 0
    for i in range(count):
        side = rnd.random()
        if side < 0.4:
            x, y = rnd.uniform(-95, 95), rnd.uniform(-60, -25)
        elif side < 0.7:
            x, y = rnd.uniform(-100, -60), rnd.uniform(-20, 75)
        else:
            x, y = rnd.uniform(60, 100), rnd.uniform(-20, 75)
        if rnd.random() < 0.75:
            bare_tree(f'tree_{tid}', (x, y), rnd.uniform(7, 14), seed=1000 + tid, mat=mats['bark'])
        else:
            h = rnd.uniform(6, 12)
            add_cyl(f'conifer_{tid}_trunk', (x, y, h * 0.15), h * 0.03, h * 0.3, mats['bark'], vertices=8)
            for ci, (z, rr) in enumerate(((0.35, 0.30), (0.55, 0.24), (0.75, 0.17), (0.92, 0.09))):
                add_cyl(f'conifer_{tid}_c{ci}', (x, y, h * z), h * rr, h * 0.30, mats['conifer'], r2=0.02, vertices=12)
        tid += 1
    for i, (x, y) in enumerate(inner):
        bare_tree(f'tree_in_{i}', (x, y), rnd.uniform(6, 11), seed=2000 + i, mat=mats['bark'])


# ---------------------------------------------------------------------------
# Render modes
# ---------------------------------------------------------------------------

def setup_render_engine(samples=48):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.eevee.taa_render_samples = samples
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = 0.35
    try:
        scene.eevee.shadow_pool_size = '1024'
    except Exception:
        pass
    try:
        scene.eevee.use_raytracing = True
    except Exception:
        pass


def render_mode(mode, kind, still_frames=(1, 14, 29, 31, 34, 43, 55, 67, 90, 120)):
    """mode: still | preview | final. kind: target kind string for file names."""
    scene = bpy.context.scene
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    os.makedirs(FINAL_DIR, exist_ok=True)
    if mode == 'still':
        scene.render.resolution_x = 960
        scene.render.resolution_y = 540
        scene.render.image_settings.file_format = 'PNG'
        scene.eevee.taa_render_samples = 24
        for f in still_frames:
            scene.frame_set(f)
            scene.render.filepath = f'{PREVIEW_DIR}/{kind}_still_{f:03d}.png'
            bpy.ops.render.render(write_still=True)
            print(f'STILL {f} done')
    elif mode == 'preview':
        scene.render.resolution_x = 640
        scene.render.resolution_y = 360
        scene.eevee.taa_render_samples = 16
        scene.render.image_settings.file_format = 'FFMPEG'
        scene.render.ffmpeg.format = 'MPEG4'
        scene.render.ffmpeg.codec = 'H264'
        scene.render.ffmpeg.constant_rate_factor = 'HIGH'
        scene.render.filepath = f'{PREVIEW_DIR}/{kind}_preview.mp4'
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
        scene.render.filepath = f'{FINAL_DIR}/{kind}-destroyed.mp4'
        bpy.ops.render.render(animation=True)
        print('FINAL DONE')
