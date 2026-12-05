import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  formatDate,
  formatDDMMYYYY,
  normalizeDate,
  formatCurrency,
  convertNumberToWords,
  todayISO,
  dateToLocalISO,
  downloadJson} from '@/utils/format';

describe('formatDate', () => {
  it('formats ISO date string', () => {
    expect(formatDate('2025-01-15')).toBe('15/01/2025');
  });

  it('formats DMY date with / separator', () => {
    expect(formatDate('15/01/2025')).toBe('15/01/2025');
  });

  it('formats DMY date with - separator', () => {
    expect(formatDate('15-01-2025')).toBe('15/01/2025');
  });

  it('handles text-month format (15-Jan-2025)', () => {
    expect(formatDate('15-Jan-2025')).toBe('15/01/2025');
  });

  it('handles text-month format (Jan 15, 2025)', () => {
    expect(formatDate('Jan 15, 2025')).toBe('15/01/2025');
  });

  it('returns empty string for null/empty input', () => {
    expect(formatDate('')).toBe('');
    expect(formatDate('Invalid Date')).toBe('');
  });

  it('returns original string for invalid date', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date');
  });

  it('rejects impossible calendar dates (Feb 31)', () => {
    expect(formatDate('2025-02-31')).toBe('2025-02-31');
  });

  it('handles different months', () => {
    expect(formatDate('2025-12-25')).toBe('25/12/2025');
    expect(formatDate('2025-03-01')).toBe('01/03/2025');
  });

  it('returns original for day > 31', () => {
    expect(formatDate('2025-01-32')).toBe('2025-01-32');
  });

  it('returns original for month > 12 (monthIdx > 11)', () => {
    expect(formatDate('2025-13-15')).toBe('2025-13-15');
  });

  it('returns original for year < 1900', () => {
    expect(formatDate('1899-06-15')).toBe('1899-06-15');
  });

  it('returns original for year > 2100', () => {
    expect(formatDate('2101-06-15')).toBe('2101-06-15');
  });

  it('returns original for non-numeric date parts that split into 3', () => {
    expect(formatDate('abc-def-ghi')).toBe('abc-def-ghi');
  });

  it('returns original when normalizeDate yields a non-3-part string', () => {
    expect(formatDate('notadate')).toBe('notadate');
  });

  it('returns original when normalizeDate yields a 4-part string', () => {
    expect(formatDate('a-b-c-d')).toBe('a-b-c-d');
  });

  it('accepts Feb 29 on a leap year (2024)', () => {
    expect(formatDate('2024-02-29')).toBe('29/02/2024');
  });

  it('rejects Feb 29 on a non-leap year (2025)', () => {
    expect(formatDate('2025-02-29')).toBe('2025-02-29');
  });

  it('rejects Apr 31 (April has 30 days)', () => {
    expect(formatDate('2025-04-31')).toBe('2025-04-31');
  });

  it('accepts Apr 30 (last valid day of April)', () => {
    expect(formatDate('2025-04-30')).toBe('30/04/2025');
  });

  it('accepts Jan 31 (January has 31 days)', () => {
    expect(formatDate('2025-01-31')).toBe('31/01/2025');
  });

  it('formats all 12 months correctly (DD/MM/YYYY, zero-padded)', () => {
    for (let m = 0; m < 12; m++) {
      const iso = `2025-${String(m + 1).padStart(2, '0')}-15`;
      expect(formatDate(iso)).toBe(`15/${String(m + 1).padStart(2, '0')}/2025`);
    }
  });

  it('accepts year 1900 (lower boundary)', () => {
    expect(formatDate('1900-01-01')).toBe('01/01/1900');
  });

  it('accepts year 2100 (upper boundary)', () => {
    expect(formatDate('2100-12-31')).toBe('31/12/2100');
  });

  it('formats single-digit day and month from DMY', () => {
    expect(formatDate('5/1/2025')).toBe('05/01/2025');
  });

  it('formats DMY with . separator', () => {
    expect(formatDate('15.01.2025')).toBe('15/01/2025');
  });

  it('formats YMD with . separator', () => {
    expect(formatDate('2025.01.15')).toBe('15/01/2025');
  });

  it('formats YMD with / separator', () => {
    expect(formatDate('2025/01/15')).toBe('15/01/2025');
  });
});

