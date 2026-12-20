# Guardian clothing prototype catalog

Created 2026-12-20 for the four rigged guardian species: rabbit, owl, penguin, and tiger.

## Included

Each species has eight separate, skinned GLB items: four short shoulder mantles and four travel backpacks. Tier names are `beginner` (初級), `intermediate` (中級), `advanced` (上級), and `master` (師範).

| Type | Progression |
|---|---|
| Mantle | Species palette, then increasing length, layered tailoring, hem piping, botanical embroidery, and small collar details |
| Backpack | Waxed-canvas and leather travel pack, increasing volume, side pockets, flap, buckles, rolled bedding, and a small celestial badge |

Rabbit mantles use warm ivory and antique gold; owl uses muted violet; penguin uses indigo; tiger uses deep ember red. Packs use a shared travel-worn walnut and brass palette so the four species read as one set.

## Files

`guardian-{species}-{cloak|backpack}-{tier}.glb` — one wearable mesh plus the shared guardian armature for each clothing item.

`guardian-{species}-clothing-report.json` — item names, mesh counts, tier descriptions, colors, and fit notes.

`create_guardian_clothing.py` — reproducible Blender generator.

`preview-rabbit-cloak-master.png` and `preview-rabbit-backpack-master.png` — Blender studio previews for checking the silhouette and placement.

## Integration and verification status

- Generated 32 GLBs, eight per species. Each outfit uses the matching rigged guardian GLB's 22-bone armature contract.
- The garments are separately skinned assets. They are not yet Unity Prefabs and no in-game wardrobe/equip toggle has been implemented.
- Skin weights are procedurally assigned to nearby bones. The Blender still renders are a visual placement check only; animation deformation, clipping during motion, and Unity import/material behavior have not been verified.
- Before production, inspect all species from front, side, and rear; test the walking, sitting, and arm-raise poses; then build species-specific Unity attachment/prefab variants.

## Regenerate

Run Blender once per species, passing the corresponding `guardian-{species}-rigged.glb` and this directory as output. See the invocation notes in the generator header and per-species reports.
