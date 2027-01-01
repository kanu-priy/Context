import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const MANIFEST_PATH = path.join(ROOT_DIR, 'public', 'manifest.json');

function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const zipName = `context-extension-v${manifest.version}.zip`;
  const zipPath = path.join(ROOT_DIR, zipName);

  // 1. Build and package a strictly MV3-clean extension ZIP (never embeds /_vercel/insights).
  console.log('Step 1/3: Building clean Chrome extension package...');
  execSync('npm run package', {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: { ...process.env, CONTEXT_EXT_BUILD: '1' }
  });

  if (!fs.existsSync(zipPath)) {
    throw new Error(`Expected extension archive missing after package step: ${zipPath}`);
  }

  // 2. Rebuild hosted web assets (on Vercel this injects cookie-free /_vercel/insights/script.js).
  console.log('Step 2/3: Building hosted web assets...');
  execSync('npm run build', {
    cwd: ROOT_DIR,
    stdio: 'inherit'
  });

  // 3. Expose the clean extension ZIP at /downloads/<zipName> inside dist/ for direct download.
  const downloadsDir = path.join(DIST_DIR, 'downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });
  const hostedZipPath = path.join(downloadsDir, zipName);
  fs.copyFileSync(zipPath, hostedZipPath);

  const bytes = fs.statSync(hostedZipPath).size;
  console.log(`Step 3/3: Prepared web download at dist/downloads/${zipName} (${(bytes / 1024).toFixed(1)} KB)`);
}

main();
