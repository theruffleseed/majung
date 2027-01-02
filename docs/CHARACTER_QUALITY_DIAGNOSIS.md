# Character Studio Visual Quality Overhaul — Diagnosis and Corrections

## Diagnostic report

The low-quality character presentation was caused primarily by **model selection and the custom paint/deformation path**, not by broken loading or the Studio UI:

1. **Wrong base character source.** Phase 9 rendering had switched from the original high-quality Rocketbox presets (`Female_Adult_08` / `Male_Adult_08`) to the texture-stripped `Outfit_Female` / `Outfit_Male` derivatives of Rocketbox `Sports_Female_01` / `Sports_Male_01`. Those bodies had:
   - a pulled-back/helmet-like baked hairline and heavier face in the clean head map;
   - separate head and torso shells with visible neck/shoulder gaps and overlapping seams;
   - thin/awkward proportions compared with the original converted preset;
   - baked-clothing leftovers (halter loop/tie fragments) that had to be stripped.
2. **Texture-painted garments could not match real garment geometry.** The modular painter was evaluated on the tightly packed body UV atlas. It produced hard-painted garment edges, strip-like trim artefacts, seam bleed from adjacent UV islands, and a narrow tube-top look. There was no actual garment mesh to fit around chest, waist or hips.
3. **Over-large procedural body/chest deformation.** The former deformation was calibrated for the thin clean base and combined with the painted garment mask; shoulder/chest/waist transitions had no authored clothing to move with them consistently.
4. **Hair system limitation.** The clean base had one baked head texture/hairline and no modular rigged hair meshes. Recolouring could not hide the helmet silhouette; primitive replacement shapes would only worsen it.
5. **Preview framing obscured the result.** The motion bar overlapped the feet, the preview was too close to the frame edge, and there was no three-quarter shortcut or ground shadow.

The original Rocketbox preset GLBs themselves are substantially higher quality: natural hair geometry plus alpha hair-card layers, realistic face/head/body textures, continuous fitted base clothing on the skinned body, and the full shared 80-bone skeleton/25-clip animation set. The diagnosis was therefore **incorrect mesh selection / rendering path**, not a need to replace the whole avatar architecture.

## Corrections implemented

- **Restored the original high-quality Rocketbox presets** as the Studio, lobby and table renderer (`RocketboxAvatar3D`). Natural hair geometry, photographic head/face/body maps, fitted base outfits, skeleton, expressions, animations and physics are all reused from the authored assets.
- **Recolouring instead of repainting:** `characterOriginalLook.ts` recolours the original photographic maps with semantic masks generated from those exact maps:
  - body mask: skin / top garment / bottom garment;
  - head mask: hair / skin / iris-lips;
  - hair-card opacity texture: recoloured RGB with original alpha and strand detail preserved.
  - This keeps fabric wrinkles, stitching, skin pores, hair strands and facial texture detail while allowing skin tone/undertone, hair colour/highlights, eye/lip colours and top/bottom fabric colours.
- **Body presets and sliders** now deform the original continuous body mesh (head/hair receive matching global height scaling only), so baked clothing follows the body deformation without detached garment meshes, clipping or penetration. Original geometry normals are preserved.
- **Modular garment/hair fake controls removed from the active UI path:** the studio now presents the fitted original outfit with fabric colour customisation and documents that replacement modular garment meshes require new assets. Hair colour/highlights apply to the original realistic hair; additional hairstyle geometry is explicitly documented as requiring new rigged hair assets rather than being faked with primitives.
- **Studio preview improvements:** added Front / ¾ / Side / Rear views, moved motion controls below the full-body preview so feet are not cropped, widened the framing slightly, added a subtle ground contact shadow, and kept the neutral studio IBL + key/fill/rim lighting.
- **Preset copy updated** to reflect the fitted original outfits.

## Asset decision and licensing

- Reused existing MIT-licensed Microsoft Rocketbox / `rocketbox-threejs` assets already in the repository.
- No external/unvetted models were downloaded or introduced. The required future additions remain: authored facial-shape blend shapes, modular rigged hair meshes and separate skinned garment meshes compatible with the 80-bone Rocketbox rig (all must remain MIT-compatible and self-hosted).
- The former clean outfit base assets remain in the repo for the legacy local physics/outfit utilities, but are no longer the visible character renderer.

## Validation

- `pnpm -r typecheck` passed.
- `@maju-ng/avatar-system`: 11/11 passed; `@maju-ng/web`: 73/73 passed.
- Production web build (`next build --webpack`) passed.
- Rendered Chromium checks (screenshots under `docs/screenshots/character-quality/`): front, side, rear and three-quarter views; female and male defaults; Slim/Curvy/Fuller body presets; deep/fair skin tones; blonde/highlight hair; fitted outfit recolouring; mobile portrait framing; dance gesture.
- Table check: original realistic avatars render seated in Solo mode with natural hair and fitted teal/dark outfits, no clipping into hand rows.

## Remaining limitations

- The shipped Rocketbox assets still contain only one authored hairstyle per model and no permanent facial-shape blendshapes/separate cloth meshes. Providing ten modular hairstyles or multiple garment silhouettes requires new compatible asset production; the UI no longer pretends those controls produce geometry.
- Soft-body physics still uses the existing legacy local outfit base path when explicitly enabled; the normal Studio/table renderer uses the high-quality original preset with body deformation.