describe('formatDDMMYYYY', () => {
  it('formats ISO date string', () => {
    expect(formatDDMMYYYY('2025-01-15')).toBe('15/01/2025');
  });

  it('returns empty string for empty input', () => {
    expect(formatDDMMYYYY('')).toBe('');
  });

  it('returns empty string for null/undefined input (via || \'\' guards)', () => {
    expect(formatDDMMYYYY(null as unknown as string)).toBe('');
    expect(formatDDMMYYYY(undefined as unknown as string)).toBe('');
  });

  it('passes unparseable garbage through unchanged', () => {
    expect(formatDDMMYYYY('not-a-date')).toBe('not-a-date');
  });

  it('passes 3-part non-numeric garbage through unchanged', () => {
    expect(formatDDMMYYYY('abc-def-ghi')).toBe('abc-def-ghi');
  });

  it('accepts already-dd/mm/yyyy input (round-trips unchanged)', () => {
    expect(formatDDMMYYYY('15/01/2025')).toBe('15/01/2025');
  });

  it('accepts GSTR-2B portal text-month format (15-Jan-2025)', () => {
    expect(formatDDMMYYYY('15-Jan-2025')).toBe('15/01/2025');
  });

  it('does NOT calendar-validate impossible dates (unlike formatDate)', () => {
    expect(formatDDMMYYYY('2025-02-30')).toBe('30/02/2025');
  });
});

describe('normalizeDate', () => {
  it('normalizes ISO format (passthrough)', () => {
    expect(normalizeDate('2025-01-15')).toBe('2025-01-15');
  });

  it('normalizes DMY format to ISO', () => {
    expect(normalizeDate('15/01/2025')).toBe('2025-01-15');
    expect(normalizeDate('15-01-2025')).toBe('2025-01-15');
  });

  it('normalizes YMD format to ISO', () => {
    expect(normalizeDate('2025/01/15')).toBe('2025-01-15');
  });

  it('pads single-digit day and month', () => {
    expect(normalizeDate('5/1/2025')).toBe('2025-01-05');
  });

  it('normalizes text-month format', () => {
    expect(normalizeDate('15-Jan-2025')).toBe('2025-01-15');
    expect(normalizeDate('Jan 15, 2025')).toBe('2025-01-15');
  });

  it('returns empty string for null/empty', () => {
    expect(normalizeDate('')).toBe('');
    expect(normalizeDate(null as unknown as string)).toBe('');
  });

  it('normalizes DMY with . separator', () => {
    expect(normalizeDate('15.01.2025')).toBe('2025-01-15');
  });

  it('normalizes YMD with . separator', () => {
    expect(normalizeDate('2025.01.15')).toBe('2025-01-15');
  });

  it('normalizes text-month DMY with space separator (15 Jan 2025)', () => {
    expect(normalizeDate('15 Jan 2025')).toBe('2025-01-15');
  });

  it('normalizes text-month MDY without comma (Jan 15 2025)', () => {
    expect(normalizeDate('Jan 15 2025')).toBe('2025-01-15');
  });

  it('handles text-month case-insensitively', () => {
    expect(normalizeDate('15-jan-2025')).toBe('2025-01-15');
    expect(normalizeDate('15-JAN-2025')).toBe('2025-01-15');
    expect(normalizeDate('jan 15, 2025')).toBe('2025-01-15');
  });

  it('returns input unchanged for unknown 3-letter month abbreviation', () => {
    expect(normalizeDate('15-Xxx-2025')).toBe('15-Xxx-2025');
  });

  it('returns input unchanged for MDY with unknown 3-letter month', () => {
    expect(normalizeDate('Xxx 15, 2025')).toBe('Xxx 15, 2025');
  });

  it('parses full month-name dates via new Date() fallback', () => {
    expect(normalizeDate('March 5, 2025')).toBe('2025-03-05');
  });

  it('parses ISO datetime via new Date() fallback', () => {
    expect(normalizeDate('2025-01-15T10:30:00')).toBe('2025-01-15');
  });

  it('returns input unchanged for unparseable string', () => {
    expect(normalizeDate('not-a-date')).toBe('not-a-date');
  });

  it('returns empty string for non-string input', () => {
    expect(normalizeDate(undefined as unknown as string)).toBe('');
    expect(normalizeDate(123 as unknown as string)).toBe('');
  });

  it('trims whitespace before parsing', () => {
    expect(normalizeDate('  2025-01-15  ')).toBe('2025-01-15');
  });

  it('normalizes all 12 month abbreviations in DMY text format', () => {
    const months: Array<[string, string]> = [
      ['jan', '01'], ['feb', '02'], ['mar', '03'], ['apr', '04'],
      ['may', '05'], ['jun', '06'], ['jul', '07'], ['aug', '08'],
      ['sep', '09'], ['oct', '10'], ['nov', '11'], ['dec', '12'],
    ];
    for (const [abbr, num] of months) {
      expect(normalizeDate(`15-${abbr}-2025`)).toBe(`2025-${num}-15`);
    }
  });
});

