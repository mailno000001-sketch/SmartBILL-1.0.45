
import { idb } from './idb';

export type PersistToastFn = (
  _msg: string,
  _type?: string,
  _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string },
) => void;

export function persistIdbQuiet(
  key: string,
  value: unknown,
  showToast?: PersistToastFn,
  label = 'panel data',
): void {
  idb.set(key, value).catch((err: unknown) => {
    const name = err instanceof Error ? err.name : undefined;
    if (name === 'QuotaExceededError' && showToast) {
      showToast(
        `Storage limit reached! ${label} could not be saved. Export a backup and clear old records (Settings → Data Management).`,
        'error',
        { persistent: true },
      );
    } else {
      console.warn(`[persist] idb.set("${key}") failed${label ? ` (${label})` : ''}:`, err);
    }
  });
}
