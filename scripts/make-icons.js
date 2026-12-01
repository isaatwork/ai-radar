// Draws the AI Radar home-screen icons as PNGs (no dependencies). Run: node scripts/make-icons.js
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const PAPER = hex('#f5f8fb'), INK = hex('#13294b'), HI = hex('#ffe45c'), RED = hex('#d7263d'), GRID = hex('#dfe8f1');

function draw(size) {
  const ss = 3; // supersampling for smooth edges
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const c = size / 2;
  const R = size * 0.36, r2 = size * 0.2, stroke = size * 0.045;
  const sweep = Math.atan2(-0.62, 0.78); // up-right
  const blip = [c + size * 0.19, c - size * 0.15];
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss, py = y + (sy + 0.5) / ss;
          const dx = px - c, dy = py - c, d = Math.hypot(dx, dy);
          let col = (px % (size / 8) < size / 160 || py % (size / 8) < size / 160) ? GRID : PAPER;
          if (d < R) col = HI;
          if (Math.abs(d - R) < stroke / 2 || Math.abs(d - r2) < stroke / 2) col = INK;
          // sweep line from centre
          const t = (dx * Math.cos(sweep) + dy * Math.sin(sweep));
          const perp = Math.abs(-dx * Math.sin(sweep) + dy * Math.cos(sweep));
          if (t > 0 && t < R && perp < stroke / 2) col = INK;
          if (d < stroke * 0.9) col = INK;
          if (Math.hypot(px - blip[0], py - blip[1]) < size * 0.05) col = RED;
          acc[0] += col[0]; acc[1] += col[1]; acc[2] += col[2];
        }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = acc[0] / (ss * ss); raw[o + 1] = acc[1] / (ss * ss); raw[o + 2] = acc[2] / (ss * ss); raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const s of [180, 192, 512]) writeFileSync(new URL(`../public/icon-${s}.png`, import.meta.url), draw(s));
console.log('icons written');
