import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClaudeLauncher, claudeEnv, claudeArgs, launchClaude, type ClaudeLauncher } from './claudePolicy.js';

/** New providers reuse the same queue, byte limit, timeout and process-group cleanup. */
export function prepareProvider(selection: string | undefined, cwd: string) {
  if (!selection?.startsWith('codex:') && !selection?.startsWith('gemini:')) return { command: 'claude', args: claudeArgs(selection), env: claudeEnv() };
  const [provider, model, effort] = (selection ?? '').split(':');
  const env = claudeEnv();
  for (const key of Object.keys(env)) {
    if (/^(CLAUDE|ANTHROPIC|AWS|AZURE|VERTEX)_/.test(key) || (provider === 'codex' && /^(GOOGLE|GCLOUD)_/.test(key))) delete env[key];
  }
  if (provider === 'codex') {
    for (const key of ['CODEX_HOME', 'CODEX_API_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    return { command: 'codex', env, args: ['exec', '--json', '--ephemeral', '--skip-git-repo-check',
      '--ignore-user-config', '--ignore-rules', '--sandbox', 'read-only',
      '-c', 'features.shell_tool=false', '-c', 'features.unified_exec=false',
      '-c', 'features.apply_patch_freeform=false', '-c', 'web_search="disabled"',
      '-c', 'features.multi_agent=false', '-c', 'features.multi_agent_v2=false',
      '-c', 'features.hooks=false', '-c', 'features.apps=false', '-c', 'features.plugins=false',
      '-c', 'features.in_app_browser=false', '-c', 'features.in_app_local_automation=false',
      '--model', model, '-c', `model_reasoning_effort="${effort || 'medium'}"`, '-'] };
  }
  if (provider !== 'gemini') throw new Error('Unknown AI provider');
  for (const key of ['GEMINI_API_KEY', 'GOOGLE_API_KEY']) if (process.env[key]) env[key] = process.env[key];
  mkdirSync(join(cwd, '.gemini'));
  const policy = join(cwd, 'deny-tools.toml');
  writeFileSync(policy, '[[rule]]\ntoolName = "*"\ndecision = "deny"\npriority = 999\n', { mode: 0o600 });
  writeFileSync(join(cwd, '.gemini', 'settings.json'), JSON.stringify({
    admin: { mcp: { enabled: false }, extensions: { enabled: false }, skills: { enabled: false } },
    hooksConfig: { enabled: false }, tools: { core: ['__no_tools__'], discoveryCommand: '' },
    mcp: { allowed: [] }, context: { fileName: '__no_context__' },
  }), { mode: 0o600 });
  return { command: 'gemini', env,
    args: ['--output-format', 'stream-json', '--model', model, '--extensions', 'none', '--policy', policy],
    // Prevent CLI @file preprocessing before the model sees the prompt.
    prompt: (text: string) => text.replaceAll('@', '＠'),
  };
}
const launchOther = createClaudeLauncher({ prepare: prepareProvider });

/** Normalize provider events into the existing runner's wire format. No stderr or provider errors leak into the UI. */
export const launchAI: ClaudeLauncher = (prompt, events, selection) => {
  if (!selection?.startsWith('codex:') && !selection?.startsWith('gemini:')) return launchClaude(prompt, events, selection);
  const provider = selection.split(':')[0];
  let buffer = '', text = '';
  let complete = false, failed = false;
  let usage: Record<string, number> | undefined;
  const line = (value: string) => {
    let e;
    try { e = JSON.parse(value); } catch { return; }
    if (!e || typeof e !== 'object') return;
    if (e.type === 'turn.failed' || e.type === 'error' || (e.type === 'result' && e.status === 'error')) failed = true;
    let delta = '';
    if (provider === 'codex' && e.type === 'item.completed' && e.item?.type === 'agent_message') delta = e.item.text;
    if (provider === 'gemini' && e.type === 'message' && e.role === 'assistant') delta = e.content;
    if (typeof delta === 'string' && delta) {
      text += delta;
      events.onData(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } }) + '\n');
    }
    if (e.type === 'turn.completed') { complete = true; usage = e.usage; }
    if (e.type === 'result' && e.status === 'success') { complete = true; usage = e.stats; }
  };
  return launchOther(prompt, {
    onData: (chunk) => { buffer += chunk; const lines = buffer.split('\n'); buffer = lines.pop() ?? ''; lines.forEach(line); },
    onClose: (error) => {
      if (buffer.trim()) line(buffer);
      if (error || failed || !complete || !text.trim()) {
        events.onClose(`${provider} could not complete the request. Check installation, sign-in, model access and quota, or choose another provider.`);
        return;
      }
      events.onData(JSON.stringify({ type: 'result', result: text, usage }) + '\n');
      events.onClose();
    },
  }, selection);
};
