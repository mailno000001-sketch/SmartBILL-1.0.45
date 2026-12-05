import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ApiKeysTab from '@/components/smartbill/panels/settings/ApiKeysTab';
import type { ApiKeys } from '@/types';
import type React from 'react';

const { budgetMock } = vi.hoisted(() => ({
  budgetMock: {
    getDailyTokenBudget: vi.fn(),
    setDailyTokenBudget: vi.fn(),
    getAiUsageSummary: vi.fn(),
    DEFAULT_DAILY_TOKEN_BUDGET: 1_000_000,
  },
}));
vi.mock('@/services/integrations/cost-tracking', () => budgetMock);

vi.mock('@/services/ai-models', () => ({
  refreshScanModelCatalog: vi.fn().mockResolvedValue({}),
}));

const DEFAULT_EN_IN = (1_000_000).toLocaleString('en-IN');

function makeApiKeys(overrides: Partial<ApiKeys> = {}): ApiKeys {
  return {
    gemini: [],
    mistral: [],
    openrouter: [],
    groq: [],
    ...overrides,
  };
}

function makeProps(overrides: Partial<Parameters<typeof ApiKeysTab>[0]> = {}) {
  return {
    apiKeys: makeApiKeys(),
    setApiKeys: vi.fn(),
    tempApiKeys: makeApiKeys(),
    setTempApiKeys: vi.fn(),
    showApiKeys: false,
    setShowApiKeys: vi.fn(),
    confirmAction: vi.fn(),
    showToast: vi.fn(),
    navigateTo: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  budgetMock.getDailyTokenBudget.mockResolvedValue(1_000_000);
  budgetMock.setDailyTokenBudget.mockResolvedValue(undefined);
  budgetMock.getAiUsageSummary.mockResolvedValue({
    calls: 2, inputTokens: 4_000, outputTokens: 1_000, estimatedCostUsd: 0, totalTokens: 5_000,
  });
});

describe('ApiKeysTab — heading', () => {
  it('renders the "AI Provider Configuration" heading', async () => {
    render(<ApiKeysTab {...makeProps()} />);
    expect(screen.getByText('AI Provider Configuration')).toBeInTheDocument();
    await waitFor(() => expect(budgetMock.getDailyTokenBudget).toHaveBeenCalled());
  });
});

describe('ApiKeysTab — Daily AI Token Budget (v1.0.23)', () => {
  it('renders the budget section with the stop-on-exhaustion helper text', async () => {
    render(<ApiKeysTab {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 4, name: /Daily AI Token Budget/i })).toBeInTheDocument();
    expect(screen.getByText(/AI scanning stops when the daily budget is exhausted/i)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`usage resets at midnight\. Default: ${DEFAULT_EN_IN} tokens\.`))).toBeInTheDocument();
    await waitFor(() => expect(budgetMock.getDailyTokenBudget).toHaveBeenCalled());
  });

  it('loads the persisted budget + today\'s usage from cost-tracking', async () => {
    render(<ApiKeysTab {...makeProps()} />);
    await waitFor(() => expect(budgetMock.getDailyTokenBudget).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(budgetMock.getAiUsageSummary).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByLabelText('Daily AI token budget')).toHaveValue(1_000_000));
    expect(screen.getByText(`Used today: ${(5_000).toLocaleString('en-IN')} / ${DEFAULT_EN_IN} tokens · 2 AI calls`)).toBeInTheDocument();
  });

  it('saves a valid budget via setDailyTokenBudget with a success toast', async () => {
    budgetMock.getDailyTokenBudget.mockResolvedValue(1_000_000);
    const { showToast } = makeProps();
    render(<ApiKeysTab {...makeProps({ showToast })} />);
    const input = await screen.findByLabelText('Daily AI token budget');
    fireEvent.change(input, { target: { value: '2000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Budget/i }));
    await waitFor(() => expect(budgetMock.setDailyTokenBudget).toHaveBeenCalledWith(2_000_000));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(`Daily AI token budget set to ${(2_000_000).toLocaleString('en-IN')} tokens.`, 'success'));
  });

  it('clamps an under-range budget to the 10,000 floor before persisting', async () => {
    budgetMock.getDailyTokenBudget.mockResolvedValue(1_000_000);
    const { showToast } = makeProps();
    render(<ApiKeysTab {...makeProps({ showToast })} />);
    const input = await screen.findByLabelText('Daily AI token budget');
    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Budget/i }));
    await waitFor(() => expect(budgetMock.setDailyTokenBudget).toHaveBeenCalledWith(10_000));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.stringContaining('clamped to the allowed range'), 'success'));
  });

  it('clamps an over-range budget to the 10,000,000 ceiling before persisting', async () => {
    budgetMock.getDailyTokenBudget.mockResolvedValue(1_000_000);
    render(<ApiKeysTab {...makeProps()} />);
    const input = await screen.findByLabelText('Daily AI token budget');
    fireEvent.change(input, { target: { value: '999999999' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Budget/i }));
    await waitFor(() => expect(budgetMock.setDailyTokenBudget).toHaveBeenCalledWith(10_000_000));
  });

  it('shows an error toast (and persists nothing) for non-numeric input', async () => {
    budgetMock.getDailyTokenBudget.mockResolvedValue(1_000_000);
    const { showToast } = makeProps();
    render(<ApiKeysTab {...makeProps({ showToast })} />);
    const input = await screen.findByLabelText('Daily AI token budget');
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Budget/i }));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Enter a number between'), 'error'));
    expect(budgetMock.setDailyTokenBudget).not.toHaveBeenCalled();
  });

  it('disables the Save Budget button until the input differs from the persisted budget', async () => {
    budgetMock.getDailyTokenBudget.mockResolvedValue(1_000_000);
    render(<ApiKeysTab {...makeProps()} />);
    const input = await screen.findByLabelText('Daily AI token budget');
    const saveBtn = screen.getByRole('button', { name: /Save Budget/i }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
    fireEvent.change(input, { target: { value: '1500000' } });
    expect(saveBtn.disabled).toBe(false);
  });
});

