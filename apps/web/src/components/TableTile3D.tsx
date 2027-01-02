import type { TileKind } from "@maju-ng/shared-types";
import { getBackTexture, getFaceTexture } from "@/lib/tileTexture";

export function TableTile({
  kind,
  position,
  rotationY = 0,
  width,
  depth,
  height = 0.056,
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
  faceDown?: boolean;
  lifted?: boolean;
  dimmed?: boolean;
  selected?: boolean;
}) {
  const texture = faceDown || !kind ? getBackTexture() : getFaceTexture(kind);
  const bodyColor = faceDown ? "#d9cdb4" : selected ? "#f5ead2" : "#e6dcc7";
  const faceTint = dimmed ? "#8f897c" : selected ? "#fffaf0" : "#ffffff";
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, height / 2, 0]}>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial color={bodyColor} roughness={0.9} />
      </mesh>
      <mesh position={[0, height + (lifted ? height * 0.3 : 0.002), 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width * 0.95, depth * 0.95]} />
        <meshStandardMaterial map={texture} color={faceTint} roughness={0.82} />
      </mesh>
    </group>
  );
}
