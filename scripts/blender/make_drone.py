"""Build a 5-inch freestyle quad and export a glTF binary.

Blender space: +X right, +Y nose, +Z up. Do not pre-rotate the model.
The glTF exporter (export_yup) maps that to glTF +X right, +Y up, -Z nose.
Scene unit scale stays 1.0 (meters), never 0.001.
"""

import json
import math
import os
import sys
import traceback

import bmesh
import bpy
from mathutils import Matrix, Vector

OUT_DIR = "/Users/james/Downloads/fpv-sim/public/models"
OUT_GLB = os.path.join(OUT_DIR, "drone.glb")
OUT_META = os.path.join(OUT_DIR, "drone.meta.json")

# Horizontal motor radius 0.11 m on the 45-degree diagonals.
S = 0.11 / math.sqrt(2.0)
PROP_NAMES = ("PropFR", "PropRR", "PropRL", "PropFL")
MOTORS = (
    ("FR", "PropFR", S, S),
    ("RR", "PropRR", S, -S),
    ("RL", "PropRL", -S, -S),
    ("FL", "PropFL", -S, S),
)

# Split carbon deck. Gap between the plates is 0.012 m.
PLATE_X = 0.045
PLATE_Y = 0.090
PLATE_T = 0.004
GAP = 0.012
BOTTOM_TOP = -0.006
TOP_BOTTOM = BOTTOM_TOP + GAP
BOTTOM_Z = BOTTOM_TOP - PLATE_T * 0.5
TOP_Z = TOP_BOTTOM + PLATE_T * 0.5
TOP_TOP = TOP_BOTTOM + PLATE_T

ARM_T = 0.0036
ARM_TOP = (BOTTOM_TOP - PLATE_T) + 0.00025
ARM_BOTTOM = ARM_TOP - ARM_T
ARM_INNER = 0.018
ARM_OUTER = 0.122

PAD_T = 0.0022
PAD_TOP = ARM_TOP + PAD_T
PAD_Z = (ARM_TOP + PAD_TOP) * 0.5
PROP_Z = 0.018

# Sim FPV camera in Blender space. Must stay out of solid mesh.
CAMERA_POINT = Vector((0.0, 0.08, 0.04))

CREATED = []


def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)
    for light in list(bpy.data.lights):
        bpy.data.lights.remove(light)
    for cam in list(bpy.data.cameras):
        bpy.data.cameras.remove(cam)


def set_units():
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    if hasattr(scene.unit_settings, "length_unit"):
        scene.unit_settings.length_unit = "METERS"
    print(
        "UNITS",
        scene.unit_settings.system,
        scene.unit_settings.scale_length,
    )


def _socket(bsdf, names):
    for name in names:
        if name in bsdf.inputs:
            return bsdf.inputs[name]
    return None


def make_material(name, color, metallic, roughness, emission=None, emission_strength=0.0):
    color = tuple(float(c) for c in color)
    if min(color) < 0.02:
        raise RuntimeError(f"albedo too dark for {name}: {color}")
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None and hasattr(mat, "use_nodes"):
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    print(f"BSDF_INPUTS {name}: {[sock.name for sock in bsdf.inputs]}")
    base = _socket(bsdf, ("Base Color",))
    if base is None:
        raise RuntimeError(f"no base color socket on {name}")
    base.default_value = (color[0], color[1], color[2], 1.0)
    metal = _socket(bsdf, ("Metallic",))
    rough = _socket(bsdf, ("Roughness",))
    if metal is not None:
        metal.default_value = float(metallic)
    if rough is not None:
        rough.default_value = float(roughness)
    if emission is not None:
        emit = _socket(bsdf, ("Emission Color", "Emission"))
        if emit is None:
            raise RuntimeError(
                f"no emission socket on {name}; inputs={[s.name for s in bsdf.inputs]}"
            )
        emit.default_value = (emission[0], emission[1], emission[2], 1.0)
        strength = _socket(bsdf, ("Emission Strength",))
        if strength is None:
            raise RuntimeError(f"no emission strength socket on {name}")
        strength.default_value = float(emission_strength)
        print(f"EMISSION {name} socket={emit.name} strength={emission_strength}")
    if hasattr(mat, "diffuse_color"):
        mat.diffuse_color = (color[0], color[1], color[2], 1.0)
    return mat


def op_bmesh(fn, bm, **kwargs):
    try:
        return fn(bm, calc_uvs=False, **kwargs)
    except TypeError:
        return fn(bm, **kwargs)


def append_bmesh(dst, src):
    tmp = bpy.data.meshes.new("_append_tmp")
    src.to_mesh(tmp)
    src.free()
    dst.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)


def add_cylinder(bm, radius, depth, z_center, segments=48, radius_top=None):
    src = bmesh.new()
    op_bmesh(
        bmesh.ops.create_cone,
        src,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius if radius_top is None else radius_top,
        depth=depth,
    )
    bmesh.ops.translate(src, vec=(0.0, 0.0, z_center), verts=list(src.verts))
    append_bmesh(bm, src)


