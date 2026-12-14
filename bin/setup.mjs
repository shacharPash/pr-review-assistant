import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, constants, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));

const [major, minor] = process.versions.node.split('.').map(Number);
if (!((major === 22 && minor >= 12) || major === 24 || major >= 26)) {
  console.error('Use Node 22.12+ (22.x), Node 24, or Node 26+. Install it from https://nodejs.org, then try again.');
  process.exit(1);
}

const stampPath = 'node_modules/.pra-install';
const fingerprint = createHash('sha256')
  .update(readFileSync('package-lock.json'))
  .update(`${process.platform}/${process.arch}/${major}`)
  .digest('hex');

if (!existsSync(stampPath) || readFileSync(stampPath, 'utf8') !== fingerprint) {
  const npm = process.env.npm_execpath;
  if (!npm) {
    console.error('Run npm start or npm run setup from the project folder.');
    process.exit(1);
  }

  console.log('Installing dependencies from the lockfile...');
  // npm exposes its JavaScript entry point, including on Windows.
  const result = spawnSync(process.execPath, [npm, 'ci'], { stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
  writeFileSync(stampPath, fingerprint);
} else {
  console.log('Dependencies are ready.');
}

if (existsSync('.env.example')) {
  try {
    copyFileSync('.env.example', '.env', constants.COPYFILE_EXCL);
    chmodSync('.env', 0o600);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}

await import('./prepare-extension.mjs');
console.log('Open http://localhost:5173 after startup. Keep this terminal running.');
