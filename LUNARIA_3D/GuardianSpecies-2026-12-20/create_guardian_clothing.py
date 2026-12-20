"""Create eight tiered, separately skinned clothing items per guardian species."""
import bpy
import json
import math
import os
import sys
from mathutils import Vector


SPECIES_CLOAK = {
    "rabbit": (0.73, 0.59, 0.39, 1),
    "owl": (0.34, 0.24, 0.48, 1),
    "penguin": (0.18, 0.24, 0.42, 1),
    "tiger": (0.43, 0.12, 0.15, 1),
}

TIERS = ("beginner", "intermediate", "advanced", "master")
TIER_JA = {"beginner": "初級", "intermediate": "中級", "advanced": "上級", "master": "師範"}


class Builder:
    def __init__(self):
        self.vertices = []
        self.faces = []
        self.material_ids = []

    def surface(self, coords, faces, material=0):
        offset = len(self.vertices)
        self.vertices.extend(tuple(c) for c in coords)
        self.faces.extend(tuple(offset + i for i in face) for face in faces)
        self.material_ids.extend([material] * len(faces))

    def sphere(self, center, radius, material=0, segments=16, rings=10):
        cx, cy, cz = center
        rx, ry, rz = radius
        coords = []
        for row in range(rings + 1):
            phi = -math.pi / 2 + math.pi * row / rings
            for col in range(segments):
                theta = 2 * math.pi * col / segments
                coords.append((cx + rx * math.cos(phi) * math.sin(theta),
                               cy + ry * math.cos(phi) * math.cos(theta),
                               cz + rz * math.sin(phi)))
        faces = []
        for row in range(rings):
            for col in range(segments):
                nxt = (col + 1) % segments
                a = row * segments + col
                b = row * segments + nxt
                c = (row + 1) * segments + nxt
                d = (row + 1) * segments + col
                faces.append((a, b, c, d))
        self.surface(coords, faces, material)

    def star(self, center, rx, rz, material=2, points=5):
        cx, cy, cz = center
        coords = [(cx, cy - 0.003, cz)]
        outline = []
        for i in range(points * 2):
            angle = (math.pi * i / points) - math.pi / 2
            radius = 1.0 if i % 2 == 0 else 0.44
            outline.append((cx + math.cos(angle) * rx * radius, cy - 0.004,
                            cz + math.sin(angle) * rz * radius))
        coords.extend(outline)
        faces = [(0, (i + 1) % len(outline) + 1, i + 1) for i in range(len(outline))]
        self.surface(coords, faces, material)

    def leaf(self, center, size, material=1, angle=0.0):
        cx, cy, cz = center
        outline = [(-0.50, 0), (-0.18, 0.50), (0.22, 0.37), (0.50, 0),
                   (0.20, -0.36), (-0.20, -0.48)]
        coords = []
        for x, z in outline:
            rx = (x * math.cos(angle) - z * math.sin(angle)) * size
            rz = (x * math.sin(angle) + z * math.cos(angle)) * size * 1.4
            coords.append((cx + rx, cy, cz + rz))
        self.surface(coords, [(0, 2, 1), (0, 3, 2), (0, 4, 3), (0, 5, 4)], material)


def mix(a, b, amount):
    return tuple(a[i] * (1 - amount) + b[i] * amount for i in range(3)) + (1,)


def tier_palette(species, tier, category):
    # Deep antique gold stays legible against both the ivory rabbit and dark
    # species palettes in a soft, high key preview.
    gold = (0.56, 0.29, 0.085, 1)
    cream = (0.91, 0.80, 0.61, 1)
    if category == "cloak":
        base = SPECIES_CLOAK.get(species, SPECIES_CLOAK["rabbit"])
        cloth = {"beginner": mix(base, cream, 0.50), "intermediate": mix(base, cream, 0.24),
                 "advanced": base, "master": mix(base, (0.09, 0.08, 0.12, 1), 0.16)}[tier]
        trim = {"beginner": cream, "intermediate": mix(gold, cream, 0.35),
                "advanced": gold, "master": mix(gold, cream, 0.15)}[tier]
        accent = {"beginner": (0.61, 0.43, 0.22, 1), "intermediate": gold,
                  "advanced": gold, "master": cream}[tier]
    else:
        cloth = {"beginner": (0.57, 0.40, 0.25, 1), "intermediate": (0.39, 0.32, 0.22, 1),
                 "advanced": (0.31, 0.20, 0.13, 1), "master": (0.21, 0.16, 0.12, 1)}[tier]
        trim = {"beginner": (0.70, 0.55, 0.36, 1), "intermediate": (0.62, 0.49, 0.31, 1),
                "advanced": gold, "master": gold}[tier]
        accent = {"beginner": (0.32, 0.20, 0.13, 1), "intermediate": (0.50, 0.34, 0.20, 1),
                  "advanced": (0.69, 0.48, 0.28, 1), "master": (0.86, 0.75, 0.55, 1)}[tier]
    return {"cloth": cloth, "trim": trim, "accent": accent}