describe('ApiKeysTab — new-user setup guide (renders only when every provider array is empty)', () => {
  it('renders the setup guide when every saved + temp array is empty', async () => {
    render(<ApiKeysTab {...makeProps()} />);
    expect(screen.getByText(/Enable the AI Smart Scanner — add at least one API key/i)).toBeInTheDocument();
    await waitFor(() => expect(budgetMock.getDailyTokenBudget).toHaveBeenCalled());
  });

  it.each([
    ['gemini', 'Option A: Gemini (Google) — recommended'],
    ['mistral', 'Option B: Mistral OCR — best for scanned/old bills'],
    ['openrouter', 'Option C: OpenRouter — one key, many free models'],
    ['groq', 'Option D: Groq — fastest free tier'],
  ] as const)('omits the setup guide when apiKeys.%s has at least one key', async (provider, label) => {
    render(<ApiKeysTab {...makeProps({ apiKeys: makeApiKeys({ [provider]: ['saved-key-123456'] }) })} />);
    expect(screen.queryByText(/Enable the AI Smart Scanner — add at least one API key/i)).not.toBeInTheDocument();
    void label;
    await waitFor(() => expect(budgetMock.getDailyTokenBudget).toHaveBeenCalled());
  });

  it('shows the "Go to AI Scanner" button inside the setup guide', async () => {
    render(<ApiKeysTab {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Go to AI Scanner/i })).toBeInTheDocument();
    await waitFor(() => expect(budgetMock.getDailyTokenBudget).toHaveBeenCalled());
  });

  it('calls navigateTo("scan") when "Go to AI Scanner" is clicked', async () => {
    const navigateTo = vi.fn();
    render(<ApiKeysTab {...makeProps({ navigateTo })} />);
    fireEvent.click(screen.getByRole('button', { name: /Go to AI Scanner/i }));
    expect(navigateTo).toHaveBeenCalledWith('scan');
    await waitFor(() => expect(budgetMock.getDailyTokenBudget).toHaveBeenCalled());
  });

  it('renders the four provider guide links', async () => {
    render(<ApiKeysTab {...makeProps()} />);
    expect(screen.getByText('Option A: Gemini (Google) — recommended')).toBeInTheDocument();
    expect(screen.getByText('Option B: Mistral OCR — best for scanned/old bills')).toBeInTheDocument();
    expect(screen.getByText('Option C: OpenRouter — one key, many free models')).toBeInTheDocument();
    expect(screen.getByText('Option D: Groq — fastest free tier')).toBeInTheDocument();
    await waitFor(() => expect(budgetMock.getDailyTokenBudget).toHaveBeenCalled());
  });

  it('renders the Security Notice section', async () => {
    render(<ApiKeysTab {...makeProps()} />);
    expect(screen.getByText('Security Notice')).toBeInTheDocument();
    await waitFor(() => expect(budgetMock.getDailyTokenBudget).toHaveBeenCalled());
  });
});