describe('formatCurrency', () => {
  it('formats INR amounts', () => {
    const result = formatCurrency(1000);
    expect(result).toContain('1,000');
    expect(result).toContain('₹');
  });

  it('formats large amounts with Indian grouping', () => {
    const result = formatCurrency(1234567.89);
    expect(result).toContain('12,34,567');
  });

  it('handles zero', () => {
    const result = formatCurrency(0);
    expect(result).toContain('0');
  });

  it('handles negative amounts', () => {
    const result = formatCurrency(-500);
    expect(result).toContain('500');
  });

  it('handles non-numeric input (returns ₹0.00)', () => {
    const result = formatCurrency(NaN);
    expect(result).toContain('0');
  });

  it('supports USD currency', () => {
    const result = formatCurrency(1000, 'USD');
    expect(result).toContain('1,000');
  });

  describe('worker context (importScripts defined)', () => {
    let origImportScripts: unknown;
    beforeEach(() => {
      origImportScripts = (self as { importScripts?: unknown }).importScripts;
      (self as { importScripts?: unknown }).importScripts = () => {};
    });
    afterEach(() => {
      if (origImportScripts === undefined) {
        delete (self as { importScripts?: unknown }).importScripts;
      } else {
        (self as { importScripts?: unknown }).importScripts = origImportScripts;
      }
    });

    it('groups INR with Indian convention in worker', () => {
      expect(formatCurrency(1234567.89)).toBe('₹12,34,567.89');
    });

    it('groups small INR amounts (length <= 3) in worker', () => {
      expect(formatCurrency(5)).toBe('₹5.00');
      expect(formatCurrency(123)).toBe('₹123.00');
    });

    it('groups 4-digit INR amounts in worker', () => {
      expect(formatCurrency(1234)).toBe('₹1,234.00');
    });

    it('handles negative INR in worker (sign + length <= 3)', () => {
      expect(formatCurrency(-5)).toBe('₹-5.00');
    });

    it('handles negative INR in worker (sign + length > 3)', () => {
      expect(formatCurrency(-1234)).toBe('₹-1,234.00');
      expect(formatCurrency(-1234567)).toBe('₹-12,34,567.00');
    });

    it('omits ₹ prefix for non-INR currency in worker', () => {
      expect(formatCurrency(1234, 'USD')).toBe('1,234.00');
    });

    it('handles zero in worker', () => {
      expect(formatCurrency(0)).toBe('₹0.00');
    });

    it('handles NaN in worker (safeNum → 0)', () => {
      expect(formatCurrency(NaN)).toBe('₹0.00');
    });

    it('handles integer without decimal (no decimal part in groupIndian)', () => {
      expect(formatCurrency(100)).toBe('₹100.00');
    });
  });

  describe('catch fallback (Intl.NumberFormat throws)', () => {
    let origNF: typeof Intl.NumberFormat;
    beforeEach(() => {
      origNF = Intl.NumberFormat;
      Intl.NumberFormat = function() {
        throw new Error('ICU data unavailable');
      } as unknown as typeof Intl.NumberFormat;
    });
    afterEach(() => {
      Intl.NumberFormat = origNF;
    });

    it('falls back to ₹ + groupIndian when Intl throws', () => {
      expect(formatCurrency(1234567.89, 'EUR')).toBe('₹12,34,567.89');
    });

    it('falls back for small amounts when Intl throws', () => {
      expect(formatCurrency(5, 'EUR')).toBe('₹5.00');
    });

    it('falls back for negative amounts when Intl throws', () => {
      expect(formatCurrency(-1234, 'EUR')).toBe('₹-1,234.00');
    });
  });
});

