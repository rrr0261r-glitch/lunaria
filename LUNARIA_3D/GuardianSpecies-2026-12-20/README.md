# LUNARIA guardian species — Meshy / Blender round-trip

Four species were generated as separate Meshy assets and processed one at a time in Blender 5.2.5 LTS. Each output is normalized to 1 Blender unit (1 m) tall, with its lowest point on the ground plane. Mesh geometry was kept intact; the GLBs are not mobile-optimized LODs and contain no rig or animation.

| Species | Processed model | Triangles | Textures | Height |
| --- | --- | ---: | ---: | ---: |
| Penguin | `guardian-penguin-processed.glb` | 26,958 | 3 | 1 m |
| Owl | `guardian-owl-processed.glb` | 5,149,844 | 3 | 1 m |
| Tiger | `guardian-tiger-processed.glb` | 2,967,828 | 3 | 1 m |
| Rabbit | `guardian-rabbit-processed.glb` | 2,539,130 | 3 | 1 m |

## Processing

`process_guardian_glb.py` imports one GLB, measures mesh bounds and face count, normalizes its height, packs textures, and exports a separate GLB. JSON reports record the measured values. The script was run separately for each species.

Blender logged a warning that a material used more than one image texture node and that the exported glTF sampler uses the first image node. Review the exported appearance in Unity before adoption. The large owl and tiger meshes need a reviewed LOD/decimation pass before mobile use; this pass deliberately preserves their generated details.

## Provenance

These are user-account Meshy-generated models based on the supplied LUNARIA character references, not community CC0 assets. Meshy generation used account credits. No separate public license claim is made here.

## Files

- `guardian-penguin-processed.glb`, `guardian-owl-processed.glb`, `guardian-tiger-processed.glb`, `guardian-rabbit-processed.glb`: Blender-exported models.
- `guardian-*-report.json`: per-model Blender measurements.
- `process_guardian_glb.py`: repeatable Blender processing script.
