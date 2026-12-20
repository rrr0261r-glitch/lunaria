"""Render one Blender preview to visually check guardian/outfit fit."""
import bpy, os, sys
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
if len(args) != 3:
    raise RuntimeError("Expected base GLB, outfit GLB, output PNG")
base_path, outfit_path, output_path = args
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=base_path)
body_objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH" and obj.name == "Mesh_0"]
bpy.ops.import_scene.gltf(filepath=outfit_path)
print("PREVIEW_OBJECTS", [(obj.name, obj.type, obj.hide_render) for obj in bpy.context.scene.objects])
outfit_name = os.path.basename(outfit_path).replace("guardian-", "").replace(".glb", "").replace("-", "_")
for obj in bpy.context.scene.objects:
    keep = obj.name == "Mesh_0" or obj.name == outfit_name
    if obj.type == "MESH" and not keep:
        obj.hide_render = True

world = bpy.data.worlds.new("Soft studio")
bpy.context.scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.74, 0.79, 0.74, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.25

def area(name, loc, power, color, size, target=(0, 0, 0.5)):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.color = color
    data.shape = "DISK"
    data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()

area("warm key", (-2.0, -2.8, 2.2), 95, (1.0, 0.83, 0.64), 2.2)
area("soft fill", (2.5, -1.2, 1.2), 42, (0.70, 0.82, 1.0), 2.7)
area("rim", (0.4, 2.0, 1.8), 110, (1.0, 0.88, 0.66), 1.5)

floor_mat = bpy.data.materials.new("warm studio floor")
floor_mat.diffuse_color = (0.76, 0.73, 0.65, 1)
floor_mat.use_nodes = True
floor_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = floor_mat.diffuse_color
floor_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.015))
floor = bpy.context.object
floor.name = "preview floor"
floor.data.materials.append(floor_mat)

camera_data = bpy.data.cameras.new("Outfit preview camera")
camera = bpy.data.objects.new("Outfit preview camera", camera_data)
bpy.context.collection.objects.link(camera)
camera.location = (1.45, 2.9, 0.72) if ("backpack" in os.path.basename(outfit_path) or "rear" in os.path.basename(output_path)) else (1.45, -2.9, 0.72)
target = Vector((0, 0, 0.50))
camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
camera_data.lens = 54
scene = bpy.context.scene
scene.camera = camera
scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 12
scene.render.resolution_x = 420
scene.render.resolution_y = 512
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = output_path
scene.camera.data.dof.use_dof = False
scene.render.film_transparent = False
bpy.ops.render.render(write_still=True)
