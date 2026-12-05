
import type { InvoiceItem, Party } from '../types';
import { safeNum } from './validation';
import { MS_PER_DAY } from './format';

export const uuid = (): string =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);

export function mergeById<T extends { id?: string }>(
  base: readonly T[] | undefined | null,
  incoming: readonly T[],
): T[] {
  const map = new Map((base || []).map(p => [p.id, p]));
  incoming.forEach(p => { if (p && p.id) map.set(p.id, p); });
  return Array.from(map.values());
}

export function mixStringIntoHash(fieldHash: number, s: string | number | undefined): number {
  const str = s === undefined || s === null ? '' : String(s);
  for (let i = 0; i < str.length; i++) {
    fieldHash = (Math.imul(fieldHash, 31) + str.charCodeAt(i)) | 0;
  }
  return (Math.imul(fieldHash, 31) + 124) | 0;
}

export const normalizeForMatching = (str: string): string =>
  !str ? '' : String(str).toLowerCase().replace(/[^a-z0-9]/g, '');

export function isInvoiceOverdue(status: string, balance: number, dueDate?: string, issueDate?: string): boolean {
  if (!status) return false;
  if (status === 'Paid') return false;
  if (safeNum(balance) <= 0) return false;
  let dueMs: number | null = null;
  if (dueDate) {
    const t = new Date(dueDate).getTime();
    if (!Number.isNaN(t)) dueMs = t;
  }
  if (dueMs === null && issueDate) {
    const t = new Date(issueDate).getTime();
    if (!Number.isNaN(t)) dueMs = t + 30 * MS_PER_DAY;
  }
  if (dueMs === null) return false;
  const dueLocal = new Date(dueMs);
  if (!Number.isNaN(dueLocal.getTime())) {
    const localMidnight = new Date(dueLocal.getFullYear(), dueLocal.getMonth(), dueLocal.getDate()).getTime();
    return Date.now() > localMidnight + MS_PER_DAY - 1;
  }
  return Date.now() > dueMs + MS_PER_DAY - 1;
}

export const deepClone = <T>(obj: T): T => {
  if (typeof structuredClone === 'function') return structuredClone(obj);
  try { return JSON.parse(JSON.stringify(obj)); } catch { return obj; }
};

export const PRINT_CONSTANTS = {
  USABLE_HEIGHT_FIRST_PAGE: 700,
  USABLE_HEIGHT_NEXT_PAGES: 950,
  TOTALS_BLOCK_HEIGHT: 340,
  MIN_ITEM_HEIGHT: 22,
  ITEM_LINE_HEIGHT: 15,
  ITEM_PADDING: 8,
  CHARS_PER_LINE: 28,
} as const;

export const getPaginatedItems = (items: InvoiceItem[]): InvoiceItem[][] => {
  if (!items || items.length === 0) return [[]];
  const indexedItems = items.map((item, idx) => ({ ...item, originalIndex: idx + 1 }));
  const { USABLE_HEIGHT_FIRST_PAGE, USABLE_HEIGHT_NEXT_PAGES, TOTALS_BLOCK_HEIGHT, MIN_ITEM_HEIGHT, ITEM_LINE_HEIGHT, ITEM_PADDING, CHARS_PER_LINE } = PRINT_CONSTANTS;
  const pages: InvoiceItem[][] = []; let currentPage: InvoiceItem[] = [], currentHeight = 0;
  for (let i = 0; i < indexedItems.length; i++) {
    const item = indexedItems[i]; const desc = item.description || '';
    let estimatedLines = 1; desc.split('\n').forEach((line: string) => { estimatedLines += Math.max(0, Math.ceil(line.length / CHARS_PER_LINE) - 1); });
    const itemHeight = Math.max(MIN_ITEM_HEIGHT, estimatedLines * ITEM_LINE_HEIGHT + ITEM_PADDING);
    const isFirstPage = pages.length === 0;
    const maxAllowedHeight = isFirstPage ? USABLE_HEIGHT_FIRST_PAGE : USABLE_HEIGHT_NEXT_PAGES;
    if (i === indexedItems.length - 1 && currentHeight + itemHeight + TOTALS_BLOCK_HEIGHT > maxAllowedHeight && currentPage.length > 0) { pages.push(currentPage); currentPage = []; currentHeight = 0; }
    else if (i !== indexedItems.length - 1 && currentHeight + itemHeight > maxAllowedHeight && currentPage.length > 0) { pages.push(currentPage); currentPage = []; currentHeight = 0; }
    currentPage.push(item); currentHeight += itemHeight;
  }
  if (currentPage.length > 0) pages.push(currentPage);
  return pages;
};

