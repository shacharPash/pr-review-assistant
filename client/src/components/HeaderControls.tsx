import { ProviderPicker } from './ProviderPicker.js';
import { LocalDataControls } from './LocalDataControls.js';
import { AIMark } from './AIMark.js';
import { AI_PRESETS, type AIPreset } from '../../../shared/aiProvider.js';
import { useState } from 'react';
import { AIConnectionDialog } from './AIConnectionDialog.js';
import { usePrefs } from '../state/preferences.js';
import { TokenBadge } from './TokenBadge.js';

export function HeaderControls() {
  const provider = usePrefs((s) => s.provider);
  const setProvider = usePrefs((s) => s.setProvider);

  const [connectionOpen, setConnectionOpen] = useState(false);
  const preset = usePrefs((s) => s.aiPreset);
  const setPreset = usePrefs((s) => s.setAIPreset);

  return (
    <div className="controls">
      <LocalDataControls />
      <TokenBadge />
      <ProviderPicker value={provider} onChange={setProvider} />
      <div className="ai-preset-picker">
        <SegmentedControl<AIPreset>
          label="AI mode" value={preset} onChange={setPreset}
          options={[
            { value: 'fast', label: 'Fast', title: `Quick questions: ${AI_PRESETS[provider].fast.label}` },
            { value: 'balanced', label: 'Balanced', title: `Everyday reviews: ${AI_PRESETS[provider].balanced.label}` },
            { value: 'smart', label: 'Smart', title: `Complex reviews: ${AI_PRESETS[provider].smart.label}` },
          ]}
        />
        <span className="ai-preset-model" title={AI_PRESETS[provider][preset].model}>{AI_PRESETS[provider][preset].label}</span>
      </div>
      <button type="button" className="header-action ai-connection-trigger" onClick={() => setConnectionOpen(true)}><AIMark size={17} /> Connect AI</button>
      {connectionOpen && <AIConnectionDialog key={provider} provider={provider} onClose={() => setConnectionOpen(false)} />}

    </div>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; title?: string }[];
}

function SegmentedControl<T extends string>({ label, value, onChange, options }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`seg ${value === opt.value ? 'active' : ''}`}
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
          title={opt.title}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
