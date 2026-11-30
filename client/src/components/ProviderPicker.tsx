import { useEffect, useRef, useState } from 'react';
import { AI_PROVIDERS, type AIProvider } from '../../../shared/aiProvider.js';

const providers = {
  claude: { name: 'Claude', icon: 'claude' },
  codex: { name: 'OpenAI / Codex', icon: 'openai' },
  gemini: { name: 'Gemini', icon: 'googlegemini' },
};

export function ProviderPicker({ value, onChange }: { value: AIProvider; onChange: (provider: AIProvider) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return <div className="provider-picker" ref={root} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => {
    if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (!open) { setOpen(true); return; }
    const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []);
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }}>
    <span className="provider-label">AI provider</span>
    <button ref={trigger} className="header-action provider-trigger" type="button" aria-label={`AI provider: ${providers[value].name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
      <img src={`/provider-icons/${providers[value].icon}.svg`} width="17" height="17" alt="" />
      <span>{providers[value].name}</span><span className="provider-chevron" aria-hidden="true">⌄</span>
    </button>
    {open && <div ref={menu} className="provider-menu" role="menu" aria-label="AI provider">
      {AI_PROVIDERS.map((provider) => <button key={provider} type="button" role="menuitemradio" aria-checked={provider === value} onClick={() => {
        onChange(provider); setOpen(false); trigger.current?.focus();
      }}>
        <img src={`/provider-icons/${providers[provider].icon}.svg`} width="18" height="18" alt="" />
        <span>{providers[provider].name}</span>
        <span className="provider-check" aria-hidden="true">{provider === value ? '✓' : ''}</span>
      </button>)}
    </div>}
  </div>;
}
