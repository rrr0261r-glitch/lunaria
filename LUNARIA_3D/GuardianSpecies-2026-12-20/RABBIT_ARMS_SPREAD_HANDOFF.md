# Rabbit arms-spread model handoff

## Deliverables

- `guardian-rabbit-arms-spread-reference-v1.png`: the approved single-view image used for Meshy Image-to-3D.
- `guardian-rabbit-arms-spread-meshy-v1.glb`: direct Meshy GLB export.
- `guardian-rabbit-arms-spread-unity-v1.glb`: Blender 5.2.5 round-trip, normalized to 1 m tall, with textures packed.
- `guardian-rabbit-arms-spread-unity-v1-report.json`: measured mesh and texture details.
- `preview-rabbit-arms-spread-v1.png`: Blender studio render of the normalized GLB.

## Creation and checks

- Meshy Image-to-3D: Meshy 7.5 Flagship, High Detail, 25 credits shown at generation.
- Meshy texture pass: Meshy 7 Flagship, 2K, PBR maps enabled, 10 credits shown.
- Blender 5.2.5 LTS import/export completed. Geometry was preserved; normalization makes the model 1.0 Blender unit tall and grounds its lowest point.
- The Blender render shows the open-arm silhouette, both empty paws, face, ear markings, and shoulder leaf marking.
- Measured: 663,526 triangles, one mesh, one material, three textures; normalized dimensions 0.5951 × 0.3472 × 1.0 m.

## Integration limits

This is a static model. It has no armature, skin weights, or animation clips. It is a separate arms-spread character version and does not replace the existing rigged rabbit. The triangle count is high for mobile and needs a reviewed LOD/decimation pass before mobile use. The model has been checked in a Blender render, not in Unity; Unity import and runtime appearance remain unverified.

## Provenance and license

Generated in the LUNARIA Meshy account from the project rabbit reference image. The account showed Meshy Pro. The generation panel offered `CC BY 4.0` and `Private`, but the selected per-task license was not captured in the handoff, and the downloaded GLB does not expose it. No Meshy Community publication was made. Verify the task's license in Meshy before any public or commercial release. If the task is CC BY 4.0, include: `Model created with Meshy – CC BY 4.0 License`.

## Repeatable tools

- `process_guardian_glb.py` performs Blender import, measurement, normalization, texture packing, and GLB export.
- `render_static_guardian_preview.py` renders a neutral studio preview for static Guardian GLBs.
