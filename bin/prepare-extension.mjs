import { mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'dist', 'chrome-extension');
// Explicit allowlist: never include project source, credentials, tests or logs.
const files = ['manifest.json', 'service-worker.js', 'help.html', 'help.js', 'src/prUrl.js', ...[16,32,48,128].map((n) => `icons/icon-${n}.png`)];
for (const file of files) { const target = path.join(dest, file); mkdirSync(path.dirname(target), { recursive: true }); copyFileSync(path.join(root, 'extension', file), target); }
// This machine-specific command stays in ignored dist, never in repository source.
const quotedRoot = "'" + root.replaceAll("'", "'\\''") + "'";
writeFileSync(path.join(dest, 'installation.json'), JSON.stringify({
  startCommand: process.platform === 'win32' ? null : `npm --prefix ${quotedRoot} start`,
}));
console.log(`Chrome extension ready: ${dest}`);
console.log('In Chrome open chrome://extensions, enable Developer mode, click Load unpacked and select this folder. Pin PR Review Assistant.');
