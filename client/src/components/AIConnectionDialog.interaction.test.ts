// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { AIConnectionDialog } from './AIConnectionDialog.js';
import { useStore } from '../state/store.js';
it('copies the exact installation command and closes accessibly', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const show = vi.fn(); const close = vi.fn(); const copy = vi.fn().mockResolvedValue(undefined);
  HTMLDialogElement.prototype.showModal = show; HTMLDialogElement.prototype.close = close;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
  useStore.setState({ fetchHealth: vi.fn().mockResolvedValue(undefined), health: { status: 'ready', ok: false, dependencies: [] } });
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host); const onClose = vi.fn();
  try {
    await act(async () => root.render(React.createElement(AIConnectionDialog, { provider: 'gemini', onClose })));
    expect(show).toHaveBeenCalled();
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Copy')!;
    await act(async () => button.click());
    expect(copy).toHaveBeenCalledWith('npm install -g @google/gemini-cli');
    expect(document.body.textContent).toContain('Copied.');
    document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { bubbles: true }));
    expect(onClose).toHaveBeenCalled();
  } finally { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); }
});
