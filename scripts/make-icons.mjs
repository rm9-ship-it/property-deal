// Draws the app icons (three fanned property cards on felt) as PNGs, with no
// image libraries: a tiny rasteriser plus a PNG encoder on top of zlib.
// Run: node scripts/make-icons.mjs  â†’ writes packages/client/public/icons/*.png
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'client', 'public', 'icons');

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const FELT = hex('#134240');
const FELT_LIGHT = hex('#1c5754');
const PAPER = hex('#fbf7ec');
const EDGE = hex('#0c2d2c');
const CARDS = [
  { band: hex('#d93a3a'), angle: -14, dx: -0.17, dy: 0.03 },
  { band: hex('#2b4aa8'), angle: 14, dx: 0.17, dy: 0.03 },
  { band: hex('#2e9e5b'), angle: 0, dx: 0, dy: -0.04 },
];

/** Signed distance to a rounded rectangle centred on the origin. */
function roundRect(x, y, hw, hh, r) {
  const qx = Math.abs(x) - hw + r;
  const qy = Math.abs(y) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Colour of one point in unit space (0..1), for the full-bleed or rounded variant. */
function shade(u, v, { scale, rounded }) {
  // Background: felt with a soft highlight at the top.
  if (rounded && roundRect(u - 0.5, v - 0.5, 0.5, 0.5, 0.2) > 0) return null;
  const t = Math.min(1, Math.hypot(u - 0.5, v - 0.15) / 0.9);
  let px = FELT_LIGHT.map((c, i) => c + (FELT[i] - c) * t);

  // Cards, back to front; later cards cover earlier ones.
  for (const c of CARDS) {
    const cx = 0.5 + c.dx * scale;
    const cy = 0.5 + c.dy * scale;
    const a = (-c.angle * Math.PI) / 180;
    const x = (u - cx) * Math.cos(a) - (v - cy) * Math.sin(a);
    const y = (u - cx) * Math.sin(a) + (v - cy) * Math.cos(a);
    const hw = 0.17 * scale;
    const hh = 0.24 * scale;
    const d = roundRect(x, y, hw, hh, 0.035 * scale);
    if (d > 0.012 * scale) continue;
    if (d > 0) {
      px = EDGE; // outline
      continue;
    }
    px = y < -hh + 0.15 * scale ? c.band : PAPER;
  }
  return px;
}

function render(size, opts) {
  const ss = 4; // supersampling per axis
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = shade((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size, opts);
          if (!c) continue;
          r += c[0]; g += c[1]; b += c[2]; a += 1;
        }
      }
      const o = (py * size + px) * 4;
      const n = ss * ss;
      rgba[o] = a ? Math.round(r / a) : 0;
      rgba[o + 1] = a ? Math.round(g / a) : 0;
      rgba[o + 2] = a ? Math.round(b / a) : 0;
      rgba[o + 3] = Math.round((a / n) * 255);
    }
  }
  return png(size, rgba);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(outDir, { recursive: true });
const files = [
  // "any" icons: rounded tile, cards fill most of it.
  ['icon-192.png', 192, { scale: 1.12, rounded: true }],
  ['icon-512.png', 512, { scale: 1.12, rounded: true }],
  // Maskable: full-bleed felt, cards kept inside the central safe zone.
  ['maskable-512.png', 512, { scale: 0.86, rounded: false }],
  // iOS adds its own rounded corners, so it gets a full-bleed square too.
  ['apple-touch-icon.png', 180, { scale: 1.05, rounded: false }],
];
for (const [name, size, opts] of files) {
  writeFileSync(join(outDir, name), render(size, opts));
  console.log('wrote', name);
}