export const shiftArrayItem = <T>(arr: T[], index: number, direction: 'up' | 'down'): T[] => {
  const newArr = [...(arr || [])];
  if (direction === 'up' && index > 0) [newArr[index - 1], newArr[index]] = [newArr[index], newArr[index - 1]];
  else if (direction === 'down' && index < newArr.length - 1) [newArr[index], newArr[index + 1]] = [newArr[index + 1], newArr[index]];
  return newArr;
};

export const mergeArraysById = <T extends { id?: string; updatedAt?: number; _rev?: number }>(
  localArr: T[] | null | undefined,
  incomingArr: T[] | null | undefined
): T[] => {
  const map = new Map<string, T>((localArr || []).map((item) => [item.id!, item]));
  (incomingArr || []).forEach((item) => {
    if (!item || !item.id) return;
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
      return;
    }
    const existingTime = existing.updatedAt || existing._rev || 0;
    const incomingTime = item.updatedAt || item._rev || 0;
    if (incomingTime > existingTime) {
      map.set(item.id, item);
    }
  });
  return Array.from(map.values()).sort((a, b) => {
    const at = (a && typeof a.updatedAt === 'number') ? a.updatedAt : 0;
    const bt = (b && typeof b.updatedAt === 'number') ? b.updatedAt : 0;
    return bt - at;
  });
};

export function upsertPartyUnique(
  arr: Party[],
  name: string,
  address: string,
  gst: string,
  pan: string,
  udyam: string,
): boolean {
  if (!name || String(name).trim() === '') return false;
  const cleanNameStr = (str: string) => String(str || '').replace(/(\s*\([^)]*\)\s*)+$/, '').trim();
  const normName = normalizeForMatching(cleanNameStr(name));
  const normGst = normalizeForMatching(gst);
  const normPan = normalizeForMatching(pan);
  const normUdyam = normalizeForMatching(udyam);
  const existingIndex = arr.findIndex(p => {
    if (normGst && p.gstNo && normalizeForMatching(p.gstNo) === normGst) return true;
    if (normPan && p.panNo && normalizeForMatching(p.panNo) === normPan) return true;
    if (normUdyam && p.udyogAadhaar && normalizeForMatching(p.udyogAadhaar) === normUdyam) return true;
    if (normalizeForMatching(cleanNameStr(p.name)) === normName) return true;
    return false;
  });
  if (existingIndex === -1) {
    arr.push({ id: uuid(), name: cleanNameStr(name), address: address || '', gstNo: gst || '', bankDetails: '', panNo: pan || '', udyogAadhaar: udyam || '' });
    return true;
  }
  const existing = { ...arr[existingIndex] };
  let updated = false;
  if (address?.trim() && !existing.address) { existing.address = address.trim(); updated = true; }
  if (gst?.trim() && !existing.gstNo) { existing.gstNo = gst.trim(); updated = true; }
  if (pan?.trim() && !existing.panNo) { existing.panNo = pan.trim(); updated = true; }
  if (udyam?.trim() && !existing.udyogAadhaar) { existing.udyogAadhaar = udyam.trim(); updated = true; }
  const newClean = cleanNameStr(name);
  if (newClean) {
    if (newClean.length > existing.name.length) { existing.name = newClean; updated = true; }
    else if (!existing.name) { existing.name = newClean; updated = true; }
  }
  if (updated) { arr[existingIndex] = existing; }
  return updated;
}
