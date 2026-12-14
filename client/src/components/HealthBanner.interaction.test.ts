// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { HealthBanner } from './HealthBanner.js';
import { usePrivacy } from '../state/privacy.js';
import { useStore } from '../state/store.js';

it('keeps optional AI out of GitHub setup and offers a retry when setup cannot be checked', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const previousStore = useStore.getState();
  const previousPrivacy = usePrivacy.getState();
  const fetchHealth = vi.fn().mockResolvedValue(undefined);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  try {
    usePrivacy.setState({ aiEnabled: false });
    useStore.setState({
      bundle: null,
      fetchHealth,
      health: {
        status: 'ready', ok: false, dependencies: [
          { name: 'gh', installed: true, authenticated: true, problem: null },
          { name: 'claude', installed: false, problem: 'missing', hint: 'Open Connect AI' },
        ],
      },
    });
    await act(async () => root.render(React.createElement(HealthBanner)));
    expect(host.textContent).toContain('Ready to open a pull request');
    expect(host.textContent).not.toContain('Open Connect AI');

    await act(async () => useStore.setState({ health: { status: 'error', ok: false, dependencies: [] } }));
    expect(host.textContent).toContain('Could not check your setup');
    await act(async () => host.querySelector('button')!.click());
    expect(fetchHealth).toHaveBeenCalledWith(true);
  } finally {
    await act(() => root.unmount());
    host.remove();
    useStore.setState(previousStore, true);
    usePrivacy.setState(previousPrivacy, true);
    vi.unstubAllGlobals();
  }
});
