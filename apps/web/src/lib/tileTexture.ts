import * as THREE from "three";
import type { TileKind } from "@maju-ng/mahjong-engine";
import { dotRank, isDot } from "@maju-ng/mahjong-engine";
import { DOT_LAYOUTS, tileGlyph } from "@maju-ng/ui";

const W = 144;
const H = 200;
const CJK_FONT = "'Noto Sans SC', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";
const FACE_BG = "#f8f2e4";
const FACE_RIM = "#c9bda4";

let backTexture: THREE.CanvasTexture | null = null;
const faceTextures = new Map<string, THREE.CanvasTexture>();

function makeCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  return { canvas, ctx };
}

function finish(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function roundedTileBase(ctx: CanvasRenderingContext2D, fill: string, rim: string): void {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(3, 3, W - 6, H - 6, 16);
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(10, 10, W - 20, H - 20, 11);
  ctx.stroke();
}

function drawDot(ctx: CanvasRenderingContext2D, rank: number, ink: string): void {
  const layout = DOT_LAYOUTS[rank] ?? DOT_LAYOUTS[1];
  const big = rank === 1;
  for (const [c, r] of layout) {
    const scaledR = rank === 8 ? (r - 0.25) * 0.86 + 0.25 : r;
    const cx = c * 44 + 16;
    const cy = scaledR * 44 + 24;
    ctx.beginPath();
    ctx.arc(cx, cy, big ? 40 : 16.8, 0, Math.PI * 2);
    ctx.strokeStyle = ink;
    ctx.lineWidth = big ? 8 : 5.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, big ? 24 : 10, 0, Math.PI * 2);
    ctx.lineWidth = big ? 4 : 3.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, big ? 8 : 3.2, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
  }
}

function drawCenteredText(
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
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function drawFace(ctx: CanvasRenderingContext2D, index: number, ink: string): void {
  ctx.strokeStyle = ink;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(72, 84, 40, 0, Math.PI * 2);
  ctx.fillStyle = "#fffdf7";
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(56, 78, 4, 0, Math.PI * 2);
  ctx.arc(88, 78, 4, 0, Math.PI * 2);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.beginPath();
  if (index === 1) {
    ctx.moveTo(58, 98);
    ctx.quadraticCurveTo(72, 110, 86, 98);
  } else if (index === 2) {
    ctx.moveTo(56, 100);
    ctx.lineTo(88, 100);
  } else if (index === 3) {
    ctx.moveTo(58, 104);
    ctx.quadraticCurveTo(72, 92, 86, 104);
  } else {
    ctx.arc(72, 98, 8, 0, Math.PI * 2);
  }
  ctx.stroke();
  drawCenteredText(ctx, String(index), 72, 160, 44, ink, 700);
}

function createFaceTexture(tile: TileKind): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas();
  roundedTileBase(ctx, FACE_BG, FACE_RIM);
  const glyph = tileGlyph(tile);

  const rank = dotRank(tile);
  if (isDot(tile) && rank !== null) {
    drawDot(ctx, rank, glyph.ink);
  } else if (glyph.group === "wind" || glyph.group === "dragon" || glyph.group === "fei") {
    drawCenteredText(ctx, glyph.text, 72, glyph.group === "fei" ? 98 : 106, 88, glyph.ink, 700);
    if (glyph.group === "fei") {
      ctx.fillStyle = "#f3e0dc";
      ctx.beginPath();
      ctx.roundRect(20, 160, 104, 26, 6);
      ctx.fill();
      drawCenteredText(ctx, "FEI", 72, 173, 20, glyph.ink, 700);
    } else if (glyph.hint) {
      drawCenteredText(ctx, glyph.hint.toUpperCase(), 72, 172, 18, "rgba(60,56,48,0.65)", 600);
    }
  } else if (glyph.group === "flower" || glyph.group === "season" || glyph.group === "animal") {
    drawCenteredText(ctx, glyph.text, 72, 86, 82, glyph.ink, 700);
    drawCenteredText(ctx, (glyph.hint ?? "").toUpperCase(), 72, 160, 18, "rgba(60,56,48,0.7)", 600);
  } else if (glyph.group === "face") {
    drawFace(ctx, Number(tile.slice(1)), glyph.ink);
  }

  return finish(canvas);
}

function createBackTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas();
  roundedTileBase(ctx, "#e9dfc9", FACE_RIM);
  ctx.fillStyle = "#1f5a52";
  ctx.beginPath();
  ctx.roundRect(10, 10, W - 20, H - 20, 11);
  ctx.fill();
  ctx.strokeStyle = "#3d8a7e";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(21, 21, W - 42, H - 42, 8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(72, 48);
  ctx.lineTo(98, 100);
  ctx.lineTo(72, 152);
  ctx.lineTo(46, 100);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(72, 100, 9, 0, Math.PI * 2);
  ctx.fillStyle = "#3d8a7e";
  ctx.fill();
  return finish(canvas);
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
