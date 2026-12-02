"""Export one site blend to a Draco glTF.

Skips boolean cutters, cameras, lights, and any mesh wider than 100 m
(the resort lawn would otherwise carpet the whole map). Procedural color
graphs are flattened to the material's diffuse color so the glTF is not white.
"""

import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = argv[0]
SKIP_PARTS = ("Cutout", "Camera", "Light")


def skip_collection(name):
    return any(part in name for part in SKIP_PARTS)


def world_span(obj):
    corners = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    xs = [corner.x for corner in corners]
    ys = [corner.y for corner in corners]
    return max(xs) - min(xs), max(ys) - min(ys)


def flatten_colors():
    for mat in bpy.data.materials:
        if not mat.use_nodes or mat.node_tree is None:
            continue
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf is None:
            continue
        base = bsdf.inputs.get("Base Color")
        if base is None or not base.is_linked:
            continue
        color = getattr(mat, "diffuse_color", None)
        if color is not None:
            base.default_value = (color[0], color[1], color[2], 1.0)
        for link in list(base.links):
            mat.node_tree.links.remove(link)


flatten_colors()

for coll in bpy.data.collections:
    if skip_collection(coll.name):
        coll.hide_render = True
        coll.hide_viewport = True

sources = []
for obj in list(bpy.data.objects):
    if obj.type != "MESH":
        continue
    names = {coll.name for coll in obj.users_collection}
    if any(skip_collection(name) for name in names):
        obj.hide_render = True
        continue
    span_x, span_y = world_span(obj)
    if span_x > 200.0 or span_y > 200.0:
        print("[site] skip huge", obj.name, round(span_x, 1), round(span_y, 1))
        obj.hide_render = True
        continue
    sources.append(obj)

if not sources:
    raise SystemExit("no meshes to export")

print("[site] realizing", len(sources), "meshes ->", OUT)
for obj in sources:
    obj.hide_set(False)
    obj.hide_viewport = False
    obj.select_set(True)
bpy.context.view_layer.objects.active = sources[0]
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
bpy.ops.object.convert(target="MESH")

groups = {}
for obj in sources:
    if obj.name not in bpy.data.objects:
        continue
    mat = obj.active_material.name if obj.active_material else "None"
    groups.setdefault(mat, []).append(obj)

joined = []
for mat, members in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    for obj in members:
        if obj.name in bpy.data.objects:
            obj.select_set(True)
    selected = [obj for obj in bpy.context.view_layer.objects if obj.select_get()]
    if not selected:
        continue
    bpy.context.view_layer.objects.active = selected[0]
    if len(selected) > 1:
        bpy.ops.object.join()
    root = bpy.context.view_layer.objects.active
    root.name = "SITE_" + mat.replace(" ", "_")
    print("[site] joined", root.name, len(root.data.vertices))
    joined.append(root)

bpy.ops.object.select_all(action="DESELECT")
for obj in joined:
    obj.select_set(True)
bpy.context.view_layer.objects.active = joined[0]

op = bpy.ops.export_scene.gltf
allowed = set(op.get_rna_type().properties.keys())
kwargs = {
    "filepath": OUT,
    "export_format": "GLB",
    "use_selection": True,
    "export_apply": False,
    "export_yup": True,
    "export_cameras": False,
    "export_lights": False,
    "export_animations": False,
    "export_skins": False,
    "export_morph": False,
    "export_extras": False,
    "export_draco_mesh_compression_enable": True,
    "export_draco_mesh_compression_level": 7,
    "export_draco_position_quantization": 14,
    "export_draco_normal_quantization": 10,
    "export_draco_texcoord_quantization": 12,
}
op(**{key: value for key, value in kwargs.items() if key in allowed})
print("[site] wrote", OUT)