describe('ApiKeysTab — saved keys are locked and masked', () => {
  it('renders a masked, read-only row per saved key — the raw key is NEVER in the document', async () => {
    const secret = 'AIza-syGEMINI-secret-987654321';
    render(<ApiKeysTab {...makeProps({ apiKeys: makeApiKeys({ gemini: [secret] }) })} />);
    await screen.findByText('Saved · locked');
    expect(document.body.textContent).not.toContain(secret);
    expect(screen.queryByLabelText(/Gemini API key \d+/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Gemini (Google Direct) saved API key 1 (locked)')).toBeInTheDocument();
  });

  it('masks short keys completely except the last 2 characters', async () => {
    render(<ApiKeysTab {...makeProps({ apiKeys: makeApiKeys({ groq: ['shortkey12'] }) })} />);
    await screen.findByText('Saved · locked');
    expect(document.body.textContent).not.toContain('shortkey12');
  });

  it('Delete on a saved key opens a DELETE-typed confirmAction and the onConfirm removes it via setApiKeys', async () => {
    const secret = 'AIza-syGEMINI-secret-987654321';
    const props = makeProps({ apiKeys: makeApiKeys({ gemini: [secret] }) });
    render(<ApiKeysTab {...props} />);
    const delBtn = await screen.findByLabelText('Delete saved gemini key 1');
    fireEvent.click(delBtn);
    expect(props.confirmAction).toHaveBeenCalledTimes(1);
    const [msg, onConfirm, , requireText] = props.confirmAction.mock.calls[0] as unknown as [string, () => void, unknown, string | null];
    expect(msg).toContain('Type DELETE to confirm');
    expect(requireText).toBe('DELETE');
    onConfirm();
    expect(props.setApiKeys).toHaveBeenCalledTimes(1);
    const updater = props.setApiKeys.mock.calls[0][0] as (_prev: ApiKeys) => ApiKeys;
    const next = updater(makeApiKeys({ gemini: [secret] }));
    expect(next.gemini).toEqual([]);
    expect(props.showToast).toHaveBeenCalledWith('API key deleted.');
  });

  it('Delete on a saved Mistral key preserves the other providers in the updater', async () => {
    const props = makeProps({
      apiKeys: makeApiKeys({ gemini: ['g-key'], mistral: ['m-key-12345678'], groq: ['q-key-12345678'] }),
    });
    render(<ApiKeysTab {...props} />);
    fireEvent.click(screen.getByLabelText('Delete saved mistral key 1'));
    const onConfirm = props.confirmAction.mock.calls[0][1] as () => void;
    onConfirm();
    const updater = props.setApiKeys.mock.calls[0][0] as (_prev: ApiKeys) => ApiKeys;
    const next = updater(makeApiKeys({ gemini: ['g-key'], mistral: ['m-key-12345678'], groq: ['q-key-12345678'] }));
    expect(next.mistral).toEqual([]);
    expect(next.gemini).toEqual(['g-key']);
    expect(next.groq).toEqual(['q-key-12345678']);
  });

  it('Test on a saved key validates with a minimal fetch and reports success', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const props = makeProps({ apiKeys: makeApiKeys({ gemini: ['AIza-test-key-123456'] }) });
    render(<ApiKeysTab {...props} />);
    fireEvent.click(screen.getByLabelText('Test saved gemini key 1'));
    await waitFor(() => expect(props.showToast).toHaveBeenCalledWith('✓ Key is valid!', 'success'));
    expect(fetchMock).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models',
      expect.objectContaining({ headers: { 'x-goog-api-key': 'AIza-test-key-123456' } })
    );
    vi.unstubAllGlobals();
  });

  it('Test on a saved Groq key hits the Groq models endpoint with Bearer auth', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const props = makeProps({ apiKeys: makeApiKeys({ groq: ['gsk_test-key-123456'] }) });
    render(<ApiKeysTab {...props} />);
    fireEvent.click(screen.getByLabelText('Test saved groq key 1'));
    await waitFor(() => expect(props.showToast).toHaveBeenCalledWith('✓ Key is valid!', 'success'));
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.groq.com/openai/v1/models',
      expect.objectContaining({ headers: { Authorization: 'Bearer gsk_test-key-123456' } })
    );
    vi.unstubAllGlobals();
  });
});

