import { AI_PRESETS, providerOf, presetOf } from '../../shared/aiProvider.js';
import { pickModel } from './claudeRunner.js';
export function pickAIModel(raw: { provider?: unknown; preset?: unknown; mode?: unknown }): string {
  const provider = providerOf(raw.provider);
  if (provider === 'claude' && raw.preset === undefined) return pickModel(raw.mode);
  const preset = raw.preset === undefined ? 'balanced' : presetOf(raw.preset);
  const config = AI_PRESETS[provider][preset];
  return provider === 'claude' ? config.model : `${provider}:${config.model}:${config.reasoning ?? ''}`;
}
