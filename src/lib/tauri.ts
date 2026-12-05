
import { isTauri } from '@tauri-apps/api/core';

export function isDesktop(): boolean {
  return isTauri();
}

export async function tryOpenViaShell(url: string): Promise<boolean> {
  if (!isDesktop()) return false;
  try {
    const { open } = await import('@tauri-apps/plugin-shell');
    await open(url);
    return true;
  } catch (err) {
    console.warn('[tauri] shell.open failed:', err);
    return false;
  }
}
