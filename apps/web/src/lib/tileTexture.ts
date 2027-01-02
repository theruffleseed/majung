import * as THREE from "three";
import type { TileKind } from "@maju-ng/mahjong-engine";
import { dotRank, isDot } from "@maju-ng/mahjong-engine";
import { DOT_LAYOUTS, tileGlyph } from "@maju-ng/ui";

const W = 256;
const H = 352;
const CJK_FONT = "'Noto Sans SC', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";
const FACE_BG = "#f8f2e4";

export type TileFaceMaterialMode = "normal" | "selected" | "dimmed";

const faceTextures = new Map<string, THREE.CanvasTexture>();
const faceMaterials = new Map<string, THREE.MeshPhysicalMaterial>();
let backTexture: THREE.CanvasTexture | null = null;
let backMaterial: THREE.MeshPhysicalMaterial | null = null;
let blankFaceMaterial: THREE.MeshPhysicalMaterial | null = null;
let porcelainBump: THREE.CanvasTexture | null = null;

function makeCanvas(width = W, height = H): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  return { canvas, ctx };
}

function finishTexture(canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = colorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function getPorcelainBump(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (porcelainBump) return porcelainBump;
  const size = 96;
  const { canvas, ctx } = makeCanvas(size, size);
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // Deterministic micro-grain; mid-gray around 128 keeps bump subtle.
      const grain = Math.sin(x * 0.62) * 3 + Math.cos(y * 0.57) * 3 + ((x * 17 + y * 31) % 7) - 3;
      const value = Math.max(0, Math.min(255, Math.round(128 + grain)));
      image.data[i] = value;
      image.data[i + 1] = value;
      image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  porcelainBump = finishTexture(canvas, THREE.NoColorSpace);
  porcelainBump.wrapS = THREE.RepeatWrapping;
  porcelainBump.wrapT = THREE.RepeatWrapping;
  porcelainBump.repeat.set(1, 1.35);
  return porcelainBump;
}

function ivoryBase(ctx: CanvasRenderingContext2D): void {
  const gradient = ctx.createLinearGradient(0, 0, W * 0.35, H);
  gradient.addColorStop(0, "#fffaf0");
  gradient.addColorStop(0.38, "#f8f2e3");
  gradient.addColorStop(0.78, "#efe5d0");
  gradient.addColorStop(1, "#e4d7bf");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  // Gentle ivory/porcelain mottling (deterministic so textures stay cacheable).
  for (let i = 0; i < 46; i++) {
    const x = (i * 97 + 31) % W;
    const y = (i * 151 + 17) % H;
    const r = 1 + ((i * 13) % 4);
    ctx.fillStyle = i % 3 === 0 ? "rgba(255,255,255,0.28)" : "rgba(150,132,100,0.055)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft inner top-left sheen and lower-right shade.
  const sheen = ctx.createLinearGradient(0, 0, W, H);
  sheen.addColorStop(0, "rgba(255,255,255,0.36)");
  sheen.addColorStop(0.42, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(96,76,48,0.07)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  // Rounded bevel border and inset frame.
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(151,131,98,0.9)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(7, 7, W - 14, H - 14, 32);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(17, 17, W - 34, H - 34, 25);
  ctx.stroke();

  ctx.strokeStyle = "rgba(126,105,74,0.32)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(26, 26, W - 52, H - 52, 18);
  ctx.stroke();
}

function dotInk(rank: number): string {
  switch (rank) {
    case 1:
      return "#1f4f8a";
    case 2:
    case 4:
    case 6:
      return "#1f6b3a";
    case 3:
    case 8:
    case 9:
      return "#234f86";
    case 5:
    case 7:
    default:
      return "#b3261e";
  }
}

function drawDot(ctx: CanvasRenderingContext2D, rank: number): void {
  const layout = DOT_LAYOUTS[rank] ?? DOT_LAYOUTS[1];
  const big = rank === 1;
  const color = dotInk(rank);
  const unit = W / 144;
  ctx.lineCap = "round";
  for (const [c, r] of layout) {
    const scaledR = rank === 8 ? (r - 0.25) * 0.86 + 0.25 : r;
    const cx = (c * 44 + 16) * unit;
    const cy = (scaledR * 44 + 24) * unit + (rank === 8 ? 4 : 0);
    const outer = (big ? 41 : 17) * unit;
    const inner = (big ? 24 : 10) * unit;
    const core = (big ? 8 : 3.3) * unit;

    // Debossed shadow + raised highlight ring.
    ctx.beginPath();
    ctx.arc(cx + 1.2, cy + 2, outer, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(40,32,20,0.22)";
    ctx.lineWidth = (big ? 8.5 : 5.6) * unit;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, outer, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = (big ? 8 : 5.2) * unit;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 1, cy - 1, outer - 1.6 * unit, Math.PI * 0.75, Math.PI * 1.55);
    ctx.strokeStyle = "rgba(255,255,255,0.34)";
    ctx.lineWidth = (big ? 2.2 : 1.5) * unit;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, inner, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = (big ? 4 : 3.2) * unit;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, core, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - core * 0.25, cy - core * 0.25, core * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fill();
  }
}

function drawEngravedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight = 700,
): void {
  ctx.font = `${weight} ${size}px ${CJK_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(42,32,20,0.23)";
  ctx.fillText(text, x + size * 0.025, y + size * 0.035);
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.fillText(text, x - size * 0.012, y - size * 0.016);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function drawHint(ctx: CanvasRenderingContext2D, text: string, y: number): void {
  ctx.font = `600 ${Math.round(W * 0.105)}px ${CJK_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(66,56,43,0.68)";
  ctx.fillText(text.toUpperCase(), W / 2, y);
}

function drawFace(ctx: CanvasRenderingContext2D, index: number, ink: string): void {
  const cx = W * 0.5;
  const cy = H * 0.43;
  const r = W * 0.29;
  ctx.strokeStyle = ink;
  ctx.lineWidth = W * 0.042;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx + 1.5, cy + 2.5, r, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(40,32,20,0.2)";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#fffdf7";
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx - r * 0.31, cy - r * 0.22, W * 0.024, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.31, cy - r * 0.22, W * 0.024, 0, Math.PI * 2);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.beginPath();
  if (index === 1) {
    ctx.moveTo(cx - r * 0.35, cy + r * 0.22);
    ctx.quadraticCurveTo(cx, cy + r * 0.52, cx + r * 0.35, cy + r * 0.22);
  } else if (index === 2) {
    ctx.moveTo(cx - r * 0.4, cy + r * 0.28);
    ctx.lineTo(cx + r * 0.4, cy + r * 0.28);
  } else if (index === 3) {
    ctx.moveTo(cx - r * 0.34, cy + r * 0.35);
    ctx.quadraticCurveTo(cx, cy + r * 0.1, cx + r * 0.34, cy + r * 0.35);
  } else {
    ctx.arc(cx, cy + r * 0.24, W * 0.058, 0, Math.PI * 2);
  }
  ctx.stroke();
  drawEngravedText(ctx, String(index), cx, H * 0.79, W * 0.22, ink, 700);
}

function createFaceTexture(tile: TileKind): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas();
  ivoryBase(ctx);
  const glyph = tileGlyph(tile);

  const rank = dotRank(tile);
  if (isDot(tile) && rank !== null) {
    drawDot(ctx, rank);
  } else if (glyph.group === "wind" || glyph.group === "dragon" || glyph.group === "fei") {
    drawEngravedText(ctx, glyph.text, W / 2, glyph.group === "fei" ? H * 0.47 : H * 0.5, W * 0.61, glyph.ink, 700);
    if (glyph.group === "fei") {
      const badgeGradient = ctx.createLinearGradient(0, H * 0.77, 0, H * 0.88);
      badgeGradient.addColorStop(0, "#f8e9e1");
      badgeGradient.addColorStop(1, "#ecd5cb");
      ctx.fillStyle = badgeGradient;
      ctx.beginPath();
      ctx.roundRect(W * 0.15, H * 0.78, W * 0.7, H * 0.105, 14);
      ctx.fill();
      ctx.strokeStyle = "rgba(138,47,60,0.45)";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      drawEngravedText(ctx, "FEI", W / 2, H * 0.835, W * 0.14, glyph.ink, 700);
    } else if (glyph.hint) {
      drawHint(ctx, glyph.hint, H * 0.82);
    }
  } else if (glyph.group === "flower" || glyph.group === "season" || glyph.group === "animal") {
    drawEngravedText(ctx, glyph.text, W / 2, H * 0.44, W * 0.56, glyph.ink, 700);
    drawHint(ctx, glyph.hint ?? "", H * 0.8);
  } else if (glyph.group === "face") {
    drawFace(ctx, Number(tile.slice(1)), glyph.ink);
  }

  return finishTexture(canvas);
}

function createBackTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas();
  const gradient = ctx.createLinearGradient(0, 0, W * 0.4, H);
  gradient.addColorStop(0, "#247763");
  gradient.addColorStop(0.35, "#15604f");
  gradient.addColorStop(0.75, "#0f4e41");
  gradient.addColorStop(1, "#0a3c32");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  // Subtle diagonal resin sheen.
  const sheen = ctx.createLinearGradient(0, 0, W, H);
  sheen.addColorStop(0, "rgba(255,255,255,0.16)");
  sheen.addColorStop(0.35, "rgba(255,255,255,0.02)");
  sheen.addColorStop(1, "rgba(0,0,0,0.16)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  // Moulded border and recessed back panel.
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(6,40,33,0.7)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(8, 8, W - 16, H - 16, 32);
  ctx.stroke();
  ctx.strokeStyle = "rgba(91,166,148,0.4)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(19, 19, W - 38, H - 38, 24);
  ctx.stroke();

  // Embossed double-diamond motif with a quiet cloud/fret centre.
  ctx.save();
  ctx.translate(W / 2, H / 2);
  const drawDiamond = (radius: number, stroke: string, lineWidth: number, dy = 0) => {
    ctx.beginPath();
    ctx.moveTo(0, -radius + dy);
    ctx.lineTo(radius * 0.74, dy);
    ctx.lineTo(0, radius + dy);
    ctx.lineTo(-radius * 0.74, dy);
    ctx.closePath();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  };
  drawDiamond(W * 0.34, "rgba(0,0,0,0.2)", 7, 3);
  drawDiamond(W * 0.34, "rgba(82,160,140,0.42)", 4);
  drawDiamond(W * 0.22, "rgba(123,196,177,0.32)", 3);
  ctx.beginPath();
  ctx.arc(0, 0, W * 0.055, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(120,193,174,0.35)";
  ctx.fill();
  ctx.strokeStyle = "rgba(5,35,29,0.4)";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Corner fret marks.
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * W * 0.27, sy * H * 0.27);
      ctx.lineTo(sx * W * 0.35, sy * H * 0.27);
      ctx.lineTo(sx * W * 0.35, sy * H * 0.35);
      ctx.strokeStyle = "rgba(116,189,171,0.28)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  ctx.restore();
  return finishTexture(canvas);
}

/** Cached face texture for a tile kind. Call from browser code only. */
export function getFaceTexture(tile: TileKind): THREE.CanvasTexture {
  let texture = faceTextures.get(tile);
  if (!texture) {
    texture = createFaceTexture(tile);
    faceTextures.set(tile, texture);
  }
  return texture;
}

export function getBackTexture(): THREE.CanvasTexture {
  if (!backTexture) backTexture = createBackTexture();
  return backTexture;
}

function porcelainBumpOptions() {
  const bump = getPorcelainBump();
  return bump ? { bumpMap: bump, bumpScale: 0.0018 } : {};
}

export function getFaceMaterial(tile: TileKind, mode: TileFaceMaterialMode = "normal"): THREE.MeshPhysicalMaterial {
  const key = `${tile}:${mode}`;
  let material = faceMaterials.get(key);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({
      map: getFaceTexture(tile),
      color: mode === "dimmed" ? "#8b8375" : mode === "selected" ? "#fff9e8" : "#ffffff",
      roughness: 0.3,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.16,
      envMapIntensity: 0.9,
      emissive: mode === "selected" ? new THREE.Color("#392d17") : new THREE.Color("#000000"),
      emissiveIntensity: mode === "selected" ? 0.1 : 0,
      ...porcelainBumpOptions(),
    });
    faceMaterials.set(key, material);
  }
  return material;
}

