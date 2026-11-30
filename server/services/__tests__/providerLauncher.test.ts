import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ callbacks: null as any, config: null as any, abort: vi.fn(), claude: vi.fn() }));
vi.mock('../claudePolicy.js', () => ({ claudeEnv: () => ({ PATH: '/bin' }), claudeArgs: () => ['--safe-mode'], launchClaude: state.claude,
  createClaudeLauncher: (config: any) => { state.config = config; return (_prompt: string, callbacks: any) => { state.callbacks = callbacks; return state.abort; }; },
}));
import { launchAI } from '../providerLauncher.js';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
beforeEach(() => { vi.clearAllMocks(); });
function run(provider: string) { const events = { onData: vi.fn(), onClose: vi.fn() }; const cancel = launchAI('synthetic', events, provider); return { events, cancel }; }
describe('provider adapter boundary', () => {
  it('keeps Claude on its original safe launcher', () => { run('sonnet'); expect(state.claude).toHaveBeenCalled(); });
  it('normalizes fragmented Codex output and flushes final lines', () => {
    const { events } = run('codex:gpt-6.2-sol:medium');
    state.callbacks.onData('{"type":"item.com');
    state.callbacks.onData('pleted","item":{"type":"agent_message","text":"OK"}}\n{"type":"turn.completed","usage":{"input_tokens":3}}');
    state.callbacks.onClose();
    expect(events.onData.mock.calls.map((c) => c[0]).join('')).toContain('"result":"OK"');
    expect(events.onClose).toHaveBeenCalledWith();
  });
  it('never reports a failed provider response as success or leaks private errors', () => {
    const { events } = run('gemini:model:');
    state.callbacks.onData('{"type":"result","status":"error","error":{"message":"SECRET"}}\n');
    state.callbacks.onClose('SECRET');
    expect(events.onClose).toHaveBeenCalledWith(expect.stringContaining('gemini'));
    expect(JSON.stringify(events.onClose.mock.calls)).not.toContain('SECRET');
    expect(events.onData).not.toHaveBeenCalled();
  });
  it('forwards cancellation and rejects incomplete output', () => {
    const { events, cancel } = run('codex:model:low'); cancel(); expect(state.abort).toHaveBeenCalled();
    state.callbacks.onClose(); expect(events.onClose).toHaveBeenCalledWith(expect.any(String));
  });
  it('configures disabled hooks, tools and attachment preprocessing', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'provider-test-'));
    try {
      const codex = state.config.prepare('codex:gpt-6.2-sol:low', cwd);
      expect(codex.args).toContain('--ignore-user-config'); expect(codex.args).toContain('features.apps=false');
      const gemini = state.config.prepare('gemini:gemini-2.5-pro:', cwd);
      expect(gemini.prompt('@/.env')).not.toContain('@');
      expect(readFileSync(join(cwd, 'deny-tools.toml'), 'utf8')).toContain('decision = "deny"');
      expect(JSON.parse(readFileSync(join(cwd, '.gemini/settings.json'), 'utf8')).hooksConfig.enabled).toBe(false);
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });
});
