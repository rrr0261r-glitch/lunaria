"""Import one Meshy GLB, inspect it, and round-trip it through Blender."""
import bpy
import json
import os
import sys
from mathutils import Vector


def args_after_double_dash():
    args = sys.argv
    return args[args.index("--") + 1:] if "--" in args else []


def main():
    values = args_after_double_dash()
    if len(values) != 3:
        raise RuntimeError("Expected input GLB, output GLB, report JSON")
    input_path, output_path, report_path = values
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=input_path)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError("No mesh objects imported")

    def face_count(objects):
        return sum(len(obj.data.polygons) for obj in objects)

    before_faces = face_count(meshes)
    bounds = [Vector((float("inf"),) * 3), Vector((float("-inf"),) * 3)]
    for obj in meshes:
        for corner in obj.bound_box:
            world = obj.matrix_world @ Vector(corner)
            bounds[0].x = min(bounds[0].x, world.x)
            bounds[0].y = min(bounds[0].y, world.y)
            bounds[0].z = min(bounds[0].z, world.z)
            bounds[1].x = max(bounds[1].x, world.x)
            bounds[1].y = max(bounds[1].y, world.y)
            bounds[1].z = max(bounds[1].z, world.z)
    dimensions_before = [bounds[1][i] - bounds[0][i] for i in range(3)]
    # Normalize each standalone guardian to one Blender unit tall and place its
    # lowest point on the ground plane, so the three species share a Unity scale.
    scale_factor = 1.0 / max(dimensions_before[2], 1e-6)
    for obj in meshes:
        obj.location *= scale_factor
        obj.location.z -= bounds[0].z * scale_factor
        obj.scale *= scale_factor
    dimensions = [round(value * scale_factor, 6) for value in dimensions_before]

    # Keep generated character details intact. A mobile LOD pass can be run
    # later after a visual quality review; this pass is a safe Blender roundtrip.
    target_faces = 100000000
    ratio = min(1.0, target_faces / max(1, before_faces))
    if ratio < 0.999:
        for obj in meshes:
            if len(obj.data.polygons) < 8:
                continue
            modifier = obj.modifiers.new(name="LUNARIA mobile preview decimation", type="DECIMATE")
            modifier.ratio = ratio
            modifier.use_collapse_triangulate = True
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            bpy.ops.object.modifier_apply(modifier=modifier.name)
            obj.select_set(False)

    after_faces = face_count(meshes)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.file.pack_all()
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    report = {
        "source": os.path.basename(input_path),
        "output": os.path.basename(output_path),
        "blender_version": bpy.app.version_string,
        "mesh_objects": len(meshes),
        "triangles_before": before_faces,
        "triangles_after": after_faces,
        "target_triangles": target_faces,
        "world_dimensions": dimensions,
        "world_dimensions_before_normalization": [round(value, 6) for value in dimensions_before],
        "normalization_scale": round(scale_factor, 8),
        "materials": len([m for m in bpy.data.materials if m]),
        "textures": len([i for i in bpy.data.images if i.source == "FILE" or i.packed_file]),
        "method": "Blender GLB import, mesh/material/texture inspection, packed textures, GLB export (geometry preserved)",
        "caveat": "Static model only; Meshy did not generate a rig or animation. UV/material appearance requires Unity visual review.",
    }
    with open(report_path, "w", encoding="utf-8") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
    print("LUNARIA_REPORT=" + json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
