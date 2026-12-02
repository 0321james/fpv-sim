"""Export a flyable Kowloon Walled City glTF.

The source blend stores one panel and arrays it across every bay and floor.
Applying those modifiers one object at a time made a 600 MB glTF. This pass
realizes the arrays, joins meshes that share a material, and Draco-compresses
the result.

Window frames are left out. The openings are already boolean-cut into the
walls, and the frames alone were 3.7 million vertices. Cutters, cameras, and
lights are left out too.
"""

import bpy

OUT = "/Users/james/Downloads/fpv-sim/public/models/kwc.glb"
SKIP = {"03_Window_Cutouts", "06_Fenestration", "08_Cameras_Lights"}


def collection_names(obj):
    return {coll.name for coll in obj.users_collection}


for coll in bpy.data.collections:
    if coll.name in SKIP:
        coll.hide_render = True
        coll.hide_viewport = True

sources = []
for obj in list(bpy.data.objects):
    if obj.type != "MESH":
        continue
    if collection_names(obj) & SKIP:
        obj.hide_render = True
        continue
    sources.append(obj)

if not sources:
    raise SystemExit("no city meshes to export")

print("[kwc] realizing", len(sources), "meshes")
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

print("[kwc] materials", len(groups))
joined = []
for mat, members in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    for obj in members:
        if obj.name not in bpy.data.objects:
            continue
        obj.select_set(True)
    active = bpy.context.view_layer.objects.active
    selected = [obj for obj in bpy.context.view_layer.objects if obj.select_get()]
    if not selected:
        continue
    bpy.context.view_layer.objects.active = selected[0]
    if len(selected) > 1:
        bpy.ops.object.join()
    root = bpy.context.view_layer.objects.active
    root.name = "KWC_" + mat.replace(" ", "_")
    verts = len(root.data.vertices)
    print("[kwc] joined", root.name, verts)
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
used = {key: value for key, value in kwargs.items() if key in allowed}
print("[kwc] gltf kwargs", sorted(used))
op(**used)
print("[kwc] wrote", OUT)
