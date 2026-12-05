
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  bytesToHex,
  deriveAesKeyBytesFromPassword,
  hexToBytes,
  importAesKey,
} from './crypto';

export type RecoveryContactType = 'email' | 'phone';

export interface RecoveryContact {
  type: RecoveryContactType;
  value: string;
}

export interface StoredSecurityQuestion {
  id: string;
  question: string;
  answerHash: string;
  answerSalt: string;
}

export interface AppLockRecovery {
  contact: RecoveryContact;
  questions: StoredSecurityQuestion[];
  keyEscrow?: KeyEscrow;
}

export interface DataEncParams {
  salt: string;
  iterations: number;
}

export interface KeyEscrow {
  salt: string;
  iterations: number;
  iv: string;
  ct: string;
}

export interface AppLockConfig {
  version: 1;
  enabled: boolean;
  passwordHash: string;
  passwordSalt: string;
  iterations: number;
  dataEnc?: DataEncParams;
  recovery?: AppLockRecovery;
  autoLockMinutes: number;
  failedAttempts: number;
  lockoutUntil: number | null;
  createdAt: number;
  updatedAt: number;
}

export const APP_LOCK_STORAGE_KEY = 'smartbill_app_lock_v1';

export const LOCK_ITERATIONS = 600_000;

export const LOCK_MIN_ITERATIONS = 100_000;

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export const MIN_SECURITY_QUESTIONS = 2;
export const MIN_SECURITY_ANSWER_LENGTH = 2;

export const LOCKOUT_THRESHOLDS: ReadonlyArray<{ fails: number; ms: number }> = [
  { fails: 10, ms: 5 * 60_000 },
  { fails: 5, ms: 30_000 },
];

export const SECURITY_QUESTION_OPTIONS: ReadonlyArray<{ id: string; question: string }> = [
  { id: 'q_first_school', question: 'What was the name of your first school?' },
  { id: 'q_childhood_nickname', question: 'What was your childhood nickname?' },
  { id: 'q_mother_maiden', question: "What is your mother's maiden name?" },
  { id: 'q_birth_city', question: 'In which city were you born?' },
  { id: 'q_first_vehicle', question: 'What was the make of your first vehicle?' },
  { id: 'q_first_employer', question: 'What was the name of your first employer?' },
  { id: 'q_favorite_book', question: 'What is your favourite book?' },
  { id: 'q_first_customer', question: 'What was the name of your first customer?' },
];

export const AUTO_LOCK_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: 'Never' },
  { value: 5, label: 'After 5 minutes' },
  { value: 15, label: 'After 15 minutes' },
  { value: 30, label: 'After 30 minutes' },
  { value: 60, label: 'After 60 minutes' },
];