def add_torus(bm, major, minor, z_center, major_segments=48, minor_segments=14):
    """Torus around Z. Blender 5.2 dropped bmesh.ops.create_torus."""
    src = bmesh.new()
    rings = []
    for i in range(major_segments):
        theta = 2.0 * math.pi * i / major_segments
        ct = math.cos(theta)
        st = math.sin(theta)
        ring = []
        for j in range(minor_segments):
            phi = 2.0 * math.pi * j / minor_segments
            radial = major + minor * math.cos(phi)
            ring.append(
                src.verts.new(
                    (
                        radial * ct,
                        radial * st,
                        z_center + minor * math.sin(phi),
                    )
                )
            )
        rings.append(ring)
    for i in range(major_segments):
        i2 = (i + 1) % major_segments
        for j in range(minor_segments):
            j2 = (j + 1) % minor_segments
            src.faces.new(
                (rings[i][j], rings[i][j2], rings[i2][j2], rings[i2][j])
            )
    append_bmesh(bm, src)


def _manual_uv_sphere(bm, radius, segments_u, segments_v):
    top = bm.verts.new((0.0, 0.0, radius))
    bottom = bm.verts.new((0.0, 0.0, -radius))
    rings = []
    for i in range(1, segments_v):
        phi = math.pi * i / segments_v
        z = radius * math.cos(phi)
        rad = radius * math.sin(phi)
        ring = []
        for j in range(segments_u):
            theta = 2.0 * math.pi * j / segments_u
            ring.append(bm.verts.new((rad * math.cos(theta), rad * math.sin(theta), z)))
        rings.append(ring)
    for j in range(segments_u):
        j2 = (j + 1) % segments_u
        bm.faces.new((top, rings[0][j], rings[0][j2]))
        bm.faces.new((bottom, rings[-1][j2], rings[-1][j]))
    for i in range(len(rings) - 1):
        for j in range(segments_u):
            j2 = (j + 1) % segments_u
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][j2], rings[i][j2]))


def add_sphere(bm, radius, segments_u=24, segments_v=16):
    src = bmesh.new()
    fn = getattr(bmesh.ops, "create_uvsphere", None)
    if fn is None:
        _manual_uv_sphere(src, radius, segments_u, segments_v)
    else:
        op_bmesh(fn, src, u_segments=segments_u, v_segments=segments_v, radius=radius)
    append_bmesh(bm, src)


