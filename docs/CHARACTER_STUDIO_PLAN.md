# Phase 9 — Character Studio & Advanced Avatar Customisation Plan

## 1. Asset inspection and capability matrix

Inspected `apps/web/public/avatars/rocketbox/` GLB metadata and texture maps directly:

| Asset | Meshes | Vertices | Skeleton | Morph targets | Materials / textures |
| --- | --- | --- | --- | --- | --- |
| `Female_Adult_08.*.glb` | 1 skinned mesh, 3 primitives | ~5k | 80 bones, same rig | 67 ARKit facial shapes (15 visemes + 52 expression shapes) | `f008_body`, `f008_head`, `f008_opacity`; baked clothes/hair |
| `Male_Adult_08.*.glb` | 2 skinned meshes | ~4k | 80 bones, same rig | 67 ARKit facial shapes | `m014_body`, `m014_head`, `m014_opacity`; baked clothes/hair |
| `Outfit_Female.high.glb` | 2 skinned meshes (`head` + `body`) | 1,894 head / 3,175 body | Same 80-bone rig/rest pose | 67 ARKit facial shapes on head | `f021_body`, `f021_head`; clean skin + head maps in `outfit/` |
| `Outfit_Male.high.glb` | 2 skinned meshes (`head` + `body`) | 1,769 head / 2,466 body | Same 80-bone rig/rest pose | 67 ARKit facial shapes on head | `m021_body`, `m021_head`; clean skin + head maps in `outfit/` |
| Animation packs | — | — | 25 clips (`idle_breathe`, `sit_table_idle`, `wave`, etc.) | — | Shared female/male packs |

Capabilities and limits:

| Feature | Female | Male | Implementation |
| --- | --- | --- | --- |
| Model selection | Yes | Yes | Two Rocketbox adult rigs; clean skinned base bodies extend existing outfit/physics pipeline |
| Body presets + sliders | Yes (procedural) | Yes (procedural) | Smooth rest-pose vertex deformation on the single continuous body mesh, weighted by skin weights and anatomical regions. No authored body morph targets exist. |
| Chest volume/width/projection | Yes (female) | Limited | Smooth Gaussian chest weights on continuous mesh; no seams/cuts. Male uses same pipeline with conservative range. |
| Height/leg/arm proportions | Yes | Yes | Rest-pose proportion deformation; animation skeleton and expressions remain compatible |
| Skin tone / undertone | Yes | Yes | Recolours the clean skin texture per-channel (preserves photographic shading) on body and head separately |
| Eye colour | Yes | Yes | Recolours iris pixels in the existing eyeball texture island while preserving sclera/pupil highlights |
| Lip makeup | Yes | Yes | Optional tint on existing lip texture pixels |
| Facial shape sliders (jaw, cheeks, eyes, nose, lips) | No | No | **No facial-shape blendshapes exist**; the 67 targets are expression/viseme shapes. Not exposed as fake sliders. Requires new authored blend shapes or a parametric face mesh. |
| Hairstyle geometry (bob, bun, ponytail, wavy, etc.) | No | No | Hair is baked into the head texture/mesh; no modular hair meshes exist. Only hair colour/highlights are exposed. Requires rigged hair cards/mesh assets. |
| Clothing catalogue | Yes (painted) | Yes (painted) | Extends existing body-surface outfit painter with modular tops/bottoms/categories/colours. Garments conform exactly to body deformation with no clipping; separate draped cloth meshes require new assets. |
| Swimwear / underwear | Yes | Yes (adapted coverage) | Non-explicit coverage mapped through existing outfit painter; follows configured body proportions |
| Accessories | Yes | Yes | Procedural low-poly glasses, earrings, necklace, bracelet, watch, hair clip and hats attached to skeleton bones (head/neck/wrist) |
| Soft-body physics | Yes | Yes | Existing NatuPy port reuses the same character body; chest volume from body config selects nearest supported volume table |
| Idle/sit/gestures/expressions/voice | Yes | Yes | Same 80-bone skeleton, 67 face morphs and clip packs; seated lower-body filter unchanged |

Missing assets / follow-up: authored body-shape blend shapes, facial-shape blend shapes, modular rigged hair meshes, and separate skinned garment meshes with cloth variants. These are documented in the studio UI where relevant instead of exposing non-functional controls.

## 2. Architecture

- **Configuration (`@maju-ng/shared-types` + `@maju-ng/avatar-system`)**: versioned `AvatarConfig` v2 with nested `appearance`, `bodyParams`, `hair`, `outfit`, `accessories`; legacy flat fields kept in sync for backwards compatibility. Client and server both run `normalizeAvatarConfig`; all values are allow-listed ids or clamped numbers.
- **Rendering**: `RocketboxAvatar3D` renders the clean `Outfit_Female` / `Outfit_Male` skinned base (same skeleton as the original presets), with:
  - `characterBody.ts`: cached rest-pose regions/skinning inverses, procedural body-proportion deformation, and dynamic attribute updates on slider changes.
  - `rocketboxOutfit.ts`: generalised outfit/skin paint pipeline, head texture retint (skin/hair/eyes/lips), generated texture disposal.
  - `CharacterAccessories3D.tsx`: procedural bone-attached accessories.
  - Existing face expressions, gestures/dances, seated pose, voice, and NatuPy physics remain intact.
- **UI**: dedicated `/avatar` Character Studio with full-body interactive preview (rotate/pinch/wheel, front/side/rear shortcuts), category navigation, collapsible mobile panels, sliders/presets/swatches, randomise/reset, saved outfits, live summary, Save/Cancel. Lobby `AvatarSheet` keeps compact in-room editing and sends changes to the room.
- **Presets/persistence**: 3 starting presets per model, appearance presets, saved outfits in local storage, reset-to-preset, randomisation helpers. Profile/session persistence uses existing `majung.profile.v1` with normalisation/migration.
- **Multiplayer**: lobby profiles still flow through existing `normalizeAvatarConfig` on join and profile updates; compact ids/clamped numbers sync exact customised characters.

## 3. Verification plan

- Unit tests: config validation/migration/ranges/allow-lists, model/outfit compatibility, body parameter ranges, outfit painter coverage, randomisation determinism, storage round-trip/saved outfits, multiplayer profile normalisation.
- Existing engine/rules/server/avatar/voice tests and workspace typecheck.
- Browser visual checks (Chromium/Xvfb): Character Studio desktop + mobile portrait, front/side/rear views, body presets, skin/hair/eye/lip changes, outfits, accessories, expressions, reactions/dance and sitting pose, table rendering with customised avatars, save/cancel/randomise/reset.
- Production web build (`next build --webpack`). No production deployment.
