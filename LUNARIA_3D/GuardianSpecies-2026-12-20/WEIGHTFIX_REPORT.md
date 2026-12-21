# Guardian Weight Revision Report

Date: 2026-12-22  
Tool: Blender 5.2.5 LTS  
Scope: Rabbit, penguin, tiger, owl. Original rigged GLBs remain unchanged.

## Result

Separate weight-revised GLBs were produced for all four guardians. The pass smooths the vertex-weight fields of `upper_arm.L/R`, `lower_arm.L/R`, `thigh.L/R`, and `shin.L/R` with Blender's vertex-group smoothing (`factor=0.25`, one pass), then normalizes weights and limits each vertex to four influences. Head, ear, face, and torso groups are not directly smoothed.

| Guardian | Source | Candidate | Area score before | Area score after | Gate |
|---|---|---|---:|---:|---|
| Rabbit | `guardian-rabbit-rigged.glb` | `guardian-rabbit-weightfix-v4.glb` | 28.3412 | 28.0892 | Pass |
| Penguin | `guardian-penguin-rigged.glb` | `guardian-penguin-weightfix-v2.glb` | 22.5017 | 22.3278 | Pass |
| Tiger | `guardian-tiger-rigged.glb` | `guardian-tiger-weightfix-v2.glb` | 30.3681 | 30.2041 | Pass |
| Owl | `guardian-owl-rigged.glb` | `guardian-owl-weightfix-v2.glb` | 29.1317 | 28.8981 | Pass |

The area score sums the percentage of sampled triangles whose posed area falls outside 60–150% of bind-pose area plus twice the percentage below 35%. Lower is better. Measurements cover isolated 45° elbows/knees, 58° knees, 25° ears/head yaw, and a combined 45° arm/knee pose. Up to 20,000 triangles per mesh were sampled per pose to keep the large owl model tractable. The pass threshold allows at most +0.05 percentage points in collapsed triangles and +0.10 points outside-range triangles in each pose; the total score must improve.

## Visual evidence

Source and candidate were rendered with the same Blender EEVEE combined pose and camera procedure:

- Rabbit: `qa-rabbit-baseline-combined.png`, `qa-rabbit-weightfix-v4-combined.png`
- Penguin: `qa-penguin-baseline-combined.png`, `qa-penguin-weightfix-v2-combined.png`
- Tiger: `qa-tiger-baseline-combined.png`, `qa-tiger-weightfix-v2-combined.png`
- Owl: `qa-owl-baseline-combined.png`, `qa-owl-weightfix-v2-combined.png`

The images show no obvious silhouette or texture damage from the revised weights. The review pose is a basic joint stress pose, not an authored locomotion cycle. The small diagnostic score gains are not a claim of a dramatic visual change.

## Limits and handoff

- These are automated vertex-group smoothing revisions, not hand-painted corrective weights.
- This environment did not open the assets in Unity or run them on a phone. Unity import, Animator retargeting, walk/run cycles, foot contact, and clothing deformation remain unverified.
- The `.blend` working files and logs are retained locally but are not part of this Git upload; the revised GLBs and JSON reports are the handoff assets.
- Review the GLBs in the game project before replacing any production references. The originals are retained as rollback sources.