def bake_mesh(bm, name, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.validate(verbose=False, clean_customdata=False)
    if smooth:
        mesh.shade_smooth()
    return mesh


def new_object(name, mesh, location, material=None):
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    obj.rotation_mode = "XYZ"
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.scale = (1.0, 1.0, 1.0)
    bpy.context.scene.collection.objects.link(obj)
    if material is not None:
        if obj.data.materials:
            obj.data.materials[0] = material
        else:
            obj.data.materials.append(material)
    CREATED.append(obj)
    return obj


def _set_enum(mod, attr, value):
    if not hasattr(mod, attr):
        return
    prop = mod.bl_rna.properties[attr]
    idents = {item.identifier for item in prop.enum_items}
    if value in idents:
        setattr(mod, attr, value)


def add_bevel(obj, width, segments):
    before = len(obj.data.vertices)
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    _set_enum(mod, "limit_method", "ANGLE")
    if hasattr(mod, "angle_limit"):
        mod.angle_limit = math.radians(40.0)
    _set_enum(mod, "affect", "EDGES")
    if hasattr(mod, "use_clamp_overlap"):
        mod.use_clamp_overlap = True
    if hasattr(mod, "harden_normals"):
        mod.harden_normals = True
    if hasattr(mod, "profile"):
        mod.profile = 0.5
    _set_enum(mod, "miter_outer", "MITER_ARC")
    if not hasattr(add_bevel, "_printed"):
        print(
            "BEVEL_RNA",
            [p.identifier for p in mod.bl_rna.properties if p.identifier != "rna_type"],
        )
        add_bevel._printed = True
    apply_modifiers(obj)
    after = len(obj.data.vertices)
    print(f"BEVEL {obj.name}: verts {before} -> {after} width={width} segments={segments}")
    if after < before + 8:
        raise RuntimeError(f"bevel did not add geometry on {obj.name}")
    obj.data.shade_smooth()


def apply_modifiers(obj):
    if len(obj.modifiers) == 0:
        return
    names = [m.name for m in obj.modifiers]
    applied = False
    try:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        for name in list(names):
            if name not in obj.modifiers:
                continue
            if not bpy.ops.object.modifier_apply.poll():
                raise RuntimeError("modifier_apply poll failed")
            result = bpy.ops.object.modifier_apply(modifier=name)
            print(f"modifier_apply {obj.name} {name} -> {result}")
        applied = len(obj.modifiers) == 0
    except Exception as exc:
        print(f"modifier_apply fallback {obj.name}: {exc}")
        applied = False
    if applied:
        return
    depsgraph = bpy.context.evaluated_depsgraph_get()
    try:
        new_mesh = bpy.data.meshes.new_from_object(
            obj, preserve_all_data_layers=True, depsgraph=depsgraph
        )
    except TypeError:
        new_mesh = bpy.data.meshes.new_from_object(obj)
    old = obj.data
    old_name = old.name
    obj.modifiers.clear()
    obj.data = new_mesh
    new_mesh.name = old_name
    if old.users == 0:
        bpy.data.meshes.remove(old)
    if len(obj.modifiers) != 0:
        raise RuntimeError(f"modifiers still on {obj.name}")


def apply_scale(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    kwargs = {"location": False, "rotation": False, "scale": True}
    if bpy.ops.object.transform_apply.poll():
        result = bpy.ops.object.transform_apply(**kwargs)
        print(f"SCALE_APPLY {obj.name} {result} scale={tuple(obj.scale)}")
    else:
        sx, sy, sz = obj.scale
        if max(abs(sx - 1), abs(sy - 1), abs(sz - 1)) > 1e-6:
            raise RuntimeError(f"scale apply poll failed on {obj.name} scale={obj.scale}")
        print(f"SCALE_APPLY {obj.name} already unit scale; operator poll was false")
    obj.scale = (1.0, 1.0, 1.0)


def add_box(name, center, size, material, bevel=None, segments=3):
    bm = bmesh.new()
    op_bmesh(bmesh.ops.create_cube, bm, size=1.0)
    sx, sy, sz = size
    for vert in bm.verts:
        vert.co.x *= sx
        vert.co.y *= sy
        vert.co.z *= sz
    mesh = bake_mesh(bm, name + "Mesh")
    obj = new_object(name, mesh, center, material)
    if bevel:
        add_bevel(obj, bevel, segments)
    return obj


def add_frame_plate(name, z_center, material, hole):
    """Axis-aligned carbon plate centered on Z. hole is (full_x, full_y) or None."""
    if hole is None:
        return add_box(
            name,
            (0.0, 0.0, z_center),
            (PLATE_X, PLATE_Y, PLATE_T),
            material,
            bevel=0.00065,
            segments=4,
        )
    hx = PLATE_X * 0.5
    hy = PLATE_Y * 0.5
    ix = hole[0] * 0.5
    iy = hole[1] * 0.5
    z0 = -PLATE_T * 0.5
    z1 = PLATE_T * 0.5
    bm = bmesh.new()

    def ring(z, x, y):
        return [
            bm.verts.new((-x, -y, z)),
            bm.verts.new((x, -y, z)),
            bm.verts.new((x, y, z)),
            bm.verts.new((-x, y, z)),
        ]

    ob = ring(z0, hx, hy)
    ot = ring(z1, hx, hy)
    ib = ring(z0, ix, iy)
    it = ring(z1, ix, iy)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((ob[i], ob[j], ot[j], ot[i]))
        bm.faces.new((ib[j], ib[i], it[i], it[j]))
        bm.faces.new((ot[i], ot[j], it[j], it[i]))
        bm.faces.new((ob[i], ib[i], ib[j], ob[j]))
    mesh = bake_mesh(bm, name + "Mesh")
    obj = new_object(name, mesh, (0.0, 0.0, z_center), material)
    add_bevel(obj, 0.00055, 4)
    return obj


def add_arm(name, x, y, material):
    direction = Vector((x, y, 0.0)).normalized()
    perp = Vector((-direction.y, direction.x, 0.0))
    inner_w = 0.0084
    outer_w = 0.0072
    z0 = -ARM_T * 0.5
    z1 = ARM_T * 0.5
    radial = (ARM_INNER, ARM_OUTER)
    widths = (inner_w, outer_w)
    bm = bmesh.new()
    corners = []
    for rad, half_w in zip(radial, widths):
        center = direction * rad
        corners.append(center + perp * half_w)
        corners.append(center - perp * half_w)
    # corners: inner+, inner-, outer+, outer-  -- reorder to a loop
    c_in_p, c_in_n, c_out_p, c_out_n = corners
    loop = (c_in_p, c_out_p, c_out_n, c_in_n)
    bottom = [bm.verts.new((p.x, p.y, z0)) for p in loop]
    top = [bm.verts.new((p.x, p.y, z1)) for p in loop]
    bm.faces.new(bottom)
    bm.faces.new(list(reversed(top)))
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((bottom[i], bottom[j], top[j], top[i]))
    # Shift so the object origin is the arm midpoint and verts are local.
    mid_r = (ARM_INNER + ARM_OUTER) * 0.5
    mid = direction * mid_r
    mid.z = (ARM_BOTTOM + ARM_TOP) * 0.5
    for vert in bm.verts:
        vert.co.z += (ARM_BOTTOM + ARM_TOP) * 0.5
        vert.co.x -= mid.x
        vert.co.y -= mid.y
        vert.co.z -= mid.z
    mesh = bake_mesh(bm, name + "Mesh")
    obj = new_object(name, mesh, mid, material)
    add_bevel(obj, 0.00045, 3)
    return obj


def build_motor_mesh(name):
    """Local origin is the prop hub. The bell hangs below, toward -Z."""
    bm = bmesh.new()
    base_bottom = PAD_TOP
    base_top = PAD_TOP + 0.0062
    bell_bottom = PAD_TOP + 0.0048
    bell_top = PAD_TOP + 0.0185
    add_cylinder(
        bm,
        radius=0.0122,
        depth=base_top - base_bottom,
        z_center=((base_bottom + base_top) * 0.5) - PROP_Z,
        segments=48,
    )
    add_cylinder(
        bm,
        radius=0.0146,
        radius_top=0.0133,
        depth=bell_top - bell_bottom,
        z_center=((bell_bottom + bell_top) * 0.5) - PROP_Z,
        segments=56,
    )
    add_torus(
        bm,
        major=0.01415,
        minor=0.00165,
        z_center=(bell_bottom + 0.0011) - PROP_Z,
        major_segments=56,
        minor_segments=14,
    )
    add_torus(
        bm,
        major=0.01315,
        minor=0.00115,
        z_center=(bell_top - 0.0004) - PROP_Z,
        major_segments=48,
        minor_segments=12,
    )
    shaft_bottom = bell_top - 0.001
    shaft_top = PROP_Z + 0.0022
    add_cylinder(
        bm,
        radius=0.00175,
        depth=shaft_top - shaft_bottom,
        z_center=((shaft_bottom + shaft_top) * 0.5) - PROP_Z,
        segments=24,
    )
    return bake_mesh(bm, name)


def _profile():
    return (
        (0.50, 0.02),
        (0.32, 0.26),
        (0.10, 0.50),
        (-0.16, 0.48),
        (-0.38, 0.24),
        (-0.50, 0.04),
        (-0.34, -0.16),
        (-0.06, -0.30),
        (0.20, -0.18),
        (0.42, -0.05),
    )


def _add_blade(bm, yaw):
    profile = _profile()
    stations = 24
    rings = []
    cos_y = math.cos(yaw)
    sin_y = math.sin(yaw)
    for i in range(stations):
        t = i / (stations - 1)
        radius = 0.0042 + (0.0628 - 0.0042) * t
        chord = 0.0195 * (1.0 - t) + 0.0064 * t
        thick = 0.0025 * (1.0 - t) + 0.00042 * t
        pitch = math.radians(36.0 * (1.0 - t) + 8.0 * t)
        sweep = -0.0035 * t * t
        cp = math.cos(pitch)
        sp = math.sin(pitch)
        ring = []
        for cu, cv in profile:
            y = cu * chord + sweep
            z = cv * thick
            y2 = y * cp - z * sp
            z2 = y * sp + z * cp
            xw = radius * cos_y - y2 * sin_y
            yw = radius * sin_y + y2 * cos_y
            ring.append(bm.verts.new((xw, yw, z2)))
        rings.append(ring)
    count = len(profile)
    for i in range(stations - 1):
        for j in range(count):
            j2 = (j + 1) % count
            bm.faces.new((rings[i][j], rings[i][j2], rings[i + 1][j2], rings[i + 1][j]))
    for ring, outward in ((rings[0], -1.0), (rings[-1], 1.0)):
        cx = sum(v.co.x for v in ring) / len(ring)
        cy = sum(v.co.y for v in ring) / len(ring)
        cz = sum(v.co.z for v in ring) / len(ring)
        center = bm.verts.new((cx, cy, cz))
        # Push the cap center a hair so the fan has area even if the ring is flat.
        radial = Vector((cx, cy, 0.0))
        if radial.length > 1e-8:
            radial.normalize()
            center.co += radial * (0.0004 * outward)
        for j in range(count):
            j2 = (j + 1) % count
            if outward > 0:
                bm.faces.new((center, ring[j], ring[j2]))
            else:
                bm.faces.new((center, ring[j2], ring[j]))


def build_prop_mesh(name):
    """Hub at the local origin so the mesh spins on Z instead of orbiting."""
    bm = bmesh.new()
    add_cylinder(bm, radius=0.0068, depth=0.0044, z_center=0.0, segments=32)
    add_cylinder(
        bm,
        radius=0.0044,
        radius_top=0.0035,
        depth=0.0028,
        z_center=0.0033,
        segments=24,
    )
    hub_count = len(bm.verts)
    for k in range(3):
        _add_blade(bm, k * (2.0 * math.pi / 3.0))
    blade_verts = list(bm.verts)[hub_count:]
    max_r = max(math.hypot(v.co.x, v.co.y) for v in blade_verts)
    scale = 0.0635 / max_r
    for vert in blade_verts:
        vert.co.x *= scale
        vert.co.y *= scale
    mesh = bake_mesh(bm, name)
    radii = [math.hypot(v.co.x, v.co.y) for v in mesh.vertices]
    print(
        f"PROP_MESH {name} verts={len(mesh.vertices)} "
        f"max_r={max(radii):.5f} min_r={min(radii):.5f}"
    )
    if max(radii) > 0.0645 or max(radii) < 0.062:
        raise RuntimeError(f"{name} radius {max(radii)} is not a 5-inch prop")
    return mesh


def build_tube_y(name, center, length, radius, wall, segments, material):
    """Open tube along Y. center is the object origin; the bore stays hollow."""
    bm = bmesh.new()
    y0 = -length * 0.5
    y1 = length * 0.5
    cx, cy, cz = 0.0, 0.0, 0.0
    rings = []
    for y in (y0, y1):
        outer = []
        inner = []
        for i in range(segments):
            ang = 2.0 * math.pi * i / segments
            ca = math.cos(ang)
            sa = math.sin(ang)
            outer.append(bm.verts.new((cx + radius * ca, y, cz + radius * sa)))
            inner.append(
                bm.verts.new((cx + (radius - wall) * ca, y, cz + (radius - wall) * sa))
            )
        rings.append((outer, inner))
    (o0, i0), (o1, i1) = rings
    for i in range(segments):
        j = (i + 1) % segments
        bm.faces.new((o0[i], o0[j], o1[j], o1[i]))
        bm.faces.new((i0[j], i0[i], i1[i], i1[j]))
        bm.faces.new((o1[i], i1[i], i1[j], o1[j]))
        bm.faces.new((o0[j], i0[j], i0[i], o0[i]))
    mesh = bake_mesh(bm, name + "Mesh")
    return new_object(name, mesh, center, material)


def add_oriented_box(name, start, end, width, thickness, material, bevel=None):
    start = Vector(start)
    end = Vector(end)
    mid = (start + end) * 0.5
    axis = end - start
    length = axis.length
    axis_n = axis.normalized()
    ref = Vector((0.0, 0.0, 1.0))
    if abs(axis_n.z) > 0.92:
        ref = Vector((0.0, 1.0, 0.0))
    side = axis_n.cross(ref).normalized()
    up = side.cross(axis_n).normalized()
    bm = bmesh.new()
    op_bmesh(bmesh.ops.create_cube, bm, size=1.0)
    mat = Matrix(
        (
            (side.x * width, axis_n.x * length, up.x * thickness, 0.0),
            (side.y * width, axis_n.y * length, up.y * thickness, 0.0),
            (side.z * width, axis_n.z * length, up.z * thickness, 0.0),
            (0.0, 0.0, 0.0, 1.0),
        )
    )
    bmesh.ops.transform(bm, matrix=mat, verts=list(bm.verts))
    mesh = bake_mesh(bm, name + "Mesh")
    obj = new_object(name, mesh, mid, material)
    if bevel:
        add_bevel(obj, bevel, 2)
    return obj


def cylinder_object(name, location, radius, depth, material, segments=48, axis="Z"):
    bm = bmesh.new()
    add_cylinder(bm, radius=radius, depth=depth, z_center=0.0, segments=segments)
    if axis == "Y":
        rot = Matrix.Rotation(math.pi * 0.5, 4, "X")
        bmesh.ops.transform(bm, matrix=rot, verts=list(bm.verts))
    mesh = bake_mesh(bm, name + "Mesh")
    return new_object(name, mesh, location, material)


def cylinder_between(name, p0, p1, radius, material, segments=18):
    p0 = Vector(p0)
    p1 = Vector(p1)
    mid = (p0 + p1) * 0.5
    axis = p1 - p0
    length = axis.length
    bm = bmesh.new()
    add_cylinder(bm, radius=radius, depth=length, z_center=0.0, segments=segments)
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(axis.normalized())
    bmesh.ops.transform(bm, matrix=quat.to_matrix().to_4x4(), verts=list(bm.verts))
    mesh = bake_mesh(bm, name + "Mesh")
    return new_object(name, mesh, mid, material)


def parent_keep(obj, root):
    loc = obj.matrix_world.to_translation().copy()
    rot = obj.rotation_euler.copy()
    obj.parent = root
    obj.matrix_parent_inverse = Matrix.Identity(4)
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = (1.0, 1.0, 1.0)


def world_aabb(obj):
    xs, ys, zs = [], [], []
    for corner in obj.bound_box:
        world = obj.matrix_world @ Vector(corner)
        xs.append(world.x)
        ys.append(world.y)
        zs.append(world.z)
    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def aabb_contains(aabb, point):
    return (
        aabb[0] <= point.x <= aabb[1]
        and aabb[2] <= point.y <= aabb[3]
        and aabb[4] <= point.z <= aabb[5]
    )


def assert_camera_clear(objects):
    bpy.context.view_layer.update()
    blocked = []
    closest = None
    for obj in objects:
        if obj.type != "MESH":
            continue
        aabb = world_aabb(obj)
        if aabb_contains(aabb, CAMERA_POINT):
            blocked.append(obj.name)
        for vert in obj.data.vertices:
            dist = ((obj.matrix_world @ vert.co) - CAMERA_POINT).length
            if closest is None or dist < closest[0]:
                closest = (dist, obj.name)
    print(
        "CAMERA_CLEAR",
        f"point={tuple(CAMERA_POINT)}",
        f"closest={closest[0]:.4f} ({closest[1]})",
        f"aabb_hits={blocked}",
    )
    if blocked:
        raise RuntimeError(f"camera point is inside {blocked}")
    if closest[0] < 0.006:
        raise RuntimeError(f"camera point is only {closest[0]:.4f} m from {closest[1]}")


def assert_props():
    bpy.context.view_layer.update()
    for name, _prop, x, y in MOTORS:
        obj = bpy.data.objects["Prop" + name]
        if obj.name != "Prop" + name or obj.data.name != obj.name:
            raise RuntimeError(f"prop name mismatch {obj.name} mesh={obj.data.name}")
        loc = obj.matrix_world.to_translation()
        horiz = math.hypot(loc.x, loc.y)
        rot = obj.rotation_euler
        quat = obj.matrix_world.to_quaternion()
        radii = [math.hypot(v.co.x, v.co.y) for v in obj.data.vertices]
        cx = sum(v.co.x for v in obj.data.vertices) / len(obj.data.vertices)
        cy = sum(v.co.y for v in obj.data.vertices) / len(obj.data.vertices)
        print(
            f"PROP {obj.name} world=({loc.x:.6f}, {loc.y:.6f}, {loc.z:.6f}) "
            f"horiz={horiz:.6f} rot=({rot.x:.6f}, {rot.y:.6f}, {rot.z:.6f}) "
            f"mesh={obj.data.name} local_max_r={max(radii):.5f} "
            f"centroid=({cx:.6f}, {cy:.6f}) quat_w={quat.w:.6f}"
        )
        if abs(horiz - 0.11) > 1e-5:
            raise RuntimeError(f"{obj.name} horizontal distance {horiz}")
        if abs(loc.x - x) > 1e-5 or abs(loc.y - y) > 1e-5:
            raise RuntimeError(f"{obj.name} location {loc} expected {(x, y)}")
        if max(abs(rot.x), abs(rot.y), abs(rot.z)) > 1e-6:
            raise RuntimeError(f"{obj.name} rotation {rot}")
        if abs(quat.w) < 0.999999:
            raise RuntimeError(f"{obj.name} world rotation {quat}")
        if max(radii) > 0.07:
            raise RuntimeError(f"{obj.name} vertices are not local to the hub")
        if abs(cx) > 1e-4 or abs(cy) > 1e-4:
            raise RuntimeError(f"{obj.name} centroid is off the shaft")


def ensure_gltf_op():
    if hasattr(bpy.ops.export_scene, "gltf"):
        return bpy.ops.export_scene.gltf
    import addon_utils

    print("enabling io_scene_gltf2")
    addon_utils.enable("io_scene_gltf2")
    if not hasattr(bpy.ops.export_scene, "gltf"):
        raise RuntimeError("export_scene.gltf missing after enabling io_scene_gltf2")
    return bpy.ops.export_scene.gltf


def export_glb():
    os.makedirs(OUT_DIR, exist_ok=True)
    op = ensure_gltf_op()
    idents = [p.identifier for p in op.get_rna_type().properties]
    print("GLTF_OPERATOR_RNA_BEGIN")
    for ident in idents:
        print("GLTF_RNA", ident)
    print("GLTF_OPERATOR_RNA_END")
    wanted = {
        "filepath": OUT_GLB,
        "export_format": "GLB",
        "export_apply": True,
        "export_yup": True,
        "export_cameras": False,
        "export_lights": False,
        "export_draco_mesh_compression_enable": False,
        "check_existing": False,
    }
    kwargs = {}
    for key, value in wanted.items():
        if key in idents:
            kwargs[key] = value
        else:
            print("GLTF_SKIP_MISSING", key)
    if "filepath" not in kwargs or "export_format" not in kwargs:
        raise RuntimeError(f"gltf operator missing filepath/format: {idents}")
    while True:
        print("GLTF_EXPORT_KWARGS", kwargs)
        try:
            result = op(**kwargs)
            print("GLTF_EXPORT_RESULT", result)
            return kwargs
        except TypeError as exc:
            message = str(exc)
            print("GLTF_EXPORT_TYPEERROR", message)
            dropped = None
            for key in list(kwargs):
                if key in ("filepath", "export_format"):
                    continue
                if key in message:
                    kwargs.pop(key)
                    dropped = key
                    break
            if dropped is None:
                optional = [k for k in kwargs if k not in ("filepath", "export_format")]
                if not optional:
                    raise
                kwargs.pop(optional[-1])


def subdivide_everything():
    print("FILE_SMALL adding applied subdivision")
    for obj in list(CREATED):
        if obj.type != "MESH":
            continue
        mod = obj.modifiers.new("Subsurf", "SUBSURF")
        mod.levels = 1
        mod.render_levels = 1
        apply_modifiers(obj)
        obj.data.shade_smooth()
    for name in PROP_NAMES:
        bpy.data.objects[name].data.name = name


def verify_file():
    size = os.path.getsize(OUT_GLB)
    data = open(OUT_GLB, "rb").read()
    text = data.decode("latin1")
    found = {name: (name in text) for name in PROP_NAMES}
    emissive = "KHR_materials_emissive_strength" in text
    print("GLB_BYTES", size)
    print("GLB_NAMES", found)
    print("GLB_EMISSIVE_EXT", emissive)
    return size, found, emissive


def write_meta():
    payload = {"propAxis": "y", "propNames": ["PropFR", "PropRR", "PropRL", "PropFL"]}
    text = json.dumps(payload, separators=(",", ":")) + "\n"
    with open(OUT_META, "w", encoding="utf-8") as handle:
        handle.write(text)


def build():
    clear_scene()
    set_units()

    carbon = make_material("Carbon", (0.08, 0.08, 0.085), 0.45, 0.40)
    motor_mat = make_material("MotorMetal", (0.55, 0.56, 0.58), 0.60, 0.35)
    prop_mat = make_material("PropPlastic", (0.08, 0.08, 0.085), 0.0, 0.55)
    battery_mat = make_material("BatteryPack", (0.11, 0.11, 0.12), 0.0, 0.85)
    yellow = make_material("Yellow", (0.88, 0.70, 0.08), 0.0, 0.45)
    strap = make_material("Strap", (0.10, 0.10, 0.105), 0.0, 0.92)
    alu = make_material("Aluminum", (0.72, 0.73, 0.75), 0.85, 0.28)
    fc_mat = make_material("FlightController", (0.08, 0.28, 0.12), 0.08, 0.55)
    cam_mat = make_material("CameraBody", (0.09, 0.09, 0.095), 0.05, 0.60)
    lens_mat = make_material("Lens", (0.08, 0.10, 0.12), 0.20, 0.12)
    antenna_mat = make_material("Antenna", (0.08, 0.08, 0.085), 0.15, 0.48)
    led_white = make_material(
        "LedWhite",
        (0.78, 0.78, 0.74),
        0.0,
        0.35,
        emission=(1.0, 1.0, 0.95),
        emission_strength=8.0,
    )
    led_green = make_material(
        "LedGreen",
        (0.08, 0.34, 0.10),
        0.0,
        0.40,
        emission=(0.20, 1.0, 0.28),
        emission_strength=8.0,
    )

    add_frame_plate("BottomPlate", BOTTOM_Z, carbon, hole=None)
    add_frame_plate("TopPlate", TOP_Z, carbon, hole=(0.020, 0.044))

    for key, _prop, x, y in MOTORS:
        add_arm(f"Arm{key}", x, y, carbon)
        cylinder_object(
            f"Pad{key}",
            (x, y, PAD_Z),
            radius=0.0155,
            depth=PAD_T,
            material=carbon,
            segments=40,
        )
        motor_mesh = build_motor_mesh(f"Motor{key}Mesh")
        new_object(f"Motor{key}", motor_mesh, (x, y, PROP_Z), motor_mat)

    prop_proto = build_prop_mesh("PropProto")
    if prop_proto.materials:
        prop_proto.materials[0] = prop_mat
    else:
        prop_proto.materials.append(prop_mat)
    for _key, prop_name, x, y in MOTORS:
        mesh = prop_proto.copy()
        mesh.name = prop_name
        obj = new_object(prop_name, mesh, (x, y, PROP_Z), prop_mat)
        obj.data.name = prop_name
        if obj.name != prop_name:
            raise RuntimeError(f"Blender renamed {prop_name} to {obj.name}")
    bpy.data.meshes.remove(prop_proto)

    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            px = 0.016 * sx
            py = 0.032 * sy
            cylinder_object(
                f"Standoff_{int(sx)}{int(sy)}",
                (px, py, 0.0),
                radius=0.00235,
                depth=GAP + 0.0006,
                material=alu,
                segments=20,
            )
            cylinder_object(
                f"Screw_{int(sx)}{int(sy)}",
                (px, py, TOP_TOP + 0.0007),
                radius=0.00255,
                depth=0.0013,
                material=alu,
                segments=16,
            )

    add_box(
        "FlightController",
        (0.0, 0.0, 0.0),
        (0.018, 0.036, 0.0016),
        fc_mat,
        bevel=0.00025,
        segments=2,
    )

    bat_center = (0.0, -0.008, TOP_TOP + 0.018)
    bat_size = (0.034, 0.068, 0.036)
    add_box("Battery", bat_center, bat_size, battery_mat, bevel=0.0013, segments=3)
    stripe_y = 0.011
    proud = 0.00045
    add_box(
        "StripeTop",
        (bat_center[0], bat_center[1], bat_center[2] + bat_size[2] * 0.5 + proud),
        (bat_size[0] + 0.0006, stripe_y, 0.0008),
        yellow,
    )
    add_box(
        "StripeBottom",
        (bat_center[0], bat_center[1], bat_center[2] - bat_size[2] * 0.5 - proud),
        (bat_size[0] + 0.0006, stripe_y, 0.0008),
        yellow,
    )
    add_box(
        "StripeLeft",
        (bat_center[0] - bat_size[0] * 0.5 - proud, bat_center[1], bat_center[2]),
        (0.0008, stripe_y, bat_size[2] + 0.0006),
        yellow,
    )
    add_box(
        "StripeRight",
        (bat_center[0] + bat_size[0] * 0.5 + proud, bat_center[1], bat_center[2]),
        (0.0008, stripe_y, bat_size[2] + 0.0006),
        yellow,
    )
    add_box(
        "BatteryStrap",
        (0.0, -0.020, bat_center[2] + bat_size[2] * 0.5 + 0.0011),
        (bat_size[0] + 0.0012, 0.010, 0.0016),
        strap,
    )
    add_box(
        "XT60",
        (0.0, bat_center[1] - bat_size[1] * 0.5 - 0.0042, bat_center[2] - 0.004),
        (0.009, 0.010, 0.008),
        yellow,
        bevel=0.0004,
        segments=2,
    )

    # Open-front nano cam cage. The cage frames the lens; nothing solid
    # covers (0, 0.08, 0.04), and there is no front wall.
    add_box(
        "CageSideL",
        (-0.017, 0.078, 0.040),
        (0.0024, 0.052, 0.032),
        carbon,
        bevel=0.0003,
        segments=2,
    )
    add_box(
        "CageSideR",
        (0.017, 0.078, 0.040),
        (0.0024, 0.052, 0.032),
        carbon,
        bevel=0.0003,
        segments=2,
    )
    add_box(
        "CageTop",
        (0.0, 0.062, 0.0562),
        (0.0316, 0.024, 0.0022),
        carbon,
        bevel=0.00028,
        segments=2,
    )
    add_box(
        "CageBottom",
        (0.0, 0.062, 0.0236),
        (0.0316, 0.024, 0.0022),
        carbon,
        bevel=0.00028,
        segments=2,
    )
    add_box(
        "CageRear",
        (0.0, 0.0512, 0.040),
        (0.0316, 0.0022, 0.030),
        carbon,
        bevel=0.00028,
        segments=2,
    )
    add_box(
        "CamBody",
        (0.0, 0.060, 0.040),
        (0.014, 0.012, 0.014),
        cam_mat,
        bevel=0.00045,
        segments=2,
    )
    build_tube_y(
        "CamBarrel",
        (0.0, 0.0645, 0.040),
        length=0.007,
        radius=0.0052,
        wall=0.00115,
        segments=28,
        material=cam_mat,
    )
    cylinder_object(
        "CamLens",
        (0.0, 0.0635, 0.040),
        radius=0.0038,
        depth=0.0007,
        material=lens_mat,
        segments=28,
        axis="Y",
    )
    add_oriented_box(
        "CageStrutL",
        (-0.013, 0.040, 0.011),
        (-0.016, 0.056, 0.024),
        0.004,
        0.0018,
        carbon,
        bevel=0.00025,
    )
    add_oriented_box(
        "CageStrutR",
        (0.013, 0.040, 0.011),
        (0.016, 0.056, 0.024),
        0.004,
        0.0018,
        carbon,
        bevel=0.00025,
    )

    cylinder_object(
        "AntennaBase",
        (0.0, -0.058, 0.016),
        radius=0.0034,
        depth=0.008,
        material=alu,
        segments=24,
    )
    cylinder_between(
        "AntennaWhip",
        (0.0, -0.058, 0.020),
        (0.0, -0.078, 0.062),
        0.00125,
        antenna_mat,
        segments=16,
    )

    for key, sx, sy, mat in (
        ("FL", -0.015, 0.0435, led_white),
        ("FR", 0.015, 0.0435, led_white),
        ("RL", -0.015, -0.0435, led_green),
        ("RR", 0.015, -0.0435, led_green),
    ):
        bm = bmesh.new()
        add_sphere(bm, 0.00225, segments_u=20, segments_v=14)
        mesh = bake_mesh(bm, f"Led{key}Mesh")
        new_object(f"Led{key}", mesh, (sx, sy, TOP_TOP + 0.0024), mat)

    meshes = [obj for obj in CREATED if obj.type == "MESH"]
    for obj in meshes:
        apply_scale(obj)
        obj.data.shade_smooth()
        if max(abs(s - 1.0) for s in obj.scale) > 1e-6:
            raise RuntimeError(f"scale remains on {obj.name}: {obj.scale}")

    for name in PROP_NAMES:
        bpy.data.objects[name].data.name = name
        bpy.data.objects[name].rotation_euler = (0.0, 0.0, 0.0)

    bpy.context.view_layer.update()
    root = bpy.data.objects.new("Drone", None)
    root.empty_display_type = "PLAIN_AXES"
    root.empty_display_size = 0.04
    root.location = (0.0, 0.0, 0.0)
    bpy.context.scene.collection.objects.link(root)
    for obj in meshes:
        parent_keep(obj, root)

    assert_props()
    assert_camera_clear(meshes)

    total_verts = sum(len(obj.data.vertices) for obj in meshes)
    print("TOTAL_VERTS", total_verts)
    print("OBJECT_COUNT", len(meshes))

    kwargs = export_glb()
    size, found, emissive = verify_file()
    if size < 50000:
        subdivide_everything()
        for name in PROP_NAMES:
            obj = bpy.data.objects[name]
            obj.rotation_euler = (0.0, 0.0, 0.0)
        assert_props()
        kwargs = export_glb()
        size, found, emissive = verify_file()
    if size < 50000:
        raise RuntimeError(f"glb still too small: {size}")
    if not all(found.values()):
        raise RuntimeError(f"prop names missing from glb: {found}")
    if not emissive:
        raise RuntimeError("KHR_materials_emissive_strength missing from glb")
    write_meta()
    print("EXPORT_KWARGS_FINAL", kwargs)
    print("DONE", size)


def main():
    try:
        print("BLENDER", bpy.app.version_string)
        build()
    except Exception:
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
