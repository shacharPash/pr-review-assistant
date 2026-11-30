import { useStore } from '../state/store.js';
import { invalidateSession } from '../state/session.js';
import { useRef, useState } from 'react';
import { applicationData, clearApplicationData, usePrivacy } from '../state/privacy.js';

export function LocalDataControls() {
  const dialog = useRef<HTMLDialogElement>(null);
  const aiEnabled = usePrivacy((s) => s.aiEnabled);
  const setAIEnabled = usePrivacy((s) => s.setAIEnabled);
  const [error, setError] = useState('');
  const [clearing, setClearing] = useState(false);

  function exportData() {
    try {
      const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: applicationData(window.localStorage) }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = 'pr-review-assistant-local-data.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError('This browser blocked access to local data. Check its storage settings.'); }
  }

  async function clearData() {
    setClearing(true); setError('');
    useStore.getState().resetChat();
    invalidateSession();
    try {
      const res = await fetch('/api/local-data/clear', { method: 'POST' });
      if (!res.ok) throw new Error('Could not clear the server cache. Restart the app and try again.');
      clearApplicationData(window.localStorage);
      // Reload closes streams and discards in-memory state. Do not reopen the PR.
      window.location.replace('/');
    } catch (err) { setError((err as Error).message); setClearing(false); }
  }

  return <>
    <button type="button" className="header-action local-data-trigger" onClick={() => dialog.current?.showModal()}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z" /><path d="m8 12 3 3 5-6" /></svg>
      <span>Local data &amp; AI</span>
      <span className={`ai-state ${aiEnabled ? 'enabled' : ''}`}>{aiEnabled ? 'On' : 'Off'}</span>
    </button>
    <dialog ref={dialog} aria-labelledby="local-data-title" className="local-data-dialog">
      <h2 id="local-data-title">Local data &amp; AI</h2>
      <p>AI sends PR code, descriptions, commit messages, repository conventions, Ask questions and conversation history, the selected file context and optional Jira context through the AI provider selected in the header and its local CLI account. Provider retention and organization policies still apply.</p>
      <p>Enable it only for repositories you are allowed to share with that provider. The diff and manual review work with AI off.</p>
      <label><input type="checkbox" checked={aiEnabled} onChange={(event) => {
        try {
          window.localStorage.setItem('pra.aiEnabled', event.target.checked ? '1' : '0');
          setAIEnabled(event.target.checked);
          useStore.getState().resetChat();
          invalidateSession();
          // Reload discards all in-memory results after cancelling active requests.
          window.location.reload();
        } catch { setError('This browser cannot save the AI choice. Enable browser storage first.'); }
      }} /> Enable AI for this browser</label>
      <hr />
      <p>Drafts, reviewed files and preferences are saved in this browser until cleared. AI Review results stay in server memory for the cache lifetime. Ask conversations stay in this tab until PR navigation, reload or clearing. They are not included in browser exports. Exports contain private text; store them carefully.</p>
      <div className="local-data-actions">
        <button type="button" onClick={exportData}>Export local data</button>
        <button type="button" onClick={clearData} disabled={clearing}>Clear drafts, preferences &amp; cache</button>
      </div>
      <p>This does not delete posted GitHub reviews, provider records, browser history, downloaded exports or backups. Close other app tabs before clearing data.</p>
      <p><a href="/PRIVACY.md" target="_blank" rel="noreferrer">Privacy details</a> · <a href="/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noreferrer">Third-party notices</a></p>
      {error && <p role="alert">{error}</p>}
      <form method="dialog"><button type="submit">Close</button></form>
    </dialog>
  </>;
}
