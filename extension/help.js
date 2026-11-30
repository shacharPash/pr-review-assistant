import { parsePrUrl, canonicalPrUrl, buildTargetUrl } from './src/prUrl.js';
const button = document.querySelector('#retry');
const status = document.querySelector('#status');
button.addEventListener('click', async () => {
  button.disabled = true; status.textContent = 'Checking local app...';
  try {
    const response = await fetch('http://localhost:5173/api/health', { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error();
    const parsed = parsePrUrl(new URLSearchParams(location.search).get('pr') ?? '');
    location.href = parsed ? buildTargetUrl(canonicalPrUrl(parsed), 'http://localhost:5173') : 'http://localhost:5173';
  } catch { status.textContent = 'Still unavailable. Start the app, keep its terminal open, then retry.'; }
  finally { button.disabled = false; }
});

// Read only the locally generated installation metadata, never a command from the URL.
const command = document.querySelector('#command');
fetch(new URL('./installation.json', import.meta.url)).then((response) => {
  if (!response.ok) throw new Error('No installation metadata');
  return response.json();
}).then((installation) => {
  if (typeof installation.startCommand !== 'string' || !installation.startCommand) return;
  command.value = installation.startCommand;
  document.querySelector('#command-box').hidden = false;
  document.querySelector('#instructions').textContent = 'Copy this command and paste it into your terminal. It works from any folder.';
}).catch(() => { /* Source installs keep the manual instructions. */ });
command.addEventListener('focus', () => command.select());
document.querySelector('#copy').addEventListener('click', async () => {
  const feedback = document.querySelector('#copy-status');
  try {
    await navigator.clipboard.writeText(command.value);
    feedback.textContent = 'Copied. Paste into your terminal and press Enter.';
  } catch {
    command.focus(); command.select();
    feedback.textContent = 'Press Cmd+C or Ctrl+C to copy the selected command.';
  }
});
