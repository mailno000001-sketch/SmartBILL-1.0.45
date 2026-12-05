
import { AI_MODEL_PRICING } from '@/constants';
import { _appendIdbArray } from './_internal';
import { logger } from '../logger';

interface AiUsageRecord {
  timestamp: number;
  provider: 'gemini' | 'mistral' | 'openrouter' | 'groq';
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export interface AiUsageSummary {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  totalTokens: number;
}

const USAGE_KEY = 'smartbill_ai_usage';
const BUDGET_KEY = 'smartbill_ai_daily_budget';
export const DEFAULT_DAILY_TOKEN_BUDGET = 1_000_000;

export async function recordAiUsage(record: AiUsageRecord): Promise<void> {
  try {
    await _appendIdbArray<AiUsageRecord>(USAGE_KEY, record, 1000);
  } catch (e) {
    logger.warn('recordAiUsage failed', { module: 'cost-tracking', extra: { error: e instanceof Error ? e.message : String(e) } });
  }
}

export async function getAiUsageSummary(): Promise<AiUsageSummary> {
  try {
    const { idb } = await import('../idb');
    const records = (await idb.get<AiUsageRecord[]>(USAGE_KEY)) || [];
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayRecords = records.filter(r => r.timestamp >= dayStart);
    const inputTokens = dayRecords.reduce((s, r) => s + r.inputTokens, 0);
    const outputTokens = dayRecords.reduce((s, r) => s + r.outputTokens, 0);
    return {
      calls: dayRecords.length,
      inputTokens,
      outputTokens,
      estimatedCostUsd: dayRecords.reduce((s, r) => s + r.estimatedCostUsd, 0),
      totalTokens: inputTokens + outputTokens,
    };
  } catch {
    return { calls: 0, inputTokens: 0, outputTokens: 0, estimatedCostUsd: 0, totalTokens: 0 };
  }
}

export function estimateAiCost(provider: 'gemini' | 'mistral' | 'openrouter' | 'groq', model: string, inputTokens: number, outputTokens: number): number {
  void provider; 
  const p = AI_MODEL_PRICING[model] || { input: 0.50, output: 0.50 };
  return (inputTokens / 1_000_000 * p.input) + (outputTokens / 1_000_000 * p.output);
}

export async function getDailyTokenBudget(): Promise<number> {
  try {
    const { idb } = await import('../idb');
    const v = await idb.get<number>(BUDGET_KEY);
    return typeof v === 'number' && v > 0 ? v : DEFAULT_DAILY_TOKEN_BUDGET;
  } catch {
    return DEFAULT_DAILY_TOKEN_BUDGET;
  }
}

export async function setDailyTokenBudget(tokens: number): Promise<void> {
  try {
    const { idb } = await import('../idb');
    await idb.set(BUDGET_KEY, Math.max(0, Math.floor(tokens)));
  } catch {  }
}

export async function checkAiBudgetCap(): Promise<
  { ok: true; used: number; budget: number } | { ok: false; used: number; budget: number }
> {
  const [summary, budget] = await Promise.all([getAiUsageSummary(), getDailyTokenBudget()]);
  if (summary.totalTokens >= budget) {
    return { ok: false, used: summary.totalTokens, budget };
  }
  return { ok: true, used: summary.totalTokens, budget };
}

export function estimateTokensFromText(
  outputText: string,
  promptText?: string
): { inputTokens: number; outputTokens: number } {
  const outputTokens = Math.ceil((outputText || '').length / 4);
  const inputTokens = promptText ? Math.ceil(promptText.length / 4) : 0;
  return { inputTokens, outputTokens };
}
