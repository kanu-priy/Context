// Generates clean, valid RGBA PNG icons for Chrome MV3 matching the Context circular leaf emblem.
import { mkdirSync, writeFileSync } from 'fs';
import { deflateSync } from 'zlib';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = join(__dirname, '..', 'public', 'icons');
mkdirSync(iconsDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', deflateSync(raw)),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function blend(bg, fg, alpha) {
  return [
    Math.round(bg[0] * (1 - alpha) + fg[0] * alpha),
    Math.round(bg[1] * (1 - alpha) + fg[1] * alpha),
    Math.round(bg[2] * (1 - alpha) + fg[2] * alpha),
    255
  ];
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const cream = [251, 248, 243, 255];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      const dx = nx - 0.5;
      const dy = ny - 0.5;
      const r = Math.hypot(dx, dy);

      if (r > 0.48) {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
        continue;
      }

      // Subtle forest-green gradient
      const t = Math.min(1, Math.max(0, (nx + ny) * 0.5));
      const base = [
        Math.round(53 * (1 - t) + 27 * t),
        Math.round(121 * (1 - t) + 72 * t),
        Math.round(90 * (1 - t) + 52 * t),
        255
      ];

      let color = base;

      // Leaf blade diagonal almond shape from bottom-left (0.34, 0.70) to top-right (0.72, 0.28)
      const lx = nx - 0.52;
      const ly = ny - 0.50;
      const rotX = lx * 0.7071 - ly * 0.7071;
      const rotY = lx * 0.7071 + ly * 0.7071;
      // Almond curve
      const leafDist = Math.abs(rotY) / 0.14 + (rotX * rotX) / (0.26 * 0.26);
      if (leafDist <= 1.0 && leafDist >= 0.52) {
        color = cream;
      } else if (leafDist < 0.52) {
        color = blend(base, cream, 0.28);
      }

      // Central stem line
      if (Math.abs(rotY) < 0.038 && rotX > -0.26 && rotX < 0.16) {
        color = cream;
      }

      // Small sprout bud on upper-left
      const sx = nx - 0.35;
      const sy = ny - 0.41;
      if ((sx * sx) / (0.075 * 0.075) + (sy * sy) / (0.048 * 0.048) < 1) {
        color = cream;
      }

      buf[idx] = color[0];
      buf[idx + 1] = color[1];
      buf[idx + 2] = color[2];
      buf[idx + 3] = color[3];
    }
  }

  return encodePng(size, size, buf);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(iconsDir, `icon-${size}.png`), renderIcon(size));
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" fill="none">
  <defs>
    <linearGradient id="ctxLeafBg" x1="4" y1="2" x2="32" y2="34" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#35795A" />
      <stop offset="100%" stop-color="#1B4834" />
    </linearGradient>
  </defs>
  <circle cx="18" cy="18" r="17" fill="url(#ctxLeafBg)" />
  <path d="M12.5 25.5C12.5 25.5 13 18.5 17.5 14C20.5 11 25.5 10.5 25.5 10.5C25.5 10.5 25 15.5 22 18.5C17.5 23 12.5 25.5 12.5 25.5Z" stroke="#FBF8F3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="rgba(251,248,243,0.16)" />
  <path d="M12.5 25.5C12.5 25.5 11.2 19.8 14 15.8" stroke="#FBF8F3" stroke-width="1.9" stroke-linecap="round" />
  <path d="M10.2 14.5C11.4 13.8 13.8 14.2 14.6 15.8C13.2 16.7 11 16.2 10.2 14.5Z" fill="#FBF8F3" />
</svg>
`;
writeFileSync(join(iconsDir, 'icon.svg'), svg);
console.log('Generated Context botanical icons in public/icons');
