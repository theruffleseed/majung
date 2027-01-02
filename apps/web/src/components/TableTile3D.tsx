import type { TileKind } from "@maju-ng/shared-types";
import {
  getBlankFaceMaterial,
  getFaceMaterial,
  getGreenBackMaterial,
  getGreenBodyMaterial,
  getIvoryBodyMaterial,
  type TileFaceMaterialMode,
} from "@/lib/tileTexture";
import { getRoundedBoxGeometry, getTilePlaneGeometry } from "@/lib/tileGeometry";
import {
  TILE_BACK_THICKNESS,
  TILE_BEVEL_RADIUS,
  TILE_FACE_THICKNESS,
  TILE_THICKNESS,
  TILE_UPRIGHT_TILT,
} from "@/lib/tableLayout";

export type TileOrientation = "flat" | "upright";

function materialMode(selected: boolean, dimmed: boolean): TileFaceMaterialMode {
  if (selected) return "selected";
  if (dimmed) return "dimmed";
  return "normal";
}

/**
 * Physical two-layer mahjong tile:
 * - ivory/porcelain face layer on the front/top
 * - deep jade-green resin back layer forming the visible back and lower side stripe
 * - rounded bevels and glossy clearcoat on both layers
 *
 * `position` is the base contact point on the table. Flat tiles rest on their
 * green back; upright tiles stand on their long edge with faces toward local +Z.
 */
export function TableTile({
  kind,
  position,
  rotationY = 0,
  width,
  depth,
  height = TILE_THICKNESS,
  orientation = "flat",
  faceDown = false,
  lifted = false,
  dimmed = false,
  selected = false,
}: {
  kind?: TileKind;
  position: [number, number, number];
  rotationY?: number;
  width: number;
  depth: number;
  height?: number;
  orientation?: TileOrientation;
  faceDown?: boolean;
  lifted?: boolean;
  dimmed?: boolean;
  selected?: boolean;
}) {
  const mode = materialMode(selected, dimmed);
  const thickness = height;
  const faceThickness = Math.max(0.006, Math.min(TILE_FACE_THICKNESS, thickness * 0.38));
  const backThickness = Math.max(0.006, thickness - faceThickness);
  const radius = Math.min(TILE_BEVEL_RADIUS, thickness * 0.24, width * 0.24, depth * 0.24);

  const greenGeometry = getRoundedBoxGeometry(width, backThickness, depth, radius, 1);
  const ivoryGeometry = getRoundedBoxGeometry(width, faceThickness, depth, radius, 1);
  const insetWidth = Math.max(0.01, width - radius * 1.5);
  const insetDepth = Math.max(0.01, depth - radius * 1.5);
  const facePlane = getTilePlaneGeometry(insetWidth, insetDepth);

  const ivoryMaterial = getIvoryBodyMaterial(mode);
  const greenMaterial = getGreenBodyMaterial(mode);
  const faceMaterial = faceDown
    ? null
    : kind
      ? getFaceMaterial(kind, mode)
      : getBlankFaceMaterial(mode);
  const backMaterial = getGreenBackMaterial();

  // Slab centres in tile-local coordinates, centred around the tile midplane.
  const greenY = -thickness / 2 + backThickness / 2;
  const ivoryY = thickness / 2 - faceThickness / 2;
  const overlayGap = 0.0006;

  // Orientation: nominal assembly has its face normal on +Y.
  // - flat, face-up: face +Y.
  // - flat, face-down: flipped 180° around X so the green back is +Y.
  // - upright: rotate +90° around X (minus a small backward lean) so the face
  //   points to local +Z and the tile rests on its bottom long edge.
  const uprightAngle = Math.PI / 2 - TILE_UPRIGHT_TILT;
  const rotationX = orientation === "upright"
    ? uprightAngle
    : faceDown
      ? Math.PI
      : 0;
  const lift = lifted ? thickness * (orientation === "upright" ? 0.85 : 0.65) : 0;
  const restY = orientation === "upright"
    ? (thickness / 2) * Math.cos(uprightAngle) + (depth / 2) * Math.sin(uprightAngle)
    : thickness / 2;

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <group position={[0, restY + lift, 0]} rotation={[rotationX, 0, 0]}>
        {/* Jade-green resin back layer */}
        <mesh
          geometry={greenGeometry}
          material={greenMaterial}
          position={[0, greenY, 0]}
          castShadow={false}
          receiveShadow={false}
          dispose={null}
        />
        {/* Ivory porcelain face layer */}
        <mesh
          geometry={ivoryGeometry}
          material={ivoryMaterial}
          position={[0, ivoryY, 0]}
          castShadow={false}
          receiveShadow={false}
          dispose={null}
        />
        {/* Printed/engraved face artwork flush with the flat top */}
        {faceMaterial ? (
          <mesh
            geometry={facePlane}
            material={faceMaterial}
            position={[0, thickness / 2 + overlayGap, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            dispose={null}
          />
        ) : null}
        {/* Jade back motif on the exterior of the green layer */}
        <mesh
          geometry={facePlane}
          material={backMaterial}
          position={[0, -thickness / 2 - overlayGap, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          dispose={null}
        />
      </group>
    </group>
  );
}
