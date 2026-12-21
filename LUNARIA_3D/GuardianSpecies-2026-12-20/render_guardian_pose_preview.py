"""Render a local pose preview from a GLB in Blender (input is read-only)."""
import bpy
import math
import os
import sys
from mathutils import Vector


def args_after_double_dash():
    if "--" not in sys.argv:
        raise RuntimeError("Expected GLB pose-name output.png after --")
    return sys.argv[sys.argv.index("--") + 1:]


def main():
    args = args_after_double_dash()
    if len(args) != 3:
        raise RuntimeError("Expected GLB pose-name output.png")
    glb_path, pose_name, output_path = args
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    armature = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    poses = {
        "bind": {},
        "knee58": {"shin.L": (0, 58)},
        "elbow45": {"lower_arm.L": (0, 45)},
        "combined": {"lower_arm.L": (0, 45), "lower_arm.R": (0, 45),
                     "shin.L": (0, 45), "shin.R": (0, 45)},
        "ear25": {"ear.L": (0, 25)},
    }
    if pose_name not in poses:
        raise RuntimeError(f"Unknown pose: {pose_name}")
    for pb in armature.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
    for name, (axis, degrees) in poses[pose_name].items():
        euler = [0.0, 0.0, 0.0]
        euler[axis] = math.radians(degrees)
        armature.pose.bones[name].rotation_euler = euler
    bpy.context.view_layer.update()
    points = []
    for obj in meshes:
        for corner in obj.bound_box:
            points.append(obj.matrix_world @ Vector(corner))
    low = Vector(tuple(min(p[i] for p in points) for i in range(3)))
    high = Vector(tuple(max(p[i] for p in points) for i in range(3)))
    center = (low + high) * 0.5
    size = high - low
    bpy.ops.object.camera_add(location=(center.x + max(size.x, size.z) * 2.8,
                                        center.y - max(size.y, size.z) * 3.8,
                                        center.z + max(size.x, size.z) * 0.25))
    camera = bpy.context.object
    direction = center - camera.location
    camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = max(size.x, size.z) * 1.45
    bpy.context.scene.camera = camera
    bpy.ops.object.light_add(type="AREA", location=(center.x + size.x, center.y - size.y, center.z + size.z * 1.4))
    light = bpy.context.object
    light.data.energy = 500
    light.data.shape = "DISK"
    light.data.size = max(size.x, size.z) * 1.8
    light.rotation_euler = (center - light.location).to_track_quat("-Z", "Y").to_euler()
    bpy.ops.object.light_add(type="AREA", location=(center.x - size.x, center.y + size.y, center.z + size.z * 0.6))
    fill = bpy.context.object
    fill.data.energy = 180
    fill.data.size = max(size.x, size.z) * 2.0
    fill.rotation_euler = (center - fill.location).to_track_quat("-Z", "Y").to_euler()
    world = bpy.data.worlds.new("LUNARIA QA World")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.24, 0.27, 0.31, 1.0)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    bpy.context.scene.world = world
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    scene.render.filepath = os.path.abspath(output_path)
    scene.camera.data.lens = 50
    bpy.ops.render.render(write_still=True)
    print("LUNARIA_POSE_RENDER=" + os.path.abspath(output_path))


if __name__ == "__main__":
    main()
