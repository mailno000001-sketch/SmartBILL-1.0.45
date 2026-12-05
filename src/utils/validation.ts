
const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const calculateGstinChecksum = (gstin14: string): string => {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const val = GSTIN_CHARS.indexOf(gstin14[i]);
    if (val < 0) return ''; 
    const weight = (i % 2 === 0) ? 1 : 2;
    const product = val * weight;
    sum += Math.floor(product / 36) + (product % 36);
  }
  sum = sum % 36;
  const checksumVal = (36 - sum) % 36;
  return GSTIN_CHARS[checksumVal];
};

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{3}[ABCFGHLJPT]{1}[A-Z]{1}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

type GstinValidationResult = { valid: boolean; format: boolean; checksum: boolean };

export const validateGSTIN = (g: string): GstinValidationResult => {
  const s = !g ? '' : String(g).toUpperCase();
  if (!s) return { valid: true, format: true, checksum: true };
  const format = GSTIN_REGEX.test(s);
  let checksum = false;
  if (format && s.length === 15) {
    const expected = calculateGstinChecksum(s.substring(0, 14));
    checksum = !!expected && expected === s[14];
  }
  return { valid: format && checksum, format, checksum };
};

export const validatePAN = (p: string): boolean =>
  !p || /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(String(p).toUpperCase());

export const fieldError = (val: string | undefined | null, validator: (_v: string) => boolean | { valid: boolean }): 'valid' | 'invalid' | null => {
  if (!val) return null;
  const result: boolean | { valid: boolean } = validator(val);
  const isValid = (result && typeof result === 'object') ? !!result.valid : !!result;
  return isValid ? 'valid' : 'invalid';
};

export const safeNum = (val: unknown): number => {
  if (typeof val === 'symbol' || typeof val === 'bigint') return 0;
  if (typeof val === 'object' && val !== null) return 0;
  const n = Number(val);
  return isNaN(n) || !isFinite(n) || val === null || val === '' ? 0 : n;
};

export const round2 = (num: number): number => {
  const n = safeNum(num);
  return Number((Math.sign(n) * Math.round((Math.abs(n) + 1e-9) * 100) / 100).toFixed(2));
};
