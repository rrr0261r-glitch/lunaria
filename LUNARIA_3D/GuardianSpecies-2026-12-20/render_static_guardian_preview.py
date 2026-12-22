"""Render a neutral studio preview of a static Guardian GLB in Blender."""
import bpy
import os
import sys
from mathutils import Vector


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    if len(args) != 2:
        raise RuntimeError("Expected model.glb preview.png")
    model_path, output_path = args
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=model_path)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError("No mesh objects imported")
    points = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    low = Vector(tuple(min(p[i] for p in points) for i in range(3)))
    high = Vector(tuple(max(p[i] for p in points) for i in range(3)))
    center = (low + high) * 0.5
    span = high - low

    world = bpy.data.worlds.new("LUNARIA neutral preview")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.72, 0.76, 0.78, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.45
    bpy.context.scene.world = world

    def area(name, location, energy, color, size):
        data = bpy.data.lights.new(name, "AREA")
        data.energy = energy
        data.color = color
        data.shape = "DISK"
        data.size = size
        obj = bpy.data.objects.new(name, data)
        bpy.context.collection.objects.link(obj)
        obj.location = location
        obj.rotation_euler = (center - obj.location).to_track_quat("-Z", "Y").to_euler()

    area("warm key", (center.x - 2, center.y - 3, center.z + 2.2), 500, (1, 0.83, 0.68), 2.4)
    area("soft fill", (center.x + 2.6, center.y - 1.4, center.z + 0.8), 260, (0.72, 0.84, 1), 3.0)
    area("rim", (center.x + 0.5, center.y + 2.2, center.z + 1.8), 620, (1, 0.9, 0.74), 1.6)

    floor_mat = bpy.data.materials.new("warm ivory preview floor")
    floor_mat.diffuse_color = (0.76, 0.72, 0.64, 1)
    floor_mat.use_nodes = True
    floor_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = floor_mat.diffuse_color
    floor_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    bpy.ops.mesh.primitive_plane_add(size=200, location=(center.x, center.y, low.z - 0.005))
    bpy.context.object.name = "preview floor"
    bpy.context.object.data.materials.append(floor_mat)

    cam_data = bpy.data.cameras.new("Guardian preview camera")
    camera = bpy.data.objects.new("Guardian preview camera", cam_data)
    bpy.context.collection.objects.link(camera)
    target = Vector((center.x, center.y, low.z + span.z * 0.52))
    camera.location = (center.x + span.x * 2.7, center.y - span.x * 4.7, center.z + span.z * 0.08)
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = max(span.x, span.z) * 1.48
    bpy.context.scene.camera = camera

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 24
    scene.render.resolution_x = 768
    scene.render.resolution_y = 1024
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.render.filepath = os.path.abspath(output_path)
    bpy.ops.render.render(write_still=True)
    print("LUNARIA_STATIC_PREVIEW=" + os.path.abspath(output_path))


if __name__ == "__main__":
    main()