function subtle(): SubtleCrypto | null {
  if (typeof crypto !== 'undefined' && crypto.subtle) return crypto.subtle;
  return null;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomSaltHex(byteLen = 16): string {
  const bytes = new Uint8Array(byteLen);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLen; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return toHex(bytes);
}

export async function pbkdf2Hex(secret: string, saltHex: string, iterations: number): Promise<string> {
  const s = subtle();
  if (!s) throw new Error('WebCrypto not available');
  const enc = new TextEncoder();
  const keyMaterial = await s.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await s.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(saltHex) as BufferSource, iterations, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return toHex(new Uint8Array(bits));
}

export function constantTimeHexEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function validateNewPassword(password: string): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`;
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must contain at least one letter and one number.';
  }
  return null;
}

export async function hashLockPassword(
  password: string,
  saltHex = randomSaltHex(),
  iterations = LOCK_ITERATIONS,
): Promise<{ hash: string; salt: string; iterations: number }> {
  const hash = await pbkdf2Hex(password, saltHex, iterations);
  return { hash, salt: saltHex, iterations };
}

export async function verifyLockPassword(config: AppLockConfig, password: string): Promise<boolean> {
  const iterations = Math.max(LOCK_MIN_ITERATIONS, config.iterations || LOCK_ITERATIONS);
  try {
    const hash = await pbkdf2Hex(password, config.passwordSalt, iterations);
    return constantTimeHexEqual(hash, config.passwordHash);
  } catch {
    return false;
  }
}

export function newDataEncParams(): DataEncParams {
  return { salt: randomSaltHex(), iterations: LOCK_ITERATIONS };
}

export function isDataEncryptionProvisioned(config: AppLockConfig | null): boolean {
  return !!config?.dataEnc && typeof config.dataEnc.salt === 'string' && config.dataEnc.salt.length > 0;
}

export async function deriveDataKey(
  config: AppLockConfig,
  password: string,
): Promise<{ key: CryptoKey; raw: Uint8Array } | null> {
  if (!config.dataEnc || !config.dataEnc.salt) return null;
  const salt = hexToBytes(config.dataEnc.salt);
  if (salt.length === 0) return null;
  const iterations = Math.max(LOCK_MIN_ITERATIONS, config.dataEnc.iterations || LOCK_ITERATIONS);
  const raw = await deriveAesKeyBytesFromPassword(password, salt, iterations);
  const key = await importAesKey(raw);
  return { key, raw };
}

function escrowMaterial(recovery: AppLockRecovery, answers: Record<string, string>): string {
  const parts = recovery.questions.map((q) => normalizeSecurityAnswer(answers[q.id] ?? ''));
  parts.push(recovery.contact.value);
  return parts.join('\u0000');
}

export async function buildKeyEscrow(
  dataKeyRaw: Uint8Array,
  recovery: AppLockRecovery,
  answers: Record<string, string>,
): Promise<KeyEscrow> {
  const saltHex = randomSaltHex();
  const salt = hexToBytes(saltHex);
  const wrapKey = await deriveAesKeyBytesFromPassword(escrowMaterial(recovery, answers), salt, LOCK_ITERATIONS)
    .then((wrapRaw) => importAesKey(wrapRaw));
  const { iv, ct } = await aesGcmEncrypt(wrapKey, dataKeyRaw);
  return { salt: saltHex, iterations: LOCK_ITERATIONS, iv: bytesToHex(iv), ct: bytesToHex(ct) };
}

export async function unwrapKeyEscrow(
  recovery: AppLockRecovery,
  answers: Record<string, string>,
): Promise<Uint8Array | null> {
  const escrow = recovery.keyEscrow;
  if (!escrow || !escrow.salt || !escrow.iv || !escrow.ct) return null;
  const salt = hexToBytes(escrow.salt);
  const iv = hexToBytes(escrow.iv);
  const ct = hexToBytes(escrow.ct);
  if (salt.length === 0 || iv.length === 0 || ct.length === 0) return null;
  try {
    const iterations = Math.max(LOCK_MIN_ITERATIONS, escrow.iterations || LOCK_ITERATIONS);
    const wrapRaw = await deriveAesKeyBytesFromPassword(escrowMaterial(recovery, answers), salt, iterations);
    const wrapKey = await importAesKey(wrapRaw);
    return await aesGcmDecrypt(wrapKey, iv, ct);
  } catch {
    return null; 
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeContact(type: RecoveryContactType, value: string): string {
  const v = (value || '').trim();
  if (type === 'phone') {
    const hasPlus = v.startsWith('+');
    let digits = v.replace(/\D/g, '');
    if (!hasPlus && digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1); 
    }
    if (!hasPlus && digits.length === 10) {
      return '+91' + digits;
    }
    return (hasPlus || digits.length > 10 ? '+' : '') + digits;
  }
  return v.toLowerCase();
}

export function validateContact(type: RecoveryContactType, value: string): string | null {
  const v = (value || '').trim();
  if (!v) return type === 'email' ? 'Enter an email address.' : 'Enter a phone number.';
  if (type === 'email') {
    if (v.length > 254) return 'Email address is too long.';
    if (!EMAIL_RE.test(v)) return 'Enter a valid email address (name@example.com).';
    return null;
  }
  const digits = v.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return 'Enter a valid phone number (10–15 digits, e.g. +919876543210).';
  return null;
}

export function maskContact(type: RecoveryContactType, value: string): string {
  const v = (value || '').trim();
  if (!v) return '';
  if (type === 'email') {
    const at = v.indexOf('@');
    if (at <= 0) return '•'.repeat(Math.min(12, Math.max(6, v.length)));
    const local = v.slice(0, at);
    const domain = v.slice(at + 1);
    const maskedLocal = local.length <= 2
      ? local[0] + '••'
      : local[0] + '•'.repeat(Math.min(8, local.length - 1)) + local[local.length - 1];
    return `${maskedLocal}@${domain}`;
  }
  const digits = v.replace(/\D/g, '');
  const tail = digits.slice(-4);
  const head = v.startsWith('+') ? '+' : '';
  const maskedCount = Math.max(4, digits.length - 4);
  return `${head}${'•'.repeat(maskedCount)} ${tail}`;
}

export function normalizeSecurityAnswer(answer: string): string {
  return (answer || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function validateSecurityAnswer(answer: string): string | null {
  const normalized = normalizeSecurityAnswer(answer);
  if (normalized.length < MIN_SECURITY_ANSWER_LENGTH) {
    return 'Answer must be at least 2 characters.';
  }
  if (normalized.length > 100) return 'Answer must be at most 100 characters.';
  return null;
}

export async function hashSecurityAnswer(
  answer: string,
  saltHex = randomSaltHex(),
): Promise<{ answerHash: string; answerSalt: string }> {
  const normalized = normalizeSecurityAnswer(answer);
  const answerHash = await pbkdf2Hex(normalized, saltHex, LOCK_ITERATIONS);
  return { answerHash, answerSalt: saltHex };
}

export async function verifySecurityAnswers(
  config: AppLockConfig,
  answers: Record<string, string>,
): Promise<boolean> {
  const questions = config.recovery?.questions || [];
  if (questions.length === 0) return false;
  try {
    for (const q of questions) {
      const input = normalizeSecurityAnswer(answers[q.id] ?? '');
      const hash = await pbkdf2Hex(input, q.answerSalt, LOCK_ITERATIONS);
      if (!constantTimeHexEqual(hash, q.answerHash)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function securityQuestionText(q: StoredSecurityQuestion): string {
  return SECURITY_QUESTION_OPTIONS.find((o) => o.id === q.id)?.question || q.question;
}

function safeGetLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readLockConfig(): AppLockConfig | null {
  const ls = safeGetLocalStorage();
  if (!ls) return null;
  let raw: string | null = null;
  try {
    raw = ls.getItem(APP_LOCK_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AppLockConfig;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== 1 ||
      typeof parsed.passwordHash !== 'string' ||
      typeof parsed.passwordSalt !== 'string' ||
      typeof parsed.enabled !== 'boolean'
    ) {
      return null;
    }
    return {
      ...parsed,
      iterations: parsed.iterations || LOCK_ITERATIONS,
      autoLockMinutes: Number.isFinite(parsed.autoLockMinutes) ? parsed.autoLockMinutes : 0,
      failedAttempts: Number.isFinite(parsed.failedAttempts) ? parsed.failedAttempts : 0,
      lockoutUntil: Number.isFinite(parsed.lockoutUntil as number) ? parsed.lockoutUntil : null,
    };
  } catch {
    return null;
  }
}

export function writeLockConfig(config: AppLockConfig): boolean {
  const ls = safeGetLocalStorage();
  if (!ls) return false;
  try {
    ls.setItem(APP_LOCK_STORAGE_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

export function clearLockConfig(): boolean {
  const ls = safeGetLocalStorage();
  if (!ls) return false;
  try {
    ls.removeItem(APP_LOCK_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function isRecoveryConfigured(config: AppLockConfig | null): boolean {
  if (!config || !config.enabled || !config.recovery) return false;
  return (
    !!config.recovery.contact.value &&
    config.recovery.questions.length >= MIN_SECURITY_QUESTIONS
  );
}

export async function createLockConfig(params: {
  password: string;
  recovery?: AppLockRecovery | null;
  autoLockMinutes?: number;
}): Promise<AppLockConfig> {
  const { hash, salt, iterations } = await hashLockPassword(params.password);
  const now = Date.now();
  return {
    version: 1,
    enabled: true,
    passwordHash: hash,
    passwordSalt: salt,
    iterations,
    dataEnc: newDataEncParams(),
    recovery: params.recovery ?? undefined,
    autoLockMinutes: params.autoLockMinutes ?? 0,
    failedAttempts: 0,
    lockoutUntil: null,
    createdAt: now,
    updatedAt: now,
  };
}

export async function buildRecoveryPayload(params: {
  contact: RecoveryContact;
  questions: Array<{ id: string; question: string; answer: string }>;
}): Promise<AppLockRecovery> {
  const questions: StoredSecurityQuestion[] = [];
  for (const q of params.questions) {
    const { answerHash, answerSalt } = await hashSecurityAnswer(q.answer);
    questions.push({ id: q.id, question: q.question, answerHash, answerSalt });
  }
  return { contact: params.contact, questions };
}

export function recordFailedUnlock(config: AppLockConfig): AppLockConfig {
  const failedAttempts = (config.failedAttempts || 0) + 1;
  let lockoutUntil = config.lockoutUntil ?? null;
  for (const t of LOCKOUT_THRESHOLDS) {
    if (failedAttempts >= t.fails) {
      const until = Date.now() + t.ms;
      if (until > (lockoutUntil ?? 0)) lockoutUntil = until;
      break; 
    }
  }
  const next: AppLockConfig = { ...config, failedAttempts, lockoutUntil, updatedAt: Date.now() };
  writeLockConfig(next);
  return next;
}

export function clearFailedUnlock(config: AppLockConfig): AppLockConfig {
  const next: AppLockConfig = { ...config, failedAttempts: 0, lockoutUntil: null, updatedAt: Date.now() };
  writeLockConfig(next);
  return next;
}

export function getLockoutRemainingMs(config: AppLockConfig | null): number {
  if (!config || !config.lockoutUntil) return 0;
  return Math.max(0, config.lockoutUntil - Date.now());
}

export async function changeLockPassword(config: AppLockConfig, newPassword: string): Promise<AppLockConfig> {
  const { hash, salt, iterations } = await hashLockPassword(newPassword);
  const next: AppLockConfig = {
    ...config,
    passwordHash: hash,
    passwordSalt: salt,
    iterations,
    dataEnc: newDataEncParams(),
    failedAttempts: 0,
    lockoutUntil: null,
    updatedAt: Date.now(),
  };
  writeLockConfig(next);
  return next;
}
