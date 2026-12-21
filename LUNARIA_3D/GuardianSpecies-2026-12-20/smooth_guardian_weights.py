"""Create one conservative, non-destructive Blender vertex-weight smoothing candidate.

Usage: blender --background --python smooth_guardian_weights.py -- input.glb out.glb out.blend report.json
The original file is never overwritten. Smoothing is an experiment, not accepted until pose renders are reviewed.
"""
import bpy, json, math, os, sys

POSES = {
    "elbow_left_45": {"lower_arm.L": (0, 45)},
    "elbow_right_45": {"lower_arm.R": (0, 45)},
    "knee_left_45": {"shin.L": (0, 45)},
    "knee_right_45": {"shin.R": (0, 45)},
    "knee_left_58": {"shin.L": (0, 58)},
    "knee_right_58": {"shin.R": (0, 58)},
    "ear_left_25": {"ear.L": (0, 25)},
    "ear_right_25": {"ear.R": (0, 25)},
    "head_yaw_left_25": {"head": (2, -25)},
    "head_yaw_right_25": {"head": (2, 25)},
    "combined_elbow_knee": {"lower_arm.L": (0, 45), "lower_arm.R": (0, 45),
                            "shin.L": (0, 45), "shin.R": (0, 45)},
}

def poses(arm, edits):
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"; pb.rotation_euler = (0, 0, 0); pb.location = (0, 0, 0)
    for name, (axis, degrees) in edits.items():
        if name in arm.pose.bones:
            v = [0, 0, 0]; v[axis] = math.radians(degrees); arm.pose.bones[name].rotation_euler = v
    bpy.context.view_layer.update()

def areas(meshes):
    dg = bpy.context.evaluated_depsgraph_get(); all_areas = []
    for obj in meshes:
        ev = obj.evaluated_get(dg); data = ev.to_mesh(); data.calc_loop_triangles()
        # Keep only compact numeric values; evaluated mesh is released per object.
        tris = data.loop_triangles
        stride = max(1, len(tris) // 20000)
        selected = [tris[i] for i in range(0, len(tris), stride)]
        used = {i for t in selected for i in t.vertices}
        ps = {i: ev.matrix_world @ data.vertices[i].co for i in used}
        vals = [((ps[t.vertices[1]]-ps[t.vertices[0]]).cross(ps[t.vertices[2]]-ps[t.vertices[0]])).length * .5 for t in selected]
        all_areas.append(vals); ev.to_mesh_clear()
    return all_areas

def measure(arm, meshes, bind):
    out = {}
    for name, edits in POSES.items():
        poses(arm, edits); ratios=[]
        for a, b in zip(bind, areas(meshes)):
            ratios.extend(y/x for x,y in zip(a,b) if x > 1e-12)
        n=len(ratios)
        out[name]={"triangles":n,"collapsed_below_35pct_pct":100*sum(r<.35 for r in ratios)/n,
                   "outside_60_150pct_pct":100*sum(r<.60 or r>1.5 for r in ratios)/n,
                   "min_area_ratio":min(ratios),"max_area_ratio":max(ratios)}
    poses(arm,{})
    return out

def score(data):
    return sum(x["outside_60_150pct_pct"] + 2*x["collapsed_below_35pct_pct"] for x in data.values())

def main():
    argv=sys.argv[sys.argv.index("--")+1:]
    if len(argv)!=4: raise RuntimeError("Expected input.glb out.glb out.blend report.json")
    src,out_glb,out_blend,out_report=argv
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
    meshes=[o for o in bpy.context.scene.objects if o.type=="MESH"]
    arms=[o for o in bpy.context.scene.objects if o.type=="ARMATURE"]
    if len(arms)!=1 or not meshes: raise RuntimeError("Expected one armature and one or more mesh objects")
    arm=arms[0]; bind=areas(meshes); baseline=measure(arm,meshes,bind)
    # Smooth only limb groups; leave head, face, ears, and body weights untouched.
    target_groups = {"upper_arm.L", "upper_arm.R", "lower_arm.L", "lower_arm.R",
                     "thigh.L", "thigh.R", "shin.L", "shin.R"}
    for mesh in meshes:
        if not mesh.vertex_groups:
            continue
        bpy.ops.object.select_all(action="DESELECT"); mesh.select_set(True); bpy.context.view_layer.objects.active=mesh
        bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
        for group in mesh.vertex_groups:
            if group.name in target_groups:
                mesh.vertex_groups.active_index = group.index
                bpy.ops.object.vertex_group_smooth(group_select_mode="ACTIVE", factor=0.25, repeat=1, expand=0.0)
        bpy.ops.object.mode_set(mode="OBJECT")
        if mesh.vertex_groups:
            bpy.ops.object.vertex_group_limit_total(limit=4)
            bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    candidate=measure(arm,meshes,bind)
    # Percentages are based on sampled triangles; 0.05 pp is approximately 10/20k samples.
    safe=all(candidate[n]["collapsed_below_35pct_pct"] <= baseline[n]["collapsed_below_35pct_pct"]+.05 and
             candidate[n]["outside_60_150pct_pct"] <= baseline[n]["outside_60_150pct_pct"]+.10 for n in POSES)
    improved=safe and score(candidate)<score(baseline)
    os.makedirs(os.path.dirname(os.path.abspath(out_glb)),exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(out_blend)),exist_ok=True)
    poses(arm,{})
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:o.select_set(True)
    arm.select_set(True); bpy.context.view_layer.objects.active=arm
    bpy.ops.export_scene.gltf(filepath=out_glb,export_format="GLB",use_selection=True,export_skins=True,
                              export_animations=False,export_materials="EXPORT",export_image_format="AUTO")
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    report={"source":os.path.abspath(src),"candidate":os.path.abspath(out_glb),"editable_blend":os.path.abspath(out_blend),
            "blender_version":bpy.app.version_string,"method":"Blender vertex-group smoothing restricted to upper/lower arms and thighs/shins, factor 0.25, repeat 1; then max 4 influences and normalization",
            "passed_numeric_gate":improved,"baseline_score":score(baseline),"candidate_score":score(candidate),
            "baseline":baseline,"candidate":candidate,"note":"Numeric geometry diagnostic samples up to 20,000 triangles per mesh/pose to control memory. Local XYZ axes are provisional; visual inspection and Unity validation are still required."}
    with open(out_report,"w",encoding="utf-8") as f:json.dump(report,f,ensure_ascii=False,indent=2);f.write("\n")
    print("WEIGHT_SMOOTH_RESULT="+json.dumps({"numeric_gate":improved,"baseline_score":report["baseline_score"],"candidate_score":report["candidate_score"]}))

if __name__=="__main__":main()
