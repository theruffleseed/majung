import * as THREE from "three";

/**
 * Cached rounded/beveled box geometry for mahjong tiles and furniture pieces.
 * Adapted from three-stdlib's MIT-licensed RoundedBoxGeometry, trimmed to the
 * fields we need. Geometry is shared per dimension key to keep tile draw setup
 * allocation-free and mobile-friendly.
 */
const cache = new Map<string, THREE.BufferGeometry>();

function roundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius: number,
  segments: number,
): THREE.BufferGeometry {
  const seg = Math.max(1, Math.round(segments)) * 2 + 1;
  const r = Math.min(width / 2, height / 2, depth / 2, radius);
  const geometry = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const nonIndexed = geometry.toNonIndexed();
  geometry.dispose();
  const box = new THREE.Vector3(width, height, depth).divideScalar(2).subScalar(r);
  const position = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const faceDir = new THREE.Vector3();
  const positions = nonIndexed.attributes.position as THREE.BufferAttribute;
  const normals = nonIndexed.attributes.normal as THREE.BufferAttribute;
  const uvs = nonIndexed.attributes.uv as THREE.BufferAttribute;
  const posArr = positions.array as Float32Array;
  const normArr = normals.array as Float32Array;
  const uvArr = uvs.array as Float32Array;
  const faceTris = posArr.length / 6;
  const halfSegment = 0.5 / seg;

  const getUv = (
    dir: THREE.Vector3,
    n: THREE.Vector3,
    uvAxis: "x" | "y" | "z",
    projectionAxis: "x" | "y" | "z",
    sideLength: number,
  ): number => {
    const projected = normal.copy(n);
    projected[projectionAxis] = 0;
    projected.normalize();
    const totArcLength = (2 * Math.PI * r) / 4;
    const centerLength = Math.max(sideLength - 2 * r, 0);
    const halfArc = Math.PI / 4;
    const arcUvRatio = (0.5 * totArcLength) / (totArcLength + centerLength);
    const arcAngleRatio = 1 - projected.angleTo(dir) / halfArc;
    if (Math.sign(projected[uvAxis]) === 1) return arcAngleRatio * arcUvRatio;
    const lenUv = centerLength / (totArcLength + centerLength);
    return lenUv + arcUvRatio + arcUvRatio * (1 - arcAngleRatio);
  };

  for (let i = 0, j = 0; i < posArr.length; i += 3, j += 2) {
    position.fromArray(posArr, i);
    normal.copy(position);
    normal.x -= Math.sign(normal.x) * halfSegment;
    normal.y -= Math.sign(normal.y) * halfSegment;
    normal.z -= Math.sign(normal.z) * halfSegment;
    normal.normalize();
    posArr[i] = box.x * Math.sign(position.x) + normal.x * r;
    posArr[i + 1] = box.y * Math.sign(position.y) + normal.y * r;
    posArr[i + 2] = box.z * Math.sign(position.z) + normal.z * r;
    normArr[i] = normal.x;
    normArr[i + 1] = normal.y;
    normArr[i + 2] = normal.z;

    const side = Math.floor(i / faceTris);
    switch (side) {
      case 0:
        faceDir.set(1, 0, 0);
        uvArr[j] = getUv(faceDir, normal, "z", "y", depth);
        uvArr[j + 1] = 1 - getUv(faceDir, normal, "y", "z", height);
        break;
      case 1:
        faceDir.set(-1, 0, 0);
        uvArr[j] = 1 - getUv(faceDir, normal, "z", "y", depth);
        uvArr[j + 1] = 1 - getUv(faceDir, normal, "y", "z", height);
        break;
      case 2:
        faceDir.set(0, 1, 0);
        uvArr[j] = 1 - getUv(faceDir, normal, "x", "z", width);
        uvArr[j + 1] = getUv(faceDir, normal, "z", "x", depth);
        break;
      case 3:
        faceDir.set(0, -1, 0);
        uvArr[j] = 1 - getUv(faceDir, normal, "x", "z", width);
        uvArr[j + 1] = 1 - getUv(faceDir, normal, "z", "x", depth);
        break;
      case 4:
        faceDir.set(0, 0, 1);
        uvArr[j] = 1 - getUv(faceDir, normal, "x", "y", width);
        uvArr[j + 1] = 1 - getUv(faceDir, normal, "y", "x", height);
        break;
      default:
        faceDir.set(0, 0, -1);
        uvArr[j] = getUv(faceDir, normal, "x", "y", width);
        uvArr[j + 1] = 1 - getUv(faceDir, normal, "y", "x", height);
        break;
    }
  }

  nonIndexed.setIndex(null);
  positions.needsUpdate = true;
  normals.needsUpdate = true;
  uvs.needsUpdate = true;
  nonIndexed.computeBoundingBox();
  nonIndexed.computeBoundingSphere();
  return nonIndexed;
}

export function getRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius: number,
  segments = 1,
): THREE.BufferGeometry {
  const key = `${width.toFixed(4)}:${height.toFixed(4)}:${depth.toFixed(4)}:${radius.toFixed(4)}:${segments}`;
  let geometry = cache.get(key);
  if (!geometry) {
    geometry = roundedBoxGeometry(width, height, depth, radius, segments);
    cache.set(key, geometry);
  }
  return geometry;
}

const planeCache = new Map<string, THREE.PlaneGeometry>();

/** Shared unit-tile face/back plane geometry, sized to the tile's flat top region. */
export function getTilePlaneGeometry(width: number, depth: number): THREE.PlaneGeometry {
  const key = `${width.toFixed(4)}:${depth.toFixed(4)}`;
  let geometry = planeCache.get(key);
  if (!geometry) {
    geometry = new THREE.PlaneGeometry(width, depth);
    planeCache.set(key, geometry);
  }
  return geometry;
}
