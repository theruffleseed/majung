#!/usr/bin/env node
/**
 * Generates the PWA icons from code so the repo carries no binary art assets.
 * Draws a cream mahjong tile with a five-dot pattern on a deep teal field.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "apps", "web", "public");
mkdirSync(outDir, { recursive: true });

const BG = [31, 90, 82];
const FACE = [248, 242, 228];
const INK = [27, 27, 27];
const RIM = [201, 189, 164];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    pixels.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function roundedRectSdf(px, py, cx, cy, halfW, halfH, radius) {
  const dx = Math.abs(px - cx) - (halfW - radius);
  const dy = Math.abs(py - cy) - (halfH - radius);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  return outside + Math.min(Math.max(dx, dy), 0) - radius;
}

function drawIcon(size, { maskable = false } = {}) {
  const pixels = Buffer.alloc(size * size * 4);
  const ss = 2;
  // Tile rectangle proportions, slightly smaller for maskable safe zone.
  const tileHalfW = size * (maskable ? 0.23 : 0.27);
  const tileHalfH = size * (maskable ? 0.32 : 0.37);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.075;
  const dotRadius = size * (maskable ? 0.035 : 0.04);
  const offsets = [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ].map(([ox, oy]) => [cx + ox * tileHalfW * 0.48, cy + oy * tileHalfH * 0.42]);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss;
          const py = y + (sy + 0.5) / ss;
          let color = BG;
          let alpha = 255;
          if (!maskable) {
            const bgSdf = roundedRectSdf(px, py, cx, cy, size / 2, size / 2, size * 0.22);
            alpha = Math.max(0, Math.min(1, 0.5 - bgSdf));
          }
          const tileSdf = roundedRectSdf(px, py, cx, cy, tileHalfW, tileHalfH, radius);
          if (tileSdf < 0) color = FACE;
          if (tileSdf >= -size * 0.012 && tileSdf < 0) color = RIM;
          let onDot = false;
          for (const [dx, dy] of offsets) {
            const d = Math.hypot(px - dx, py - dy);
            if (d < dotRadius) onDot = true;
            else if (d < dotRadius * 1.55 && d >= dotRadius && Math.hypot(px - dx, py - dy) < dotRadius * 1.55) {
              if (Math.hypot(px - dx, py - dy) > dotRadius * 1.2 && Math.hypot(px - dx, py - dy) < dotRadius * 1.5) {
                color = [160, 150, 130];
              }
            }
          }
          if (tileSdf < 0 && onDot) {
            const inner = offsets.some(([dx, dy]) => Math.hypot(px - dx, py - dy) < dotRadius * 0.5);
            color = inner ? [90, 84, 74] : INK;
          }
          r += color[0] * alpha;
          g += color[1] * alpha;
          b += color[2] * alpha;
          a += alpha;
        }
      }
      const samples = ss * ss;
      const idx = (y * size + x) * 4;
      const alpha = a / samples;
      pixels[idx] = a > 0 ? Math.round(r / a) : 0;
      pixels[idx + 1] = a > 0 ? Math.round(g / a) : 0;
      pixels[idx + 2] = a > 0 ? Math.round(b / a) : 0;
      pixels[idx + 3] = Math.round(alpha);
    }
  }
  return encodePng(size, size, pixels);
}

const outputs = [
  ["icon-192.png", 192, {}],
  ["icon-512.png", 512, {}],
  ["maskable-512.png", 512, { maskable: true }],
  ["apple-touch-icon.png", 180, { maskable: true }],
];

for (const [name, size, options] of outputs) {
  writeFileSync(join(outDir, name), drawIcon(size, options));
}
console.log(`[icons] wrote ${outputs.map(([name]) => name).join(", ")} -> ${outDir}`);
