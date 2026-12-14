import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AIProvider } from '../../../shared/aiProvider.js';
import { useStore } from '../state/store.js';

const SETUP = {
  claude: { name: 'Claude', install: 'npm install -g @anthropic-ai/claude-code', login: 'claude auth login', docs: 'https://code.claude.com/docs/en/setup' },
  codex: { name: 'Codex', install: 'npm install -g @openai/codex', login: 'codex login', docs: 'https://github.com/openai/codex' },
  gemini: { name: 'Gemini', install: 'npm install -g @google/gemini-cli', login: 'gemini', docs: 'https://geminicli.com/docs/get-started/installation/' },
} satisfies Record<AIProvider, { name: string; install: string; login: string; docs: string }>;

function Command({ command, label }: { command: string; label: string }) {
  const [status, setStatus] = useState('');
  return <>
    <div className="ai-setup-command">
      <input aria-label={label} readOnly value={command} onFocus={(event) => event.currentTarget.select()} spellCheck={false} />
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(command); setStatus('Copied. Paste it into your terminal.'); }
        catch { setStatus('Select the command and copy it with Ctrl+C or ⌘C.'); }
      }}>Copy</button>
    </div>
    <span className="ai-setup-copy-status" role="status">{status}</span>
  </>;
}

export function AIConnectionDialog({ provider, onClose }: { provider: AIProvider; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const health = useStore((s) => s.health);
  const fetchHealth = useStore((s) => s.fetchHealth);
  const dependency = health.dependencies.find((d) => d.name === provider);
  const setup = SETUP[provider];
  useEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement as HTMLElement | null;
    element.showModal();
    void fetchHealth();
    return () => { element.close(); previous?.focus(); };
  }, [fetchHealth]);

  const checking = health.status === 'idle' || health.status === 'loading';
  const installationStatus = checking ? 'Checking installation…'
    : health.status === 'error' ? 'Could not check installation'
    : dependency?.installed ? `${setup.name} CLI detected` : `${setup.name} CLI not detected`;

  return createPortal(<dialog ref={dialog} className="ai-setup-dialog" aria-labelledby="ai-setup-title" aria-describedby="ai-setup-description" onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="ai-setup-content">
      <header className="ai-setup-header">
        <div><span className="ai-setup-eyebrow">AI CONNECTION</span><h2 id="ai-setup-title">Connect {setup.name}</h2></div>
        <button type="button" onClick={onClose} aria-label="Close connection setup" autoFocus>✕</button>
      </header>
      <p id="ai-setup-description">Open a terminal on this computer. Copy and run each command below, one at a time.</p>
      <div className="ai-setup-status" role="status">{installationStatus}</div>
      <ol className="ai-setup-steps">
        <li><h3>Install {setup.name}</h3><p>Skip this step if it is already installed. Requires Node.js and npm.</p><Command command={setup.install} label={`Install ${setup.name} command`} /></li>
        <li><h3>Sign in to your account</h3><p>Run this command and follow the sign-in prompts. Complete any browser login it opens.</p><Command command={setup.login} label={`Sign in to ${setup.name} command`} /></li>
        <li><h3>Return here and check</h3><p>Check that the app can find the CLI, then retry your AI request. Sign-in and quota are verified when the request runs.</p>
          <button type="button" className="ai-setup-check" disabled={health.status === 'loading'} onClick={() => void fetchHealth(true)}>{health.status === 'loading' ? 'Checking…' : 'Check installation'}</button>
          {health.status === 'ready' && !dependency?.installed && <p className="ai-setup-note">Still not detected after installing? Restart the app from your terminal and check again.</p>}
        </li>
      </ol>
      <footer className="ai-setup-footer"><a href={setup.docs} target="_blank" rel="noreferrer">Official setup guide ↗</a><button type="button" onClick={onClose}>Done</button></footer>
    </div>
  </dialog>, document.body);
}