def material(name, color, roughness=0.72, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def make_cloak(species, tier, width, depth, center_x, center_y, floor_z, height):
    b = Builder()
    colors = tier_palette(species, tier, "cloak")
    mats = [
        material("Cloak " + tier + " | brushed forest cloth", colors["cloth"], 0.82),
        material("Cloak " + tier + " | woven hem", colors["trim"], 0.68),
        material("Cloak " + tier + " | antique clasp", colors["accent"], 0.34, 0.42),
    ]
    # Keep the mantle short like the reference outfits: the body and paws stay
    # readable while each rank gains a little more ceremonial length.
    lengths = {"beginner": 0.16, "intermediate": 0.20, "advanced": 0.24, "master": 0.28}
    length = lengths[tier] * height
    top_z = floor_z + 0.53 * height
    rx_top = width * 0.16
    ry_top = max(depth * 0.20, 0.055 * height)
    rx_bottom = width * (0.31 if tier == "beginner" else 0.35)
    ry_bottom = max(depth * 0.62, 0.12 * height)
    rows, cols = 12, 49
    theta_min, theta_max = -2.62, 2.62
    coords, faces = [], []
    phase = {"beginner": 0.2, "intermediate": 0.8, "advanced": 1.5, "master": 2.1}[tier]
    for row in range(rows + 1):
        t = row / rows
        for col in range(cols + 1):
            u = col / cols
            theta = theta_min + (theta_max - theta_min) * u
            wave = math.sin(theta * 4 + phase) * 0.012 * height * (t ** 2)
            if tier == "master":
                wave += math.sin(theta * 7) * 0.006 * height * (t ** 3)
            z = top_z - length * t + wave
            rx = rx_top + (rx_bottom - rx_top) * t
            ry = ry_top + (ry_bottom - ry_top) * t
            coords.append((center_x + rx * math.sin(theta), center_y + ry * math.cos(theta), z))
    for row in range(rows):
        for col in range(cols):
            a = row * (cols + 1) + col
            face = (a, a + 1, a + cols + 2, a + cols + 1)
            faces.append(face)
    b.surface(coords, faces, 0)
    for row in range(rows):
        for col in range(cols):
            if row >= rows - 1:
                b.material_ids[row * cols + col] = 1
    # Fine gold piping follows both front edges of the split mantle.
    for sign in (-1, 1):
        edge_coords, edge_faces = [], []
        for row in range(rows + 1):
            t = row / rows
            rx = rx_top + (rx_bottom - rx_top) * t
            ry = ry_top + (ry_bottom - ry_top) * t
            z = top_z - length * t + math.sin(sign * 2.50 * 4 + phase) * 0.012 * height * t * t
            for theta in (sign * 2.62, sign * 2.56):
                edge_coords.append((center_x + rx * math.sin(theta),
                                    center_y + ry * math.cos(theta) - 0.002 * height, z))
        for row in range(rows):
            a = row * 2
            edge_faces.append((a, a + 1, a + 3, a + 2))
        b.surface(edge_coords, edge_faces, 1)
    # Embroidery sits on the front-facing panels (theta near +/- pi), not the
    # side edge, so the botanical motif is visible in the normal game view.
    leaf_counts = {"beginner": 0, "intermediate": 1, "advanced": 2, "master": 3}
    for sign in (-1, 1):
        for i in range(leaf_counts[tier]):
            t = 0.26 + i * 0.13
            theta = sign * (2.48 - i * 0.10)
            rx = rx_top + (rx_bottom - rx_top) * t
            ry = ry_top + (ry_bottom - ry_top) * t
            x = center_x + rx * math.sin(theta)
            y = center_y + ry * math.cos(theta) - 0.012 * height
            z = top_z - length * t
            b.leaf((x, y, z), width * 0.19, 1, sign * 0.50)
    # Extra back panel gives the higher tiers a layered tailoring silhouette.
    if tier in ("intermediate", "advanced", "master"):
        inner_coords, inner_faces = [], []
        inner_rows, inner_cols = 7, 25
        inner_len = length * (0.62 if tier == "intermediate" else 0.73)
        for row in range(inner_rows + 1):
            t = row / inner_rows
            for col in range(inner_cols + 1):
                theta = -0.90 + 1.80 * col / inner_cols
                rx = rx_top * 0.94 + (rx_bottom * 0.78 - rx_top * 0.94) * t
                ry = ry_top * 0.94 + (ry_bottom * 0.78 - ry_top * 0.94) * t
                inner_coords.append((center_x + rx * math.sin(theta), center_y + ry * math.cos(theta) + 0.004 * height,
                                     top_z - inner_len * t + math.sin(theta * 3) * 0.009 * t))
        for row in range(inner_rows):
            for col in range(inner_cols):
                a = row * (inner_cols + 1) + col
                inner_faces.append((a, a + 1, a + inner_cols + 2, a + inner_cols + 1))
        b.surface(inner_coords, inner_faces, 1)
    # Tiny collar clasps sit on the actual panel surface; avoid oversized
    # shoulder ornaments which compete with the face and paws.
    for sign in (-1, 1):
        theta = sign * 2.34
        rx = rx_top + (rx_bottom - rx_top) * 0.12
        ry = ry_top + (ry_bottom - ry_top) * 0.12
        x = center_x + rx * math.sin(theta)
        y = center_y + ry * math.cos(theta) - 0.008 * height
        z = top_z - 0.09 * height
        b.star((x, y, z), width * 0.016, height * 0.013, 2)
    mesh = bpy.data.meshes.new("Cloak_" + tier + "_mesh")
    mesh.from_pydata(b.vertices, [], b.faces)
    mesh.materials.clear()
    for mat in mats:
        mesh.materials.append(mat)
    for poly, mat_id in zip(mesh.polygons, b.material_ids):
        poly.material_index = mat_id
        poly.use_smooth = True
    mesh.update()
    return mesh


def make_backpack(species, tier, width, depth, center_x, center_y, floor_z, height):
    b = Builder()
    colors = tier_palette(species, tier, "backpack")
    mats = [
        material("Pack " + tier + " | waxed canvas", colors["cloth"], 0.78),
        material("Pack " + tier + " | leather panels", colors["accent"], 0.66),
        material("Pack " + tier + " | brass details", colors["trim"], 0.32, 0.48),
    ]
    scale = {"beginner": 0.19, "intermediate": 0.23, "advanced": 0.27, "master": 0.30}[tier] * height
    pack_w = min(width * 0.39, scale * 0.80)
    pack_d = max(depth * 0.24, scale * 0.32)
    pack_h = scale
    pack_y = center_y + depth * 0.50 + pack_d * 0.42
    pack_z = floor_z + 0.47 * height
    # Rounded stacked rings form a tailored pack with a tapered crown.
    profile = [(0.00, 0.62), (0.08, 0.86), (0.18, 0.98), (0.42, 1.00),
               (0.72, 0.92), (0.90, 0.75), (1.00, 0.56)]
    coords, faces = [], []
    segs = 24
    for zf, wf in profile:
        for s in range(segs):
            theta = 2 * math.pi * s / segs
            coords.append((center_x + pack_w * wf * math.sin(theta),
                           pack_y + pack_d * wf * math.cos(theta),
                           pack_z + (zf - 0.5) * pack_h))
    for ring in range(len(profile) - 1):
        for s in range(segs):
            a = ring * segs + s
            nxt = (s + 1) % segs
            faces.append((a, ring * segs + nxt, (ring + 1) * segs + nxt, (ring + 1) * segs + s))
    faces.append(tuple(range(segs - 1, -1, -1)))
    faces.append(tuple((len(profile) - 1) * segs + s for s in range(segs)))
    b.surface(coords, faces, 0)
    strap_y = pack_y + pack_d * 1.005
    for sign in (-1, 1):
        sx = center_x + sign * pack_w * 0.34
        strap_coords = [(sx - pack_w * 0.055, strap_y, pack_z - pack_h * 0.39),
                        (sx + pack_w * 0.055, strap_y, pack_z - pack_h * 0.39),
                        (sx + pack_w * 0.055, strap_y, pack_z + pack_h * 0.38),
                        (sx - pack_w * 0.055, strap_y, pack_z + pack_h * 0.38)]
        b.surface(strap_coords, [(0, 1, 2, 3)], 1)
        buckle_z = pack_z + pack_h * 0.17
        buckle = [(sx - pack_w * 0.075, strap_y + pack_d * 0.035, buckle_z - pack_h * 0.05),
                  (sx + pack_w * 0.075, strap_y + pack_d * 0.035, buckle_z - pack_h * 0.05),
                  (sx + pack_w * 0.075, strap_y + pack_d * 0.035, buckle_z + pack_h * 0.05),
                  (sx - pack_w * 0.075, strap_y + pack_d * 0.035, buckle_z + pack_h * 0.05)]
        b.surface(buckle, [(0, 1, 2, 3)], 2)
    # Tiered pockets and rolled bedding remain shallow so they do not obscure the guardian.
    if tier in ("intermediate", "advanced", "master"):
        for sign in (-1, 1):
            b.sphere((center_x + sign * pack_w * 0.73, pack_y, pack_z - pack_h * 0.08),
                     (pack_w * 0.18, pack_d * 0.32, pack_h * 0.18), 1, 12, 8)
    if tier in ("advanced", "master"):
        b.sphere((center_x, pack_y + pack_d * 0.92, pack_z - pack_h * 0.25),
                 (pack_w * 0.45, pack_d * 0.08, pack_h * 0.11), 1, 16, 8)
        b.star((center_x, pack_y + pack_d * 1.04, pack_z), pack_w * 0.15, pack_h * 0.16, 2)
    # Every rank carries a rolled blanket; its finish becomes more elaborate.
    roll = {"beginner": 0.44, "intermediate": 0.54, "advanced": 0.64, "master": 0.72}[tier]
    b.sphere((center_x, pack_y, pack_z + pack_h * 0.59),
             (pack_w * roll, pack_d * 0.34, pack_h * 0.11), 1, 18, 8)
    if tier == "master":
        # A restrained celestial badge marks the highest rank.
        b.star((center_x, pack_y + pack_d * 1.10, pack_z - pack_h * 0.25),
               pack_w * 0.105, pack_h * 0.11, 2)
    mesh = bpy.data.meshes.new("Backpack_" + tier + "_mesh")
    mesh.from_pydata(b.vertices, [], b.faces)
    mesh.materials.clear()
    for mat in mats:
        mesh.materials.append(mat)
    for poly, mat_id in zip(mesh.polygons, b.material_ids):
        poly.material_index = mat_id
        poly.use_smooth = True
    mesh.update()
    return mesh


def add_skinning(obj, rig, allowed_names):
    bone_segments = []
    for name in allowed_names:
        bone = rig.data.bones.get(name)
        if bone:
            a = rig.matrix_world @ bone.head_local
            b = rig.matrix_world @ bone.tail_local
            bone_segments.append((name, a, b))
    groups = {name: obj.vertex_groups.new(name=name) for name, _, _ in bone_segments}
    buckets = {name: {} for name, _, _ in bone_segments}
    for index, vert in enumerate(obj.data.vertices):
        point = obj.matrix_world @ vert.co
        ranked = []
        for name, a, b in bone_segments:
            direction = b - a
            length_sq = direction.length_squared
            t = 0 if length_sq < 1e-9 else max(0.0, min(1.0, (point - a).dot(direction) / length_sq))
            nearest = a + direction * t
            dist = (point - nearest).length
            ranked.append((name, 1.0 / ((dist + 0.018) ** 2)))
        ranked = sorted(ranked, key=lambda item: item[1], reverse=True)[:4]
        total = sum(value for _, value in ranked) or 1.0
        for name, value in ranked:
            quantized = round((value / total) * 63.0) / 63.0
            if quantized > 0:
                buckets[name].setdefault(quantized, []).append(index)
    for name, weight_buckets in buckets.items():
        for weight, indices in weight_buckets.items():
            groups[name].add(indices, float(weight), "REPLACE")
    obj.parent = rig
    arm = obj.modifiers.new("LUNARIA shared outfit rig", "ARMATURE")
    arm.object = rig


def get_body_bounds(meshes):
    points = [mesh.matrix_world @ Vector(corner) for mesh in meshes for corner in mesh.bound_box]
    low = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    high = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    return (high.x - low.x, high.y - low.y, high.z - low.z,
            (high.x + low.x) / 2, (high.y + low.y) / 2, low.z)


def export_item(output_path, rig, obj):
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(filepath=output_path, export_format="GLB", use_selection=True,
                              export_skins=True, export_animations=False, export_materials="EXPORT",
                              export_image_format="AUTO")


def process_species(species, base_path, output_dir):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=base_path)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    rigs = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
    if not meshes or not rigs:
        summary = [(obj.name, obj.type) for obj in bpy.context.scene.objects]
        raise RuntimeError(f"{species}: expected a body mesh and armature; found {summary}")
    # Some GLB readers split one guardian into multiple primitive objects. Use
    # every body primitive for bounds, but skin garments to the first armature.
    body, rig = meshes[0], rigs[0]
    # The glTF importer may create an Icosphere bone-visualization helper. The
    # first mesh is the actual character; never use helper bounds for fitting.
    width, depth, height, cx, cy, floor = get_body_bounds([meshes[0]])
    cape_bones = ["root", "spine", "chest", "neck", "clavicle.L", "clavicle.R",
                  "upper_arm.L", "upper_arm.R", "lower_arm.L", "lower_arm.R"]
    pack_bones = ["root", "spine", "chest"]
    rows = []
    for category in ("cloak", "backpack"):
        for tier in TIERS:
            if category == "cloak":
                mesh_data = make_cloak(species, tier, width, depth, cx, cy, floor, height)
                name = f"{species}_{category}_{tier}"
                allowed = cape_bones
                description = {
                "beginner": "Short species-colored shoulder mantle with a simple woven hem and a small central clasp.",
                    "intermediate": "Double-layer mantle with the first restrained leaf embroidery.",
                    "advanced": "Species-colored formal mantle with repeated gold botanical stitching and piping.",
                    "master": "Richly tailored double mantle with a fuller botanical border and artisan finish.",
                }[tier]
            else:
                mesh_data = make_backpack(species, tier, width, depth, cx, cy, floor, height)
                name = f"{species}_{category}_{tier}"
                allowed = pack_bones
                description = {
                    "beginner": "Compact brown travel pack with a small rolled blanket and plain straps.",
                    "intermediate": "Rounded canvas pack with paired side pockets and leather straps.",
                    "advanced": "Structured expedition pack with a flap, brass buckles, and leaf badge.",
                    "master": "Refined guardian pack with layered pockets, a bedroll, and a subtle celestial badge.",
                }[tier]
            obj = bpy.data.objects.new(name, mesh_data)
            bpy.context.collection.objects.link(obj)
            if category == "cloak":
                obj.select_set(True)
                bpy.context.view_layer.objects.active = obj
                thickness = obj.modifiers.new("Tailored fabric thickness", "SOLIDIFY")
                thickness.thickness = 0.006 * height
                thickness.offset = 0.0
                bpy.ops.object.modifier_apply(modifier=thickness.name)
            add_skinning(obj, rig, allowed)
            path = os.path.join(output_dir, f"guardian-{species}-{category}-{tier}.glb")
            export_item(path, rig, obj)
            rows.append({
                "species": species,
                "category": category,
                "tier": tier,
                "tier_ja": TIER_JA[tier],
                "output": os.path.basename(path),
                "mesh_vertices": len(mesh_data.vertices),
                "mesh_triangles": len(mesh_data.polygons),
                "height_normalized_to_m": round(height, 6),
                "shared_armature_bones": len(rig.data.bones),
                "description": description,
                "colors": {key: list(value) for key, value in tier_palette(species, tier, category).items()},
                "garment_fit": "procedural species-scaled fit; requires visual and pose correction before production",
            })
            bpy.data.objects.remove(obj, do_unlink=True)
    return rows


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(args) != 3:
        raise RuntimeError("Expected species, rigged base GLB, and output directory")
    species, base_path, output_dir = args
    os.makedirs(output_dir, exist_ok=True)
    rows = process_species(species, base_path, output_dir)
    with open(os.path.join(output_dir, f"guardian-{species}-clothing-report.json"), "w", encoding="utf-8") as stream:
        json.dump(rows, stream, ensure_ascii=False, indent=2)
    print("LUNARIA_CLOTHING_REPORT=" + json.dumps(rows, ensure_ascii=False))


if __name__ == "__main__":
    main()
