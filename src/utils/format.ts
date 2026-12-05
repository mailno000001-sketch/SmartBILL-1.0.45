
import { safeNum } from './validation';

const MONTHS_MAP: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

const ONES = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

export const MS_PER_DAY = 86_400_000;

export const formatDate = (dateStr: string): string => {
  if (!dateStr || dateStr === 'Invalid Date') return '';
  const normalized = normalizeDate(dateStr);
  const parts = normalized.split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  const monthIdx = parseInt(m, 10) - 1;
  const dayNum = parseInt(d, 10);
  const yearNum = parseInt(y, 10);
  if (isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) return dateStr;
  if (isNaN(dayNum) || dayNum < 1 || dayNum > 31) return dateStr;
  if (isNaN(yearNum) || yearNum < 1900 || yearNum > 2100) return dateStr;
  const test = new Date(yearNum, monthIdx, dayNum);
  if (test.getDate() !== dayNum || test.getMonth() !== monthIdx) return dateStr;
  return `${d}/${m}/${y}`;
};

export const formatDDMMYYYY = (dateStr: string): string => {
  const normalized = normalizeDate(dateStr || '');
  const parts = normalized.split('-');
  if (parts.length !== 3) return dateStr || '';
  const [y, m, d] = parts;
  if (!/^\d{4}$/.test(y) || !/^\d{2}$/.test(m) || !/^\d{2}$/.test(d)) return dateStr || '';
  return `${d}/${m}/${y}`;
};

export const formatDateTime = (ts: number, withSeconds = false): string => {
  if (typeof ts !== 'number' || !isFinite(ts) || isNaN(ts)) return '';
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return withSeconds ? `${dd}/${mm}/${yyyy}, ${hh}:${mi}:${ss}` : `${dd}/${mm}/${yyyy}, ${hh}:${mi}`;
};

export const normalizeDate = (input: string): string => {
  if (!input || typeof input !== 'string') return '';
  const s = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  const ymd = s.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/);
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  const dmyText = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[\s-](\d{4})$/);
  if (dmyText) {
    const m = MONTHS_MAP[dmyText[2].toLowerCase()];
    if (m !== undefined) {
      return `${dmyText[3]}-${String(m + 1).padStart(2, '0')}-${dmyText[1].padStart(2, '0')}`;
    }
  }
  const mdyText = s.match(/^([A-Za-z]{3})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mdyText) {
    const m = MONTHS_MAP[mdyText[1].toLowerCase()];
    if (m !== undefined) {
      return `${mdyText[3]}-${String(m + 1).padStart(2, '0')}-${mdyText[2].padStart(2, '0')}`;
    }
  }
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return s;
};

export const todayISO = (): string => {
  if (typeof Date === 'undefined') return '';
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const dateToLocalISO = (d: Date): string => {
  if (!d || isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const _currencyFormatterCache = new Map<string, Intl.NumberFormat>();
const _getCurrencyFormatter = (locale: string, currency: string): Intl.NumberFormat => {
  const key = `${locale}|${currency}`;
  let fmt = _currencyFormatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 });
    _currencyFormatterCache.set(key, fmt);
  }
  return fmt;
};

export const formatCurrency = (amount: number, currency = 'INR'): string => {
  return _formatWithFallback(amount, currency);
};

function _formatWithFallback(amount: number, currency: string): string {
  const value = safeNum(amount);
  try {
    const isWorker = typeof self !== 'undefined' && typeof (self as { importScripts?: unknown }).importScripts === 'function';
    if (isWorker) {
      return (currency === 'INR' ? '₹' : '') + groupIndian(value.toFixed(2));
    }
    const locale = currency === 'INR' ? 'en-IN' : 'en-US';
    return _getCurrencyFormatter(locale, currency).format(value);
  } catch {
    return '₹' + groupIndian(value.toFixed(2));
  }
}

function groupIndian(s: string): string {
  const parts = s.split('.');
  let intPart = parts[0];
  const sign = intPart.startsWith('-') ? '-' : '';
  if (sign) intPart = intPart.substring(1);
  if (intPart.length <= 3) return sign + intPart + (parts[1] ? '.' + parts[1] : '');
  const last3 = intPart.substring(intPart.length - 3);
  let rest = intPart.substring(0, intPart.length - 3);
  rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return sign + rest + ',' + last3 + (parts[1] ? '.' + parts[1] : '');
}

export const convertNumberToWords = (amount: number): string => {
  if (!isFinite(amount)) return 'Invalid Amount';
  let num = parseFloat(Number(amount).toFixed(2));
  if (num === 0) return 'Zero Rupees Only';
  let isNegative = false;
  if (num < 0) { isNegative = true; num = Math.abs(num); }
  const numParts = num.toFixed(2).split('.');
  const intPart = numParts[0], decPart = numParts[1];
  const toWords = (n: string | number): string => {
    if (n === 0 || n === '0' || n === '00') return '';
    let str = ''; n = String(n).replace(/^0+/, ''); if (!n) return '';
    const newLen = n.length;
    if (newLen > 17) return 'Amount too large ';
    if (newLen > 15) { const hi = toWords(n.slice(0, newLen - 15)); const lo = toWords(n.slice(newLen - 15)); return (hi ? hi + 'Padma ' : 'Padma ') + lo; }
    if (newLen > 13) { const hi = toWords(n.slice(0, newLen - 13)); const lo = toWords(n.slice(newLen - 13)); return (hi ? hi + 'Neel ' : 'Neel ') + lo; }
    if (newLen > 11) { const hi = toWords(n.slice(0, newLen - 11)); const lo = toWords(n.slice(newLen - 11)); return (hi ? hi + 'Kharab ' : 'Kharab ') + lo; }
    if (newLen > 9) { const hi = toWords(n.slice(0, newLen - 9)); const lo = toWords(n.slice(newLen - 9)); return (hi ? hi + 'Arab ' : 'Arab ') + lo; }
    if (newLen > 7) { const hi = toWords(n.slice(0, newLen - 7)); const lo = toWords(n.slice(newLen - 7)); return (hi ? hi + 'Crore ' : 'Crore ') + lo; }
    if (newLen > 5) { const hi = toWords(n.slice(0, newLen - 5)); const lo = toWords(n.slice(newLen - 5)); return (hi ? hi + 'Lakh ' : 'Lakh ') + lo; }
    if (newLen > 3) { const hi = toWords(n.slice(0, newLen - 3)); const lo = toWords(n.slice(newLen - 3)); return (hi ? hi + 'Thousand ' : 'Thousand ') + lo; }
    if (newLen === 3) { str += ONES[Number(n[0])] + 'Hundred ' + (n.slice(1) !== '00' ? 'and ' : '') + toWords(n.slice(1)); return str; }
    if (newLen === 2) return Number(n) < 20 ? ONES[Number(n)] : TENS[Number(n[0])] + ' ' + ONES[Number(n[1])];
    if (newLen === 1) return ONES[Number(n)];
    return str;
  };
  let r = toWords(intPart);
  if (parseInt(decPart, 10) > 0) r += (r ? ' and ' : '') + decPart + '/100';
  r += ' Rupees Only';
  if (isNegative) r = '(' + r + ')';
  return r.replace(/ {2,}/g, ' ').trim();
};

export const downloadJson = (filename: string, payload: unknown): void => {
  const seen = new WeakSet();
  const blob = new Blob([JSON.stringify(payload, (_key, value) => {
    if (typeof value === 'object' && value !== null) {
      if (seen.has(value)) return undefined;
      seen.add(value);
    }
    return value;
  }, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};
