import { spawnSync } from 'node:child_process';
import { existsSync, copyFileSync, chmodSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const [major, minor] = process.versions.node.split('.').map(Number);
if (!((major === 22 && minor >= 12) || major === 24 || major >= 26)) {
  console.error('Use Node 22.12+, 24 or 26+.'); process.exit(1);
}
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
function run(command, args, capture = false) {
  return spawnSync(command, args, { stdio: capture ? 'pipe' : 'inherit', timeout: capture ? 10000 : undefined, shell: process.platform === 'win32' && command === npm });
}
console.log('Checking local tools (sign-in is completed by you)...');
for (const command of ['gh', 'claude', 'codex', 'gemini']) {
  console.log(`${command}: ${run(command, ['--version'], true).status === 0 ? 'installed' : 'not detected'}`);
}
if (run('gh', ['auth', 'status'], true).status !== 0) console.log('GitHub setup: install https://cli.github.com then run: gh auth login');
if (!existsSync('node_modules/.package-lock.json') || statSync('package-lock.json').mtimeMs > statSync('node_modules/.package-lock.json').mtimeMs) {
  const result = run(npm, ['ci']); if (result.status !== 0) process.exit(result.status ?? 1);
}
if (!existsSync('.env') && existsSync('.env.example')) { copyFileSync('.env.example', '.env'); chmodSync('.env', 0o600); }
await import('./prepare-extension.mjs');
console.log('AI is optional and starts off. Choose Connect AI in the app for install/sign-in instructions.');
console.log('Open http://localhost:5173 after startup. Keep this terminal running.');
