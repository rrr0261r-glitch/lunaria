"""Add a shared biped base rig to one normalized guardian GLB using Blender."""
import bpy
import json
import os
import sys
import numpy as np
from mathutils import Vector


def args_after_double_dash():
    args = sys.argv
    return args[args.index("--") + 1:] if "--" in args else []


def main():
    args = args_after_double_dash()
    if len(args) != 3:
        raise RuntimeError("Expected input GLB, output GLB, report JSON")
    input_path, output_path, report_path = args
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=input_path)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if len(meshes) != 1:
        raise RuntimeError("Expected one unified guardian mesh")
    mesh = meshes[0]
    bounds_min = Vector((float("inf"),) * 3)
    bounds_max = Vector((float("-inf"),) * 3)
    for corner in mesh.bound_box:
        point = mesh.matrix_world @ Vector(corner)
        for axis in range(3):
            bounds_min[axis] = min(bounds_min[axis], point[axis])
            bounds_max[axis] = max(bounds_max[axis], point[axis])
    width = bounds_max.x - bounds_min.x
    height = bounds_max.z - bounds_min.z
    center_x = (bounds_min.x + bounds_max.x) * 0.5
    center_y = (bounds_min.y + bounds_max.y) * 0.5
    floor_z = bounds_min.z
    # Shared bone names are intentional: future clothes for each species can
    # use this stable contract while their garment meshes remain species-fit.
    rig_data = bpy.data.armatures.new("LUNARIA_Guardian_BaseRig")
    rig = bpy.data.objects.new("LUNARIA_Guardian_BaseRig", rig_data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    bones = {}
    segments = {}

    def add(name, head, tail, parent=None, connected=False):
        bone = rig_data.edit_bones.new(name)
        bone.head = (center_x + head[0] * width, center_y + head[1] * width, floor_z + head[2] * height)
        bone.tail = (center_x + tail[0] * width, center_y + tail[1] * width, floor_z + tail[2] * height)
        if (Vector(bone.tail) - Vector(bone.head)).length < 0.015 * height:
            bone.tail.z += 0.02 * height
        if parent:
            bone.parent = bones[parent]
            bone.use_connect = connected
        bones[name] = bone
        segments[name] = (Vector(bone.head), Vector(bone.tail))

    add("root", (0, 0, 0.02), (0, 0, 0.38))
    add("spine", (0, 0, 0.36), (0, 0, 0.51), "root")
    add("chest", (0, 0, 0.50), (0, 0, 0.62), "spine")
    add("neck", (0, 0, 0.61), (0, 0, 0.69), "chest")
    add("head", (0, 0, 0.67), (0, 0, 0.82), "neck")
    for side, sign in (("L", -1), ("R", 1)):
        add("clavicle." + side, (sign * 0.07, 0, 0.59), (sign * 0.14, 0, 0.58), "chest")
        add("upper_arm." + side, (sign * 0.13, 0, 0.58), (sign * 0.25, 0, 0.47), "clavicle." + side)
        add("lower_arm." + side, (sign * 0.25, 0, 0.47), (sign * 0.34, 0, 0.37), "upper_arm." + side, True)
        add("hand." + side, (sign * 0.34, 0, 0.37), (sign * 0.38, 0, 0.35), "lower_arm." + side, True)
        add("thigh." + side, (sign * 0.09, 0, 0.38), (sign * 0.11, 0, 0.20), "root")
        add("shin." + side, (sign * 0.11, 0, 0.20), (sign * 0.11, 0, 0.07), "thigh." + side, True)
        add("foot." + side, (sign * 0.11, 0, 0.07), (sign * 0.11, 0.10, 0.035), "shin." + side, True)
        add("ear." + side, (sign * 0.08, 0, 0.79), (sign * 0.16, 0, 0.98), "head")
    add("tail", (0, 0, 0.36), (0, -0.10, 0.32), "root")
    bpy.ops.object.mode_set(mode="OBJECT")
    # Heat weights on multi-million-triangle generated meshes can stall. Use a
    # deterministic nearest-bone-segment weighting pass in NumPy chunks instead.
    group_for = {name: mesh.vertex_groups.new(name=name) for name in segments}
    segment_array = [(name, np.asarray(tuple(a), dtype=np.float64), np.asarray(tuple(b), dtype=np.float64))
                     for name, (a, b) in segments.items()]
    vertex_count = len(mesh.data.vertices)
    coordinates = np.empty(vertex_count * 3, dtype=np.float32)
    mesh.data.vertices.foreach_get("co", coordinates)
    coordinates = coordinates.reshape((-1, 3))
    matrix = np.asarray(mesh.matrix_world, dtype=np.float64)
    weight_count = 0
    chunk_size = 50000
    for start in range(0, vertex_count, chunk_size):
        stop = min(start + chunk_size, vertex_count)
        local_points = coordinates[start:stop].astype(np.float64, copy=False)
        points = local_points @ matrix[:3, :3].T + matrix[:3, 3]
        distances = np.empty((stop - start, len(segment_array)), dtype=np.float64)
        for column, (_, a, b) in enumerate(segment_array):
            direction = b - a
            length_sq = float(direction @ direction)
            if length_sq < 1e-12:
                closest = np.broadcast_to(a, points.shape)
            else:
                t = np.clip(((points - a) @ direction) / length_sq, 0.0, 1.0)
                closest = a + t[:, None] * direction
            distances[:, column] = np.linalg.norm(points - closest, axis=1)
        raw = 1.0 / np.square(distances + 0.018)
        top = np.argpartition(raw, -4, axis=1)[:, -4:]
        selected = np.zeros_like(raw)
        rows = np.arange(stop - start)[:, None]
        selected[rows, top] = raw[rows, top]
        sums = selected.sum(axis=1, keepdims=True)
        selected /= np.maximum(sums, 1e-12)
        for column, (name, _, _) in enumerate(segment_array):
            values = selected[:, column]
            chosen = np.flatnonzero(values > 1e-5)
            if chosen.size:
                quantized = np.round(values[chosen] * 63.0) / 63.0
                for quantized_weight in np.unique(quantized):
                    bucket = chosen[quantized == quantized_weight]
                    group_for[name].add((bucket + start).tolist(), float(quantized_weight), "REPLACE")
        weight_count += int(np.count_nonzero(sums[:, 0] > 0))
    mesh.parent = rig
    modifier = mesh.modifiers.new("LUNARIA Guardian BaseRig", "ARMATURE")
    modifier.object = rig
    groups = list(group_for)
    deforming_vertices = weight_count
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=output_path, export_format="GLB", use_selection=True,
                              export_skins=True, export_animations=False, export_materials="EXPORT",
                              export_image_format="AUTO")
    report = {
        "source": os.path.basename(input_path),
        "output": os.path.basename(output_path),
        "blender_version": bpy.app.version_string,
        "mesh_objects": len(meshes),
        "bones": [bone.name for bone in rig.data.bones],
        "vertex_groups": groups,
        "vertices": len(mesh.data.vertices),
        "triangles": len(mesh.data.polygons),
        "weighted_vertices": deforming_vertices,
        "height_m": round(height, 6),
        "method": "shared biped bone contract with normalized nearest-segment weights (NumPy, four influences per vertex); glTF skin exported",
        "caveat": "Needs pose review and garment-fit testing in Blender/Unity. Weights are procedural and not hand-corrected; no garment mesh was included.",
    }
    with open(report_path, "w", encoding="utf-8") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
    print("LUNARIA_RIG_REPORT=" + json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
