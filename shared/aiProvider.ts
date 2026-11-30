export const AI_PROVIDERS = ['claude', 'codex', 'gemini'] as const;
export type AIProvider = typeof AI_PROVIDERS[number];
export function providerOf(value: unknown): AIProvider {
  if (value === undefined || value === 'claude') return 'claude';
  if (value === 'codex' || value === 'gemini') return value;
  throw new Error('Unknown AI provider. Choose Claude, Codex or Gemini.');
}
export const PROVIDER_SETUP: Record<AIProvider, string> = {
  claude: 'Install Claude Code, then run: claude auth login',
  codex: 'Install Codex CLI, then run: codex login',
  gemini: 'Install Gemini CLI, then run: gemini (complete sign-in)',
};

export type AIPreset = 'fast' | 'balanced' | 'smart';
export interface PresetConfig { model: string; label: string; reasoning?: 'low' | 'medium' | 'high' }
// Product defaults, centralized so the UI and all server routes agree.
export const AI_PRESETS: Record<AIProvider, Record<AIPreset, PresetConfig>> = {
  claude: {
    fast: { model: 'haiku', label: 'Haiku' },
    balanced: { model: 'sonnet', label: 'Sonnet' },
    smart: { model: 'opus', label: 'Opus' },
  },
  codex: {
    fast: { model: 'gpt-6.2-sol', label: 'GPT-6.2 Sol · Low reasoning', reasoning: 'low' },
    balanced: { model: 'gpt-6.2-sol', label: 'GPT-6.2 Sol · Medium reasoning', reasoning: 'medium' },
    smart: { model: 'gpt-6.2-astra', label: 'GPT-6.2 Astra · High reasoning', reasoning: 'high' },
  },
  gemini: {
    fast: { model: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite' },
    balanced: { model: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    smart: { model: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  },
};
export function presetOf(value: unknown): AIPreset {
  if (value === 'fast' || value === 'balanced' || value === 'smart') return value;
  throw new Error('Unknown AI preset. Choose Fast, Balanced or Smart.');
}
