# Photoreal 3D products on the web: pipeline (research, 11 Dec 2026)
[exp] marks the agent's working knowledge, not sourced; tune by eye.

## What wins
- Chrome and metal: real-time PBR with a high-contrast studio HDRI (softboxes, strips, dark gaps) beats splats and photogrammetry. Mirror-perfect looks CG, so add a scratch and smudge roughness map.
- Fabric: silhouette plus texture carry it. A real-time mesh needs baked folds, sheen and a knit normal at real scale (about 1 cm per stitch). Pre-rendered Cycles spins are best for hero and lookbook shots.
- Gaussian splats (Spark, needs three.js r180+) only suit fixed spins of real captured items. They can't be re-lit or dressed, so they don't work for the fit builder.

## three.js
- Jersey: MeshPhysical, roughness .85–.95, sheen .5–1, sheenRoughness ~.8, sheenColor = dye lightened (not white), knit normal .6–1, AO.
- Chrome: metalness 1, roughness .02–.08, tint #e8e8ee, envMapIntensity 1–1.5. Brushed: anisotropy .6–1. Optional clearcoat .2.
- Environment: a Poly Haven studio HDRI (CC0) or a custom Blender black room with 3–4 emissive panels, through PMREM. RoomEnvironment only as fallback.
- Tone mapping: AgX keeps chrome highlights; Neutral for accurate product colour.
- Compression: gltf-transform / gltfpack (meshopt), KTX2 (UASTC for normals, ETC1S for colour). Contact shadow plane. Post-processing (N8AO, tiny bloom on chrome) on desktop only.
- Mobile budget: 50–100k triangles per product, 150k for the mannequin, 1–2k textures, glTF under 3–5 MB, fewer than 100 draw calls, device pixel ratio up to 2.

## Blender
- Cotton sim: mass .3–.6, tension and compression 25–40, shear 25–40, bending 10–25 (heavier than our .55, which is why the shoulders wing out stiffly at low gravity time), quality 10–12, collision .001–.003.
- Detail: rib collar as a separate strip, stitch lines via Geometry Nodes curves, micro-wrinkle displacement after the sim.
- Mannequin: MPFB (add-on GPL, assets CC0, Blender 4.2+, 5.2 unconfirmed). Smooth the head to faceless, retopo to 60–100k triangles.
- Jewellery: bevel .2–.5 mm, roughness .03–.08 with a scratch map, chains via Geometry Nodes instancing or a rigid-body drop.
- Free sources: Poly Haven (CC0 HDRIs and textures), ambientCG (CC0, fabric category).
- Paid add-ons (Simply Cloth, Garment Studio) break the free-only rule. Our native sewn-panel workflow is the right route.

## Time per product (agent's estimate)
Mannequin 1–2 days, hoodie or pants 2–3 days each, cap 1–2, socks 1, belt 1–2, each piece of jewellery .5–1, web export 1 shared, a Cycles hero spin 2–4 hours each.
