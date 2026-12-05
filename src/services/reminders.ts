
import { LOCAL_STORAGE_KEYS } from '@/constants';
import { idb } from './idb';

export interface ReminderWebhookConfig {
  url: string;
  token: string;
}

const WEBHOOK_KV_KEY = LOCAL_STORAGE_KEYS.REMINDER_WEBHOOK;

let cachedConfig: ReminderWebhookConfig | null = null;

function emptyConfig(): ReminderWebhookConfig {
  return { url: '', token: '' };
}

function readLegacyWebhookConfig(): ReminderWebhookConfig | null {
  try {
    const raw = localStorage.getItem(WEBHOOK_KV_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReminderWebhookConfig>;
    const url = typeof parsed.url === 'string' ? parsed.url : '';
    const token = typeof parsed.token === 'string' ? parsed.token : '';
    if (!url && !token) return null;
    return { url, token };
  } catch {
    return null;
  }
}

function coerceConfig(value: unknown): ReminderWebhookConfig | null {
  if (!value || typeof value !== 'object') return null;
  const parsed = value as Partial<ReminderWebhookConfig>;
  const url = typeof parsed.url === 'string' ? parsed.url : '';
  const token = typeof parsed.token === 'string' ? parsed.token : '';
  if (!url && !token) return null;
  return { url, token };
}

export async function loadReminderWebhookConfig(): Promise<ReminderWebhookConfig> {
  let stored: ReminderWebhookConfig | null = null;
  try {
    stored = coerceConfig(await idb.get<unknown>(WEBHOOK_KV_KEY));
  } catch {
    stored = null; 
  }
  const legacy = readLegacyWebhookConfig();
  if (!stored && legacy) {
    try {
      await idb.set(WEBHOOK_KV_KEY, { url: legacy.url.trim(), token: legacy.token.trim() });
    } catch {
    }
    try { localStorage.removeItem(WEBHOOK_KV_KEY); } catch {  }
    cachedConfig = legacy;
  } else {
    cachedConfig = stored ?? emptyConfig();
  }
  return cachedConfig;
}

export function getReminderWebhookConfig(): ReminderWebhookConfig {
  return cachedConfig ?? emptyConfig();
}

export function saveReminderWebhookConfig(cfg: ReminderWebhookConfig): void {
  const normalized = { url: (cfg.url || '').trim(), token: (cfg.token || '').trim() };
  cachedConfig = normalized;
  void idb
    .set(WEBHOOK_KV_KEY, normalized)
    .catch(() => {  });
}

export function isUsableWebhookUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  return trimmed.length > 0 && /^https?:\/\//i.test(trimmed);
}

export interface ReminderDispatchPayload {
  event: 'smartbill.payment_reminder';
  method: string;
  to: string;
  subject: string;
  message: string;
  invoice: {
    number: string;
    date: string;
    dueDate: string;
    currency: string;
    grandTotal: number;
    balance: number;
    daysOverdue: number;
    seller: string;
    buyer: string;
    buyerGst: string;
  };
  sentAt: string;
}

export interface ReminderDispatchResult {
  status: 'sent' | 'failed' | 'skipped';
  detail: string;
  httpStatus?: number;
}

export async function dispatchReminderWebhook(
  payload: ReminderDispatchPayload,
  config: ReminderWebhookConfig,
): Promise<ReminderDispatchResult> {
  const url = (config.url || '').trim();
  if (!isUsableWebhookUrl(url)) {
    return {
      status: 'skipped',
      detail:
        'No reminder webhook is configured — the reminder was logged locally only. Enter a webhook URL (Settings-free: the Send Reminder dialog) to deliver Email/SMS/WhatsApp through your own gateway.',
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 11_000);
  try {
    const res = await fetch('/api/reminders/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        token: (config.token || '').trim(),
        payload,
      }),
      signal: controller.signal,
    });
    if (res.ok) {
      const data = (await res.json()) as {
        ok?: boolean;
        httpStatus?: number;
        detail?: string;
      };
      if (data.ok) {
        return {
          status: 'sent',
          httpStatus: data.httpStatus,
          detail: data.detail || `Webhook accepted the reminder (HTTP ${data.httpStatus ?? 200}).`,
        };
      }
      return {
        status: 'failed',
        httpStatus: data.httpStatus,
        detail: data.detail || `Webhook rejected the reminder (HTTP ${data.httpStatus ?? 'unknown'}).`,
      };
    }
    let message = `The reminder relay returned HTTP ${res.status}.`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
    }
    return { status: 'failed', httpStatus: res.status, detail: message };
  } catch (err: unknown) {
    const aborted =
      controller.signal.aborted ||
      (err instanceof Error && err.name === 'AbortError');
    return {
      status: 'failed',
      detail: aborted
        ? 'The reminder relay timed out (11s).'
        : `The reminder relay could not be reached (${err instanceof Error ? err.message : 'network error'}).`,
    };
  } finally {
    clearTimeout(timer);
  }
}