describe('ApiKeysTab — new-key rows (editable until saved)', () => {
  it('adds an empty gemini key when "Add Gemini Key" is clicked', () => {
    const props = makeProps();
    render(<ApiKeysTab {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Gemini Key/i }));
    expect(props.setTempApiKeys).toHaveBeenCalledTimes(1);
    expect(props.setTempApiKeys).toHaveBeenCalledWith(makeApiKeys({ gemini: [''] }));
  });

  it('renders one editable input row per tempApiKeys entry with password masking when hidden', () => {
    render(<ApiKeysTab {...makeProps({ tempApiKeys: makeApiKeys({ gemini: ['draft-key'] }) })} />);
    const input = screen.getByLabelText('New gemini API key 1') as HTMLInputElement;
    expect(input.value).toBe('draft-key');
    expect(input.type).toBe('password');
  });

  it('uses text input type when showApiKeys is true', () => {
    render(<ApiKeysTab {...makeProps({ tempApiKeys: makeApiKeys({ gemini: ['draft-key'] }), showApiKeys: true })} />);
    expect((screen.getByLabelText('New gemini API key 1') as HTMLInputElement).type).toBe('text');
  });

  it('updates the draft key on input change via setTempApiKeys', () => {
    const props = makeProps({ tempApiKeys: makeApiKeys({ gemini: ['draft-key'] }) });
    render(<ApiKeysTab {...props} />);
    fireEvent.change(screen.getByLabelText('New gemini API key 1'), { target: { value: 'edited' } });
    expect(props.setTempApiKeys).toHaveBeenCalledTimes(1);
    expect(props.setTempApiKeys).toHaveBeenCalledWith(makeApiKeys({ gemini: ['edited'] }));
  });

  it('toggles showApiKeys via the eye button', () => {
    const props = makeProps({ tempApiKeys: makeApiKeys({ gemini: ['draft-key'] }) });
    render(<ApiKeysTab {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Show API keys/i }));
    expect(props.setShowApiKeys).toHaveBeenCalledWith(true);
  });

  it('removing an unsaved row opens a plain confirm (no DELETE requirement) and filters the row', () => {
    const props = makeProps({ tempApiKeys: makeApiKeys({ gemini: ['draft-key'] }) });
    render(<ApiKeysTab {...props} />);
    fireEvent.click(screen.getByLabelText('Remove unsaved key row'));
    expect(props.confirmAction).toHaveBeenCalledTimes(1);
    const [msg, onConfirm, , requireText] = props.confirmAction.mock.calls[0] as unknown as [string, () => void, unknown, string | null];
    expect(msg).toContain('Remove this unsaved key row?');
    expect(requireText).toBeUndefined();
    onConfirm();
    expect(props.setTempApiKeys).toHaveBeenCalledWith(makeApiKeys({ gemini: [] }));
  });

  it('renders editable OpenRouter + Groq new-key rows', () => {
    render(<ApiKeysTab {...makeProps({ tempApiKeys: makeApiKeys({ openrouter: ['sk-or-draft'], groq: ['gsk_draft'] }) })} />);
    expect(screen.getByLabelText('New openrouter API key 1')).toBeInTheDocument();
    expect(screen.getByLabelText('New groq API key 1')).toBeInTheDocument();
  });

  it('renders all four provider section headings', () => {
    render(<ApiKeysTab {...makeProps()} />);
    expect(screen.getByText('Gemini (Google Direct)')).toBeInTheDocument();
    expect(screen.getByText('Mistral (OCR pipeline)')).toBeInTheDocument();
    expect(screen.getByText('OpenRouter (free-tier models)')).toBeInTheDocument();
    expect(screen.getByText('Groq (free tier)')).toBeInTheDocument();
  });
});

describe('ApiKeysTab — Save All Keys (v1.0.23 append semantics)', () => {
  it('renders the "Save All Keys" button', () => {
    render(<ApiKeysTab {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Save All Keys/i })).toBeInTheDocument();
  });

  it('with nothing entered, shows an info toast and never touches the saved keys', () => {
    const props = makeProps();
    render(<ApiKeysTab {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Save All Keys/i }));
    expect(props.confirmAction).not.toHaveBeenCalled();
    expect(props.setApiKeys).not.toHaveBeenCalled();
    expect(props.showToast).toHaveBeenCalledWith('No new keys to save — enter a key first.', 'info');
  });

  it('opens a lock-warning confirm and the onConfirm APPENDS the new keys (dedupe) + clears temp + toasts', () => {
    const props = makeProps({
      apiKeys: makeApiKeys({ gemini: ['existing-saved'] }),
      tempApiKeys: makeApiKeys({ gemini: ['  new-key-1  ', 'existing-saved', ''], mistral: ['mistral-new'] }),
    });
    render(<ApiKeysTab {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Save All Keys/i }));
    expect(props.confirmAction).toHaveBeenCalledTimes(1);
    const [msg, onConfirm] = props.confirmAction.mock.calls[0] as unknown as [string, () => void];
    expect(msg).toContain('keys are locked and masked');
    onConfirm();
    expect(props.setApiKeys).toHaveBeenCalledTimes(1);
    const updater = props.setApiKeys.mock.calls[0][0] as (_prev: ApiKeys) => ApiKeys;
    const next = updater(makeApiKeys({ gemini: ['existing-saved'] }));
    expect(next.gemini).toEqual(['existing-saved', 'new-key-1']);
    expect(next.mistral).toEqual(['mistral-new']);
    expect(props.setTempApiKeys).toHaveBeenCalledWith({ gemini: [], mistral: [], openrouter: [], groq: [] });
    expect(props.showToast).toHaveBeenCalledWith('2 API keys saved and locked. 1 duplicate skipped.');
  });
});
