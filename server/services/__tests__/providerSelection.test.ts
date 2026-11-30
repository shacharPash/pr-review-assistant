import { describe, it, expect } from 'vitest';
import { pickAIModel } from '../providerSelection.js';
import { AI_PROVIDERS, AI_PRESETS } from '../../../shared/aiProvider.js';
describe('provider selection', () => {
  it('preserves legacy Claude selections', () => { expect(pickAIModel({ mode: 'opus' })).toBe('opus'); });
  it('maps all presets and separates reasoning levels in cache identity', () => {
    for (const provider of AI_PROVIDERS) for (const preset of ['fast','balanced','smart'] as const) {
      expect(pickAIModel({ provider, preset })).toContain(AI_PRESETS[provider][preset].model);
    }
    expect(pickAIModel({ provider: 'codex', preset: 'fast' })).not.toBe(pickAIModel({ provider: 'codex', preset: 'balanced' }));
  });
  it('rejects unknown providers and presets', () => {
    expect(() => pickAIModel({ provider: 'shell' })).toThrow();
    expect(() => pickAIModel({ preset: 'custom' })).toThrow();
  });
});
