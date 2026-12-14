import { useEffect, useState } from 'react';
import { usePrefs } from '../state/preferences.js';
import { usePrivacy } from '../state/privacy.js';
import { useStore } from '../state/store.js';

const problemLabels = {
  missing: 'Not installed',
  unauthenticated: 'Sign in needed',
  'check-failed': 'Check needed',
};

function SetupCommand({ command }: { command: string }) {
  const [status, setStatus] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setStatus('Copied.');
    } catch {
      setStatus('Select and copy the command from this panel.');
    }
  }

  return <div className="hb-command">
    <code>{command}</code>
    <button type="button" className="hb-recheck" onClick={copy}>Copy command</button>
    <span role="status">{status}</span>
  </div>;
}

export function HealthBanner() {
  const provider = usePrefs((s) => s.provider);
  const aiEnabled = usePrivacy((s) => s.aiEnabled);
  const health = useStore((s) => s.health);
  const fetchHealth = useStore((s) => s.fetchHealth);
  const hasPR = useStore((s) => Boolean(s.bundle));

  useEffect(() => {
    if (health.status === 'idle') void fetchHealth();
  }, [health.status, fetchHealth]);

  const checking = health.status === 'idle' || health.status === 'loading';
  const problems = health.status === 'ready'
    ? health.dependencies.filter((d) => d.problem && (d.name === 'gh' || (aiEnabled && d.name === provider)))
    : [];
  const githubReady = health.status === 'ready' && health.dependencies.some((d) => d.name === 'gh' && d.problem === null);
  if (hasPR && health.status === 'ready' && problems.length === 0) return null;

  const title = checking ? 'Checking your setup…'
    : health.status === 'error' ? 'Could not check your setup'
    : githubReady ? (hasPR ? 'Optional AI setup' : 'Ready to open a pull request')
    : 'Connect GitHub to open your first pull request';

  return (
    <section className={`health-banner${githubReady || checking ? ' health-banner-neutral' : ''}`} aria-label="Getting started" aria-busy={checking}>
      <div className="hb-head">
        <span className="hb-title" role="status">{title}</span>
        <button type="button" className="hb-recheck" onClick={() => void fetchHealth(true)} disabled={checking}>Check again</button>
      </div>
      {health.status === 'error' && <p className="hb-note">Check that the local server is running, then try again.</p>}
      {problems.length > 0 && <ul className="hb-list">
        {problems.map((d) => d.problem && (
          <li key={d.name} className="hb-item">
            <code className="hb-name">{d.name}</code>
            <span className="hb-problem">{problemLabels[d.problem]}</span>
            {d.hint && <div className="hb-hint">{d.hint}</div>}
            {d.name === 'gh' && d.problem === 'missing' && <a className="hb-hint" href="https://cli.github.com/" target="_blank" rel="noreferrer">Install GitHub CLI</a>}
            {d.command && <SetupCommand key={d.command} command={d.command} />}
          </li>
        ))}
      </ul>}
    </section>
  );
}
