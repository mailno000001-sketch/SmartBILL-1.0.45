'use client';
import type React from 'react';
import { useState, useEffect } from 'react';
import { Icons } from '@/components/Common';
import { GeminiLogo, MistralLogo } from '../../BrandLogos';
import type { ApiKeys } from '@/types';
import { refreshScanModelCatalog } from '@/services/ai-models';
import {
  getDailyTokenBudget,
  setDailyTokenBudget,
  getAiUsageSummary,
  DEFAULT_DAILY_TOKEN_BUDGET,
} from '@/services/integrations/cost-tracking';

type ShowToast = (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;

const BUDGET_MIN = 10_000;
const BUDGET_MAX = 10_000_000;

type ProviderId = keyof ApiKeys;

interface ProviderConfig {
  id: ProviderId;
  label: string;
  addLabel: string;
  placeholder: string;
  testUrl: string;
  testHeaders: (_key: string) => Record<string, string>;
}

const AI_PROVIDERS: ProviderConfig[] = [
  {
    id: 'gemini',
    label: 'Gemini (Google Direct)',
    addLabel: 'Add Gemini Key',
    placeholder: 'Enter Gemini API key...',
    testUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
    testHeaders: (key) => ({ 'x-goog-api-key': key }),
  },
  {
    id: 'mistral',
    label: 'Mistral (OCR pipeline)',
    addLabel: 'Add Mistral Key',
    placeholder: 'Enter Mistral API key...',
    testUrl: 'https://api.mistral.ai/v1/models',
    testHeaders: (key) => ({ Authorization: `Bearer ${key}` }),
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (free-tier models)',
    addLabel: 'Add OpenRouter Key',
    placeholder: 'Enter OpenRouter API key... (sk-or-...)',
    testUrl: 'https://openrouter.ai/api/v1/key',
    testHeaders: (key) => ({ Authorization: `Bearer ${key}` }),
  },
  {
    id: 'groq',
    label: 'Groq (free tier)',
    addLabel: 'Add Groq Key',
    placeholder: 'Enter Groq API key... (gsk_...)',
    testUrl: 'https://api.groq.com/openai/v1/models',
    testHeaders: (key) => ({ Authorization: `Bearer ${key}` }),
  },
];

function maskKey(key: string): string {
  const k = key.trim();
  if (k.length <= 8) return '•'.repeat(Math.max(6, k.length)) + k.slice(-2);
  return `${k.slice(0, 4)}${'•'.repeat(10)}${k.slice(-4)}`;
}

function hasNoKeysAnywhere(apiKeys: ApiKeys, tempApiKeys: ApiKeys): boolean {
  return AI_PROVIDERS.every(
    (p) =>
      (apiKeys[p.id] || []).filter((k) => k.trim()).length === 0 &&
      (tempApiKeys[p.id] || []).filter((k) => k.trim()).length === 0
  );
}

export interface ApiKeysTabProps {
  apiKeys: ApiKeys;
  setApiKeys: React.Dispatch<React.SetStateAction<ApiKeys>>;
  tempApiKeys: ApiKeys;
  setTempApiKeys: React.Dispatch<React.SetStateAction<ApiKeys>>;
  showApiKeys: boolean;
  setShowApiKeys: React.Dispatch<React.SetStateAction<boolean>>;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  showToast: ShowToast;
  navigateTo: (_tab: string) => void;
}

export default function ApiKeysTab(props: ApiKeysTabProps) {
  const {
    apiKeys, setApiKeys,
    tempApiKeys, setTempApiKeys,
    showApiKeys, setShowApiKeys,
    confirmAction, showToast, navigateTo,
  } = props;

  const [budget, setBudget] = useState<number>(DEFAULT_DAILY_TOKEN_BUDGET);
  const [budgetInput, setBudgetInput] = useState<string>(String(DEFAULT_DAILY_TOKEN_BUDGET));
  const [budgetUsage, setBudgetUsage] = useState<{ used: number; calls: number } | null>(null);
  const [budgetSaving, setBudgetSaving] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [savedBudget, summary] = await Promise.all([getDailyTokenBudget(), getAiUsageSummary()]);
        if (cancelled) return;
        setBudget(savedBudget);
        setBudgetInput(String(savedBudget));
        setBudgetUsage({ used: summary.totalTokens, calls: summary.calls });
      } catch {  }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const handleSaveBudget = async () => {
    const parsed = parseInt(budgetInput.replace(/,/g, ''), 10);
    if (Number.isNaN(parsed)) {
      showToast(`Enter a number between ${BUDGET_MIN.toLocaleString('en-IN')} and ${BUDGET_MAX.toLocaleString('en-IN')} tokens.`, 'error');
      return;
    }
    const clamped = Math.min(BUDGET_MAX, Math.max(BUDGET_MIN, parsed));
    setBudgetSaving(true);
    try {
      await setDailyTokenBudget(clamped);
      setBudget(clamped);
      setBudgetInput(String(clamped));
      showToast(`Daily AI token budget set to ${clamped.toLocaleString('en-IN')} tokens.${clamped !== parsed ? ` (clamped to the allowed range ${BUDGET_MIN.toLocaleString('en-IN')}–${BUDGET_MAX.toLocaleString('en-IN')})` : ''}`, 'success');
    } catch {
      showToast('Failed to save the budget. Please try again.', 'error');
    } finally {
      setBudgetSaving(false);
    }
  };

  const handleDeleteSavedKey = (provider: ProviderId, index: number, key: string) => {
    confirmAction(
      `Delete saved ${provider === 'gemini' ? 'Gemini' : provider === 'mistral' ? 'Mistral' : provider === 'openrouter' ? 'OpenRouter' : 'Groq'} API key ${maskKey(key)}? The key is removed immediately and permanently. Type DELETE to confirm.`,
      () => {
        setApiKeys((prev) => {
          const list = [...(prev[provider] || [])];
          list.splice(index, 1);
          return { ...prev, [provider]: list };
        });
        showToast('API key deleted.');
      },
      null,
      'DELETE'
    );
  };

  const handleTestSavedKey = async (cfg: ProviderConfig, key: string) => {
    if (!key.trim()) { showToast('This key is empty.', 'error'); return; }
    showToast(`Testing ${cfg.id === 'gemini' ? 'Gemini' : cfg.id === 'mistral' ? 'Mistral' : cfg.id === 'openrouter' ? 'OpenRouter' : 'Groq'} key...`, 'info');
    try {
      const res = await fetch(cfg.testUrl, { headers: cfg.testHeaders(key.trim()) });
      if (res.ok) {
        showToast('✓ Key is valid!', 'success');
        if (cfg.id === 'gemini') {
          refreshScanModelCatalog({ geminiKeys: [key.trim()] }, { force: true }).catch(() => {  });
        }
      } else if (res.status === 401 || res.status === 403) {
        showToast('✗ Invalid API key (401/403).', 'error');
      } else {
        showToast(`✗ Unexpected response: HTTP ${res.status}`, 'error');
      }
    } catch (e) {
      showToast('✗ Network error: ' + (e instanceof Error ? e.message : 'unknown'), 'error');
    }
  };

  const handleSaveAllKeys = () => {
    const cleanedNew: Record<ProviderId, string[]> = { gemini: [], mistral: [], openrouter: [], groq: [] };
    let newCount = 0;
    let duplicateCount = 0;
    for (const cfg of AI_PROVIDERS) {
      for (const raw of tempApiKeys[cfg.id] || []) {
        const k = raw.trim();
        if (!k) continue;
        if ((apiKeys[cfg.id] || []).includes(k) || cleanedNew[cfg.id].includes(k)) {
          duplicateCount++;
          continue;
        }
        cleanedNew[cfg.id].push(k);
        newCount++;
      }
    }
    if (newCount === 0) {
      showToast(duplicateCount > 0 ? 'No new keys to save — every entered key is already saved.' : 'No new keys to save — enter a key first.', 'info');
      return;
    }
    confirmAction('Save the new API keys? Once saved, keys are locked and masked — they can no longer be viewed or edited (deleting requires typing DELETE).', () => {
      setApiKeys((prev) => ({
        gemini: [...(prev.gemini || []), ...cleanedNew.gemini],
        mistral: [...(prev.mistral || []), ...cleanedNew.mistral],
        openrouter: [...(prev.openrouter || []), ...cleanedNew.openrouter],
        groq: [...(prev.groq || []), ...cleanedNew.groq],
      }));
      setTempApiKeys({ gemini: [], mistral: [], openrouter: [], groq: [] });
      showToast(`${newCount} API key${newCount === 1 ? '' : 's'} saved and locked.${duplicateCount > 0 ? ` ${duplicateCount} duplicate${duplicateCount === 1 ? '' : 's'} skipped.` : ''}`);
    });
  };

return (
<>
<h3 className="text-lg font-semibold text-foreground mb-4 border-b border-border pb-2">AI Provider Configuration</h3>

{hasNoKeysAnywhere(apiKeys, tempApiKeys) && (
<div className="mb-6 rounded-xl border border-primary/20 bg-primary/10 p-4">
<div className="flex items-start gap-3">
<span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-primary shrink-0 mt-0.5"><i className="fa-solid fa-wand-magic-sparkles text-sm" aria-hidden="true"></i></span>
<div className="min-w-0 flex-1">
<h4 className="text-sm font-bold text-foreground mb-2">Enable the AI Smart Scanner — add at least one API key (all providers are free)</h4>
<p className="text-xs text-muted-foreground font-medium mb-3 leading-5">The AI Scanner reads invoice photos and PDFs, then extracts parties, line items, HSN codes, and taxes automatically. Every provider below offers a FREE API tier — no credit card needed. SmartBILL tries Gemini first (best for most invoices), falls back to Mistral OCR, then the free OpenRouter / Groq vision models.</p>

<div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">

<div className="rounded-lg border border-border bg-card p-3">
<div className="flex items-center gap-2 mb-2">
<span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-card border border-border shadow-sm shrink-0"><GeminiLogo size={15} /></span>
<h5 className="text-xs font-bold text-foreground">Option A: Gemini (Google) — recommended</h5>
</div>
<ol className="space-y-1.5 text-xs text-muted-foreground font-medium leading-5 list-none">
<li className="flex gap-1.5"><span className="font-bold text-primary">1.</span><span>Visit <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="text-primary underline font-semibold">aistudio.google.com/apikey</a> and sign in with Google.</span></li>
<li className="flex gap-1.5"><span className="font-bold text-primary">2.</span><span>Click <strong>"Create API key"</strong>. Accept the terms. Copy the key (starts with <code className="bg-secondary px-1 rounded text-xs">AIza…</code>).</span></li>
<li className="flex gap-1.5"><span className="font-bold text-primary">3.</span><span>Paste it under <strong>Gemini API Keys</strong> below and click <strong>Save All Keys</strong>.</span></li>
</ol>
<p className="text-xs text-muted-foreground font-medium mt-2 pt-2 border-t border-border">Free tier: 15 requests/min, 1,500/day — plenty for personal use.</p>
</div>

<div className="rounded-lg border border-border bg-card p-3">
<div className="flex items-center gap-2 mb-2">
<span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-card border border-border shadow-sm shrink-0"><MistralLogo size={15} /></span>
<h5 className="text-xs font-bold text-foreground">Option B: Mistral OCR — best for scanned/old bills</h5>
</div>
<ol className="space-y-1.5 text-xs text-muted-foreground font-medium leading-5 list-none">
<li className="flex gap-1.5"><span className="font-bold text-primary">1.</span><span>Visit <a href="https://console.mistral.ai/api-keys/" target="_blank" rel="noopener noreferrer" className="text-primary underline font-semibold">console.mistral.ai/api-keys</a> and create a free account.</span></li>
<li className="flex gap-1.5"><span className="font-bold text-primary">2.</span><span>Click <strong>"Create new key"</strong>, name it "SmartBILL", copy it.</span></li>
<li className="flex gap-1.5"><span className="font-bold text-primary">3.</span><span>Paste it under <strong>Mistral API Keys</strong> below and click <strong>Save All Keys</strong>.</span></li>
</ol>
<p className="text-xs text-muted-foreground font-medium mt-2 pt-2 border-t border-border">Free tier includes generous daily limits. Mistral OCR excels at low-quality scans and handwriting.</p>
</div>

<div className="rounded-lg border border-border bg-card p-3">
<div className="flex items-center gap-2 mb-2">
<span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-card border border-border shadow-sm shrink-0"><i className="fa-solid fa-globe text-sm text-muted-foreground" aria-hidden="true"></i></span>
<h5 className="text-xs font-bold text-foreground">Option C: OpenRouter — one key, many free models</h5>
</div>
<ol className="space-y-1.5 text-xs text-muted-foreground font-medium leading-5 list-none">
<li className="flex gap-1.5"><span className="font-bold text-primary">1.</span><span>Visit <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener noreferrer" className="text-primary underline font-semibold">openrouter.ai/settings/keys</a> and sign up (free).</span></li>
<li className="flex gap-1.5"><span className="font-bold text-primary">2.</span><span>Click <strong>"Create key"</strong> — no credit card needed. Copy it (<code className="bg-secondary px-1 rounded text-xs">sk-or-…</code>).</span></li>
<li className="flex gap-1.5"><span className="font-bold text-primary">3.</span><span>Paste it under <strong>OpenRouter API Keys</strong> below and click <strong>Save All Keys</strong>.</span></li>
</ol>
<p className="text-xs text-muted-foreground font-medium mt-2 pt-2 border-t border-border">Free tier: models marked <code className="bg-secondary px-1 rounded text-xs">:free</code> (like Llama 4 Scout) cost nothing — 50 free requests/day by default.</p>
</div>

<div className="rounded-lg border border-border bg-card p-3">
<div className="flex items-center gap-2 mb-2">
<span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-card border border-border shadow-sm shrink-0"><i className="fa-solid fa-bolt text-sm text-[var(--sb-warning-ink)]" aria-hidden="true"></i></span>
<h5 className="text-xs font-bold text-foreground">Option D: Groq — fastest free tier</h5>
</div>
<ol className="space-y-1.5 text-xs text-muted-foreground font-medium leading-5 list-none">
<li className="flex gap-1.5"><span className="font-bold text-primary">1.</span><span>Visit <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer" className="text-primary underline font-semibold">console.groq.com/keys</a> and create a free account.</span></li>
<li className="flex gap-1.5"><span className="font-bold text-primary">2.</span><span>Click <strong>"Create API Key"</strong>. Copy it (<code className="bg-secondary px-1 rounded text-xs">gsk_…</code>).</span></li>
<li className="flex gap-1.5"><span className="font-bold text-primary">3.</span><span>Paste it under <strong>Groq API Keys</strong> below and click <strong>Save All Keys</strong>.</span></li>
</ol>
<p className="text-xs text-muted-foreground font-medium mt-2 pt-2 border-t border-border">Free tier: no credit card, generous requests/day, extremely fast responses.</p>
</div>
</div>

<div className="flex items-start gap-2 p-2.5 rounded-lg bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)]">
<i className="fa-solid fa-shield-halved text-[var(--sb-warning-ink)] text-xs mt-0.5" aria-hidden="true"></i>
<p className="text-xs text-[var(--sb-warning-ink)] font-medium leading-5">Your API keys are stored <strong>only in this browser</strong> (IndexedDB) and sent directly to the AI providers — never to SmartBILL's servers (there are none). Once saved, a key is <strong>locked and masked</strong> — it can no longer be viewed or edited. To remove a saved key you must type DELETE to confirm. You can add multiple keys per provider to distribute usage.</p>
</div>

<div className="mt-3 flex items-center gap-2">
<button type="button" onClick={() => navigateTo('scan')} className="inline-flex items-center gap-1.5 text-xs font-bold btn-primary rounded-lg px-3 py-1.5 transition-colors">
<i className="fa-solid fa-arrow-right text-xs" aria-hidden="true"></i> Go to AI Scanner
</button>
<span className="text-xs text-muted-foreground font-medium">(after saving your key)</span>
</div>
</div>
</div>
</div>
)}

<div className="space-y-4 mb-6">

{AI_PROVIDERS.map((cfg, cfgIdx) => {
const savedKeys = (apiKeys[cfg.id] || []).filter((k) => k.trim());
const newKeys = tempApiKeys[cfg.id] || [];
return (
<div key={cfg.id} className={cfgIdx > 0 ? 'space-y-3 pt-6 border-t border-border' : 'space-y-3'}>
<h4 className="text-sm font-bold text-muted-foreground">{cfg.label}</h4>

{savedKeys.length > 0 && (
<div className="space-y-2">
{savedKeys.map((key, index) => (
<div key={`sv-${cfg.id}-${index}`} className="flex items-center gap-2 p-2.5 rounded-lg border border-border bg-muted">
<span className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-card border border-border shrink-0" aria-hidden="true"><i className="fa-solid fa-lock text-xs text-muted-foreground"></i></span>
<div className="min-w-0 flex-1">
<span className="block font-mono text-sm text-foreground truncate select-all" aria-label={`${cfg.label} saved API key ${index + 1} (locked)`}>{maskKey(key)}</span>
<span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mt-0.5">Saved · locked</span>
</div>
<button type="button" onClick={() => { void handleTestSavedKey(cfg, key); }} className="btn-secondary px-3 shadow-none text-xs shrink-0" aria-label={`Test saved ${cfg.id} key ${index + 1}`} title="Test this key (validates with a minimal API call — the key itself is never shown)"><i className="fa-solid fa-plug-circle-check" aria-hidden="true"></i></button>
<button type="button" onClick={() => handleDeleteSavedKey(cfg.id, index, key)} className="btn-danger px-3 shadow-none shrink-0" aria-label={`Delete saved ${cfg.id} key ${index + 1}`} title="Delete this saved key (requires typing DELETE)"><Icons.Times size={16} /></button>
</div>
))}
<p className="text-xs text-muted-foreground font-medium leading-4"><i className="fa-solid fa-lock text-xs mr-1" aria-hidden="true"></i>Saved keys are locked and masked — they cannot be viewed or edited. To delete one, click ✕ and type <strong>DELETE</strong> to confirm.</p>
</div>
)}

{newKeys.length > 0 && (
<div className="space-y-2">
{newKeys.map((key, index) => (
<div key={`new-${cfg.id}-${index}`} className="flex space-x-2">
<input type={showApiKeys ? 'text' : 'password'} aria-label={`New ${cfg.id} API key ${index + 1}`} value={key} onChange={(e) => { const newKeysList = { ...tempApiKeys }; newKeysList[cfg.id] = [...(newKeysList[cfg.id] || [])]; newKeysList[cfg.id][index] = e.target.value; setTempApiKeys(newKeysList); }} placeholder={cfg.placeholder} className="input-field font-mono" />
<button type="button" onClick={() => setShowApiKeys(!showApiKeys)} title={showApiKeys ? 'Hide keys' : 'Show keys'} className="btn-secondary px-3 shadow-none" aria-label={showApiKeys ? 'Hide API keys' : 'Show API keys'}><i className={`fa-solid ${showApiKeys ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true"></i></button>
<button type="button" onClick={() => confirmAction('Remove this unsaved key row?', () => { const newKeysList = { ...tempApiKeys }; newKeysList[cfg.id] = (newKeysList[cfg.id] || []).filter((_, i) => i !== index); setTempApiKeys(newKeysList); })} className="btn-danger px-3 shadow-none" aria-label="Remove unsaved key row"><Icons.Times size={16} /></button>
</div>
))}
<p className="text-xs text-muted-foreground font-medium">Unsaved — click <strong>Save All Keys</strong> to lock these in.</p>
</div>
)}

<div className="flex justify-between items-center mt-2">
<button type="button" onClick={() => { const newKeysList = { ...tempApiKeys }; newKeysList[cfg.id] = [...(newKeysList[cfg.id] || []), '']; setTempApiKeys(newKeysList); }} className="btn-secondary text-sm py-2 border-dashed border-border"><Icons.Plus size={16} className="mr-2" /> {cfg.addLabel}</button>
</div>
</div>
);
})}

<div className="pt-6 border-t border-border flex justify-end items-center">
<button type="button" onClick={handleSaveAllKeys} className="btn-primary py-2"><Icons.Sparkles size={16} className="mr-2" /> Save All Keys</button>
</div>

<div className="space-y-3 pt-6 border-t border-border">
<h4 className="text-sm font-bold text-muted-foreground">Daily AI Token Budget</h4>
<p className="text-xs text-muted-foreground font-medium">AI scanning stops when the daily budget is exhausted — raise it here if the Scanner reported the budget as reached. Applies per calendar day; usage resets at midnight. Default: {DEFAULT_DAILY_TOKEN_BUDGET.toLocaleString('en-IN')} tokens.</p>
<div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
<input
type="number"
aria-label="Daily AI token budget"
value={budgetInput}
onChange={(e) => setBudgetInput(e.target.value)}
min={BUDGET_MIN}
max={BUDGET_MAX}
step={1000}
className="input-field font-mono"
/>
<button type="button" onClick={() => { void handleSaveBudget(); }} disabled={budgetSaving || budgetInput === String(budget)} className="btn-primary py-2 px-4 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed">{budgetSaving ? 'Saving…' : 'Save Budget'}</button>
</div>
{budgetUsage !== null && (
<p className="text-xs text-muted-foreground font-medium tabular-nums">Used today: {budgetUsage.used.toLocaleString('en-IN')} / {budget.toLocaleString('en-IN')} tokens · {budgetUsage.calls} AI call{budgetUsage.calls === 1 ? '' : 's'}</p>
)}
<p className="text-xs text-muted-foreground font-medium">Allowed range: {BUDGET_MIN.toLocaleString('en-IN')} – {BUDGET_MAX.toLocaleString('en-IN')} tokens (values outside it are clamped on save).</p>
</div>

<div className="mt-4 p-3 rounded-lg bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] flex items-start gap-2">
<i className="fa-solid fa-shield-halved text-[var(--sb-warning-ink)] mt-0.5 text-sm" aria-hidden="true"></i>
<div>
<p className="text-xs font-bold text-[var(--sb-warning-ink)] uppercase tracking-wider mb-1">Security Notice</p>
<p className="text-xs text-[var(--sb-warning-ink)] font-medium leading-5">API keys are stored locally in your browser's IndexedDB (not on a server). They are used directly from your browser to call the Gemini / Mistral / OpenRouter / Groq APIs. Once saved, keys are locked and masked — they cannot be viewed or edited again; deleting requires typing DELETE. Clear your browser data to remove everything at once. Do not use shared/public computers for this.</p>

<p className="text-xs text-[var(--sb-warning-ink)] font-medium leading-5 mt-2"><strong>Recommended for production / shared devices:</strong> deploy the bundled <code className="bg-[var(--sb-warning-soft)] px-1 rounded">ai-proxy</code> mini-service (port 3001) and set <code className="bg-[var(--sb-warning-soft)] px-1 rounded">GEMINI_API_KEYS</code> / <code className="bg-[var(--sb-warning-soft)] px-1 rounded">MISTRAL_API_KEYS</code> / <code className="bg-[var(--sb-warning-soft)] px-1 rounded">OPENROUTER_API_KEY</code> / <code className="bg-[var(--sb-warning-soft)] px-1 rounded">GROQ_API_KEY</code> environment variables on the server. When the proxy is running, the app routes AI requests through it and your keys never touch the browser. See <code className="bg-[var(--sb-warning-soft)] px-1 rounded">mini-services/ai-proxy/index.ts</code> for setup details.</p>
</div>
</div>
</div>
</>
);
}