describe('todayISO', () => {
  it('returns a YYYY-MM-DD string', () => {
    const s = todayISO();
    expect(s).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('matches the current local date', () => {
    const d = new Date();
    const expected = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(todayISO()).toBe(expected);
  });

  it('zero-pads single-digit month and day', () => {
    const s = todayISO();
    const [y, m, d] = s.split('-');
    expect(y).toMatch(/^\d{4}$/);
    expect(m).toMatch(/^\d{2}$/);
    expect(d).toMatch(/^\d{2}$/);
    expect(parseInt(m, 10)).toBeGreaterThanOrEqual(1);
    expect(parseInt(m, 10)).toBeLessThanOrEqual(12);
    expect(parseInt(d, 10)).toBeGreaterThanOrEqual(1);
    expect(parseInt(d, 10)).toBeLessThanOrEqual(31);
  });

  it('returns empty string when Date constructor is unavailable (SSR edge case)', () => {
    const origDate = globalThis.Date;
    Object.defineProperty(globalThis, 'Date', {
      value: undefined,
      configurable: true,
      writable: true});
    try {
      expect(todayISO()).toBe('');
    } finally {
      globalThis.Date = origDate;
    }
    expect(typeof Date).toBe('function');
    expect(new Date().getFullYear()).toBeGreaterThan(2000);
  });
});

describe('dateToLocalISO', () => {
  it('converts a Date to YYYY-MM-DD using local time', () => {
    expect(dateToLocalISO(new Date(2025, 0, 15))).toBe('2025-01-15');
    expect(dateToLocalISO(new Date(2025, 11, 31))).toBe('2025-12-31');
  });

  it('handles single-digit months/days with zero-padding', () => {
    expect(dateToLocalISO(new Date(2025, 2, 5))).toBe('2025-03-05');
    expect(dateToLocalISO(new Date(2025, 8, 1))).toBe('2025-09-01');
  });

  it('returns empty string for invalid Date', () => {
    expect(dateToLocalISO(new Date('not-a-date'))).toBe('');
  });

  it('returns empty string for null/undefined', () => {
    expect(dateToLocalISO(null as unknown as Date)).toBe('');
    expect(dateToLocalISO(undefined as unknown as Date)).toBe('');
  });

  it('does NOT shift backwards in positive timezones (local components, not UTC)', () => {
    const d = new Date(2025, 0, 15, 23, 30, 0);
    expect(dateToLocalISO(d)).toBe('2025-01-15');
  });
});

describe('downloadJson', () => {
  it('creates an anchor, clicks it, and removes it', () => {
    let clickCount = 0;
    let anchorHref = '';
    let anchorDownload = '';
    const originalCreate = document.createElement;
    document.createElement = ((tag: string) => {
      const el = originalCreate.call(document, tag);
      if (tag === 'a') {
        el.click = () => { clickCount++; };
        Object.defineProperty(el, 'download', {
          configurable: true,
          get: () => anchorDownload,
          set: (v: string) => { anchorDownload = v; }});
        Object.defineProperty(el, 'href', {
          configurable: true,
          get: () => anchorHref,
          set: (v: string) => { anchorHref = v; }});
      }
      return el;
    }) as typeof document.createElement;
    try {
      downloadJson('test.json', { foo: 'bar' });
      expect(clickCount).toBe(1);
      expect(anchorDownload).toBe('test.json');
      expect(anchorHref.startsWith('blob:')).toBe(true);
    } finally {
      document.createElement = originalCreate;
    }
  });

  it('handles circular references without throwing', () => {
     
    const obj: any = { a: 1 };
    obj.self = obj; 
    const originalCreate = document.createElement;
    document.createElement = ((tag: string) => {
      const el = originalCreate.call(document, tag);
      if (tag === 'a') el.click = () => {};
      return el;
    }) as typeof document.createElement;
    try {
      expect(() => downloadJson('circular.json', obj)).not.toThrow();
    } finally {
      document.createElement = originalCreate;
    }
  });

  it('pretty-prints the JSON with 2-space indentation', () => {
    let capturedBlob: Blob | null = null;
    const originalCreate = document.createElement;
    const originalCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = (b: Blob) => {
      capturedBlob = b;
      return 'blob:test';
    };
    document.createElement = ((tag: string) => {
      const el = originalCreate.call(document, tag);
      if (tag === 'a') el.click = () => {};
      return el;
    }) as typeof document.createElement;
    try {
      downloadJson('pretty.json', { a: 1, b: [2, 3] });
      expect(capturedBlob).not.toBeNull();
      return capturedBlob!.text().then(text => {
        expect(text).toContain('  "a": 1');
        expect(text).toContain('  "b": [');
      });
    } finally {
      document.createElement = originalCreate;
      URL.createObjectURL = originalCreateObjectURL;
    }
  });

  it('sets the Blob MIME type to application/json', () => {
    let capturedBlob: Blob | null = null;
    const originalCreate = document.createElement;
    const originalCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = (b: Blob) => {
      capturedBlob = b;
      return 'blob:test';
    };
    document.createElement = ((tag: string) => {
      const el = originalCreate.call(document, tag);
      if (tag === 'a') el.click = () => {};
      return el;
    }) as typeof document.createElement;
    try {
      downloadJson('mime.json', { x: 1 });
      expect(capturedBlob).not.toBeNull();
      expect(capturedBlob!.type).toBe('application/json');
    } finally {
      document.createElement = originalCreate;
      URL.createObjectURL = originalCreateObjectURL;
    }
  });

  it('revokes the object URL after the click', () => {
    let revokedUrl = '';
    const originalRevoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (u: string) => { revokedUrl = u; };
    const originalCreate = document.createElement;
    document.createElement = ((tag: string) => {
      const el = originalCreate.call(document, tag);
      if (tag === 'a') el.click = () => {};
      return el;
    }) as typeof document.createElement;
    try {
      downloadJson('revoke.json', { x: 1 });
      expect(revokedUrl.startsWith('blob:')).toBe(true);
    } finally {
      document.createElement = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it('handles null payload without throwing', () => {
    const originalCreate = document.createElement;
    document.createElement = ((tag: string) => {
      const el = originalCreate.call(document, tag);
      if (tag === 'a') el.click = () => {};
      return el;
    }) as typeof document.createElement;
    try {
      expect(() => downloadJson('null.json', null)).not.toThrow();
    } finally {
      document.createElement = originalCreate;
    }
  });

  it('handles primitive payload (string) without throwing', () => {
    const originalCreate = document.createElement;
    document.createElement = ((tag: string) => {
      const el = originalCreate.call(document, tag);
      if (tag === 'a') el.click = () => {};
      return el;
    }) as typeof document.createElement;
    try {
      expect(() => downloadJson('str.json', 'hello')).not.toThrow();
    } finally {
      document.createElement = originalCreate;
    }
  });

  it('handles array payload without throwing', () => {
    const originalCreate = document.createElement;
    document.createElement = ((tag: string) => {
      const el = originalCreate.call(document, tag);
      if (tag === 'a') el.click = () => {};
      return el;
    }) as typeof document.createElement;
    try {
      expect(() => downloadJson('arr.json', [1, 2, 3])).not.toThrow();
    } finally {
      document.createElement = originalCreate;
    }
  });

  it('handles nested circular references in arrays', () => {
     
    const arr: any[] = [1, 2, 3];
    arr.push(arr); 
    const originalCreate = document.createElement;
    document.createElement = ((tag: string) => {
      const el = originalCreate.call(document, tag);
      if (tag === 'a') el.click = () => {};
      return el;
    }) as typeof document.createElement;
    try {
      expect(() => downloadJson('nested-circular.json', arr)).not.toThrow();
    } finally {
      document.createElement = originalCreate;
    }
  });
});

describe('convertNumberToWords', () => {
  it('returns "Zero Rupees Only" for 0', () => {
    expect(convertNumberToWords(0)).toBe('Zero Rupees Only');
  });

  it('returns "Invalid Amount" for Infinity', () => {
    expect(convertNumberToWords(Infinity)).toBe('Invalid Amount');
  });

  it('converts single-digit amount', () => {
    expect(convertNumberToWords(5)).toContain('Five');
    expect(convertNumberToWords(5)).toContain('Rupees Only');
  });

  it('converts thousands with Indian grouping', () => {
    const r = convertNumberToWords(50000);
    expect(r).toContain('Fifty');
    expect(r).toContain('Thousand');
  });

  it('converts lakhs (1,00,000)', () => {
    const r = convertNumberToWords(100000);
    expect(r).toContain('Lakh');
  });

  it('converts crores (1,00,00,000)', () => {
    const r = convertNumberToWords(10000000);
    expect(r).toContain('Crore');
  });

  it('includes paise with "and"', () => {
    const r = convertNumberToWords(100.5);
    expect(r).toContain('and');
    expect(r).toContain('50/100');
  });

  it('wraps negative amounts in parentheses', () => {
    const r = convertNumberToWords(-1000);
    expect(r.startsWith('(')).toBe(true);
    expect(r.endsWith(')')).toBe(true);
  });

  it('returns "Invalid Amount" for NaN (isFinite catches it first)', () => {
    expect(convertNumberToWords(NaN)).toBe('Invalid Amount');
  });

  it('returns "Zero Rupees Only" for null', () => {
    expect(convertNumberToWords(null as unknown as number)).toBe('Zero Rupees Only');
  });

  it('returns "Invalid Amount" for -Infinity', () => {
    expect(convertNumberToWords(-Infinity)).toBe('Invalid Amount');
  });

  it('converts 1 → "One Rupees Only"', () => {
    expect(convertNumberToWords(1)).toBe('One Rupees Only');
  });

  it('converts 9 → "Nine Rupees Only"', () => {
    expect(convertNumberToWords(9)).toBe('Nine Rupees Only');
  });

  it('converts 10 → "Ten Rupees Only"', () => {
    expect(convertNumberToWords(10)).toBe('Ten Rupees Only');
  });

  it('converts 15 → "Fifteen Rupees Only"', () => {
    expect(convertNumberToWords(15)).toBe('Fifteen Rupees Only');
  });

  it('converts 19 → "Nineteen Rupees Only"', () => {
    expect(convertNumberToWords(19)).toBe('Nineteen Rupees Only');
  });

  it('converts 20 → "Twenty Rupees Only"', () => {
    expect(convertNumberToWords(20)).toBe('Twenty Rupees Only');
  });

  it('converts 21 → "Twenty One Rupees Only"', () => {
    expect(convertNumberToWords(21)).toBe('Twenty One Rupees Only');
  });

  it('converts 99 → "Ninety Nine Rupees Only"', () => {
    expect(convertNumberToWords(99)).toBe('Ninety Nine Rupees Only');
  });

  it('converts 100 → "One Hundred Rupees Only"', () => {
    expect(convertNumberToWords(100)).toBe('One Hundred Rupees Only');
  });

  it('converts 105 → "One Hundred and Five Rupees Only"', () => {
    expect(convertNumberToWords(105)).toBe('One Hundred and Five Rupees Only');
  });

  it('converts 110 → "One Hundred and Ten Rupees Only"', () => {
    expect(convertNumberToWords(110)).toBe('One Hundred and Ten Rupees Only');
  });

  it('converts 999 → "Nine Hundred and Ninety Nine Rupees Only"', () => {
    expect(convertNumberToWords(999)).toBe('Nine Hundred and Ninety Nine Rupees Only');
  });

  it('converts 1000 → "One Thousand Rupees Only"', () => {
    expect(convertNumberToWords(1000)).toBe('One Thousand Rupees Only');
  });

  it('converts 1234 → "One Thousand Two Hundred and Thirty Four Rupees Only"', () => {
    expect(convertNumberToWords(1234)).toBe('One Thousand Two Hundred and Thirty Four Rupees Only');
  });

  it('converts 50000 → "Fifty Thousand Rupees Only"', () => {
    expect(convertNumberToWords(50000)).toBe('Fifty Thousand Rupees Only');
  });

  it('converts 100000 → "One Lakh Rupees Only"', () => {
    expect(convertNumberToWords(100000)).toBe('One Lakh Rupees Only');
  });

  it('converts 1234567 → "Twelve Lakh Thirty Four Thousand Five Hundred and Sixty Seven Rupees Only"', () => {
    expect(convertNumberToWords(1234567)).toBe('Twelve Lakh Thirty Four Thousand Five Hundred and Sixty Seven Rupees Only');
  });

  it('converts 10000000 → "One Crore Rupees Only"', () => {
    expect(convertNumberToWords(10000000)).toBe('One Crore Rupees Only');
  });

  it('converts 123456789 → "Twelve Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred and Eighty Nine Rupees Only"', () => {
    expect(convertNumberToWords(123456789)).toBe('Twelve Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred and Eighty Nine Rupees Only');
  });

  it('converts 1 arab (10^9) → "One Arab Rupees Only"', () => {
    expect(convertNumberToWords(1_000_000_000)).toBe('One Arab Rupees Only');
  });

  it('converts 1 kharab (10^11) → "One Kharab Rupees Only"', () => {
    expect(convertNumberToWords(100_000_000_000)).toBe('One Kharab Rupees Only');
  });

  it('converts 1 neel (10^13) → "One Neel Rupees Only"', () => {
    expect(convertNumberToWords(10_000_000_000_000)).toBe('One Neel Rupees Only');
  });

  it('converts 1 padma (10^15) → "One Padma Rupees Only"', () => {
    expect(convertNumberToWords(1_000_000_000_000_000)).toBe('One Padma Rupees Only');
  });

  it('returns "Amount too large" sentinel for 18+ digit integers (newLen > 17)', () => {
    const r = convertNumberToWords(1e17);
    expect(r).toContain('Amount too large');
    expect(r).toContain('Rupees Only');
  });

  it('includes paise for decimal amounts', () => {
    const r = convertNumberToWords(100.50);
    expect(r).toContain('and');
    expect(r).toContain('50/100');
  });

  it('omits paise when decimal is .00', () => {
    const r = convertNumberToWords(100.00);
    expect(r).not.toContain('/100');
    expect(r).toBe('One Hundred Rupees Only');
  });

  it('omits paise when decimal rounds to .00', () => {
    const r = convertNumberToWords(100.001);
    expect(r).not.toContain('/100');
  });

  it('includes paise for single-rupee amount with paise', () => {
    const r = convertNumberToWords(1.50);
    expect(r).toContain('and');
    expect(r).toContain('50/100');
  });

  it('handles paise-only amounts (0.50)', () => {
    const r = convertNumberToWords(0.50);
    expect(r).toBe('50/100 Rupees Only');
  });

  it('wraps negative amount with paise in parentheses', () => {
    const r = convertNumberToWords(-100.50);
    expect(r.startsWith('(')).toBe(true);
    expect(r.endsWith(')')).toBe(true);
    expect(r).toContain('50/100');
    expect(r).toContain('and');
  });

  it('rounds to 2 decimal places before converting', () => {
    const r = convertNumberToWords(100.999);
    expect(r).toBe('One Hundred and One Rupees Only');
  });

  it('handles string numeric input', () => {
    const r = convertNumberToWords('1234' as unknown as number);
    expect(r).toBe('One Thousand Two Hundred and Thirty Four Rupees Only');
  });

  it('returns a sensible value at every scale boundary (final fallthrough is unreachable dead code)', () => {
    expect(convertNumberToWords(1)).toBe('One Rupees Only');              
    expect(convertNumberToWords(10)).toBe('Ten Rupees Only');             
    expect(convertNumberToWords(20)).toBe('Twenty Rupees Only');          
    expect(convertNumberToWords(100)).toBe('One Hundred Rupees Only');    
    expect(convertNumberToWords(1000)).toBe('One Thousand Rupees Only');  
    expect(convertNumberToWords(1e17)).toContain('Amount too large');   
  });

});
