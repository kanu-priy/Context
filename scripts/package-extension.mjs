import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function buildCrc32Table() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = buildCrc32Table();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(dir, baseDir = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (dir === baseDir && entry.name === 'downloads') continue;
      out.push(...collectFiles(full, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      out.push({ full, rel });
    }
  }
  return out;
}

function createDeterministicZip(files, outZipPath) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  // Fixed MS-DOS timestamp (2026-12-16 00:00:00) for reproducible archive output
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 16;

  for (const file of files) {
    const raw = fs.readFileSync(file.full);
    const compressed = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = compressed.length < raw.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? compressed : raw;
    const sum = crc32(raw);
    const nameBuf = Buffer.from(file.rel, 'utf8');

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(sum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(sum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(outZipPath, Buffer.concat([...localParts, centralDirBuf, eocd]));
}

function main() {
  const manifestPath = path.join(DIST_DIR, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Production bundle missing at ${manifestPath}. Run npm run build first.`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.manifest_version !== 3) {
    throw new Error(`Expected manifest_version 3, got ${manifest.manifest_version}`);
  }
  if (!manifest.content_security_policy?.extension_pages) {
    throw new Error('Production manifest.json must define strict extension_pages content_security_policy.');
  }

  const files = collectFiles(DIST_DIR);
  const required = [
    'manifest.json',
    'background.js',
    'index.html',
    'popup.html',
    'sidepanel.html',
    'landing.html',
    'privacy.html',
    'theme-boot.js',
    'icons/icon-16.png',
    'icons/icon-48.png',
    'icons/icon-128.png'
  ];

  const relSet = new Set(files.map((f) => f.rel));
  for (const req of required) {
    if (!relSet.has(req)) {
      throw new Error(`Missing required production bundle file: ${req}`);
    }
  }

  // Assert zero Vite dev-server strings in built assets
  for (const f of files) {
    if (f.rel.endsWith('.js') || f.rel.endsWith('.html')) {
      const content = fs.readFileSync(f.full, 'utf8');
      if (content.includes('@vite/client') || content.includes('localhost:5173')) {
        throw new Error(`Development server reference leaked into production artifact: ${f.rel}`);
      }
      if (content.includes('/_vercel/insights')) {
        throw new Error(`Hosted web analytics script leaked into Chrome extension package: ${f.rel}`);
      }
    }
  }

  const zipName = `context-extension-v${manifest.version}.zip`;
  const zipPath = path.join(ROOT_DIR, zipName);
  createDeterministicZip(files, zipPath);

  const zipBuf = fs.readFileSync(zipPath);
  if (zipBuf.length < 1000 || zipBuf.readUInt32LE(0) !== 0x04034b50) {
    throw new Error(`Generated zip archive failed signature verification: ${zipPath}`);
  }

  console.log(
    `PACKAGED & VERIFIED: ${zipName} (${zipBuf.length} bytes, ${files.length} entries, MV3 v${manifest.version})`
  );
}

main();
