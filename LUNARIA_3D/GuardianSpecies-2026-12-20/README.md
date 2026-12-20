# LUNARIA guardian species — Meshy / Blender round-trip

Four species were generated as separate Meshy assets and processed one at a time in Blender 5.2.5 LTS. Each output is normalized to 1 Blender unit (1 m) tall, with its lowest point on the ground plane. Each now has a separate rigged GLB using the same bone names, ready for species-specific garment fitting. Mesh geometry was kept intact; the GLBs are not mobile-optimized LODs and contain no animation clip.

| Species | Processed model | Triangles | Textures | Height |
| --- | --- | ---: | ---: | ---: |
| Penguin | `guardian-penguin-processed.glb` | 26,958 | 3 | 1 m |
| Owl | `guardian-owl-processed.glb` | 5,149,844 | 3 | 1 m |
| Tiger | `guardian-tiger-processed.glb` | 2,967,828 | 3 | 1 m |
| Rabbit | `guardian-rabbit-processed.glb` | 2,539,130 | 3 | 1 m |

The corresponding `guardian-*-rigged.glb` files have the same triangle counts and are skinned to 22 common bones: `root`, `spine`, `chest`, `neck`, `head`, left/right `clavicle`, `upper_arm`, `lower_arm`, `hand`, `thigh`, `shin`, `foot`, `ear`, and `tail`. Each vertex has up to four normalized influences. Per-species rig reports list vertex counts and confirm all mesh vertices received weights.

## Processing

`process_guardian_glb.py` imports one GLB, measures mesh bounds and face count, normalizes its height, packs textures, and exports a separate GLB. `rig_guardian_glb.py` adds the shared biped bone contract and assigns up to four procedural nearest-bone-segment weights per vertex before exporting a skinned GLB. JSON reports record measured values. Both scripts were run separately for each species.

Blender logged a warning that a material used more than one image texture node and that the exported glTF sampler uses the first image node. Review the exported appearance in Unity before adoption. Procedural weights have not been hand-corrected and the rigs have not yet passed a posed deformation review. No clothing meshes or Unity outfit-switching system are included yet; each garment must be fitted to the species and weighted to the shared bone names. The large owl, tiger, and rabbit meshes need a reviewed LOD/decimation pass before mobile use; this pass deliberately preserves their generated details.

## Provenance

These are user-account Meshy-generated models based on the supplied LUNARIA character references, not community CC0 assets. Meshy generation used account credits. No separate public license claim is made here.

## Files

- `guardian-*-processed.glb`: normalized, unrigged Blender round-trip models.
- `guardian-*-rigged.glb`: normalized skinned models with the common clothing bone contract.
- `guardian-*-report.json`: per-model Blender measurements.
- `guardian-*-rig-report.json`: per-model bone, vertex, triangle, and weight measurements.
- `process_guardian_glb.py`: repeatable Blender processing script.
- `rig_guardian_glb.py`: repeatable shared-rig and procedural-weight script.