/** Blank ivory face for face-down/opponent-hidden tiles (no face kind is revealed). */
export function getBlankFaceMaterial(mode: TileFaceMaterialMode = "normal"): THREE.MeshPhysicalMaterial {
  if (mode === "normal" && blankFaceMaterial) return blankFaceMaterial;
  const material = new THREE.MeshPhysicalMaterial({
    color: mode === "dimmed" ? "#928b7d" : "#f4ecd9",
    roughness: 0.34,
    metalness: 0.01,
    clearcoat: 0.42,
    clearcoatRoughness: 0.2,
    envMapIntensity: 0.8,
    ...porcelainBumpOptions(),
  });
  if (mode === "normal") blankFaceMaterial = material;
  return material;
}

export function getGreenBackMaterial(): THREE.MeshPhysicalMaterial {
  if (!backMaterial) {
    backMaterial = new THREE.MeshPhysicalMaterial({
      map: getBackTexture(),
      color: "#ffffff",
      roughness: 0.34,
      metalness: 0.03,
      clearcoat: 0.5,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.85,
      ...porcelainBumpOptions(),
    });
  }
  return backMaterial;
}

const bodyMaterials = new Map<string, THREE.MeshPhysicalMaterial>();

function getBodyMaterial(kind: "ivory" | "green", mode: TileFaceMaterialMode): THREE.MeshPhysicalMaterial {
  const key = `${kind}:${mode}`;
  let material = bodyMaterials.get(key);
  if (!material) {
    const baseColor = kind === "ivory"
      ? (mode === "dimmed" ? "#d6cdbb" : mode === "selected" ? "#fff8e6" : "#f2e9d6")
      : (mode === "dimmed" ? "#0d3b32" : mode === "selected" ? "#186654" : "#115346");
    material = new THREE.MeshPhysicalMaterial({
      color: baseColor,
      roughness: 0.3,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.16,
      envMapIntensity: 0.9,
      emissive: mode === "selected" ? new THREE.Color("#2b2111") : new THREE.Color("#000000"),
      emissiveIntensity: mode === "selected" ? 0.06 : 0,
      ...porcelainBumpOptions(),
    });
    bodyMaterials.set(key, material);
  }
  return material;
}

export function getIvoryBodyMaterial(mode: TileFaceMaterialMode = "normal"): THREE.MeshPhysicalMaterial {
  return getBodyMaterial("ivory", mode);
}

export function getGreenBodyMaterial(mode: TileFaceMaterialMode = "normal"): THREE.MeshPhysicalMaterial {
  return getBodyMaterial("green", mode);
}
