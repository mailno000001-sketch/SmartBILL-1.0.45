import { describe, it, expect } from 'vitest';
import {
  type AppLockConfig,
  APP_LOCK_STORAGE_KEY,
  LOCK_MIN_ITERATIONS,
  buildRecoveryPayload,
  changeLockPassword,
  clearFailedUnlock,
  clearLockConfig,
  createLockConfig,
  getLockoutRemainingMs,
  hashLockPassword,
  hashSecurityAnswer,
  isRecoveryConfigured,
  maskContact,
  normalizeContact,
  normalizeSecurityAnswer,
  randomSaltHex,
  readLockConfig,
  recordFailedUnlock,
  validateContact,
  validateNewPassword,
  validateSecurityAnswer,
  verifyLockPassword,
  verifySecurityAnswers,
  writeLockConfig,
} from '@/services/appLock';

const FAST_ITER = LOCK_MIN_ITERATIONS;

async function makeConfig(password = 'passw0rd', overrides: Partial<AppLockConfig> = {}): Promise<AppLockConfig> {
  const { hash, salt } = await hashLockPassword(password, '0011223344556677', FAST_ITER);
  return {
    version: 1,
    enabled: true,
    passwordHash: hash,
    passwordSalt: salt,
    iterations: FAST_ITER,
    autoLockMinutes: 0,
    failedAttempts: 0,
    lockoutUntil: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('appLock — password policy', () => {
  it('rejects short passwords', () => {
    expect(validateNewPassword('ab1')).toMatchInlineSnapshot(`"Password must be at least 8 characters."`);
  });
  it('rejects passwords without a letter or without a number', () => {
    expect(validateNewPassword('12345678')).toMatchInlineSnapshot(`"Password must contain at least one letter and one number."`);
    expect(validateNewPassword('abcdefgh')).toMatchInlineSnapshot(`"Password must contain at least one letter and one number."`);
  });
  it('accepts a valid password', () => {
    expect(validateNewPassword('bill2024')).toBeNull();
  });
});

describe('appLock — contact validation / normalization / masking', () => {
  it('normalizes emails (trim + lowercase) and phones (digits + leading +)', () => {
    expect(normalizeContact('email', '  Owner@Example.COM ')).toBe('owner@example.com');
    expect(normalizeContact('phone', '+91 98765 43210')).toBe('+919876543210');
    expect(normalizeContact('phone', '9876543210')).toBe('+919876543210');
    expect(normalizeContact('phone', '0 98765 43210')).toBe('+919876543210');
  });
  it('validates emails', () => {
    expect(validateContact('email', 'owner@example.com')).toBeNull();
    expect(validateContact('email', 'not-an-email')).toMatchInlineSnapshot(`"Enter a valid email address (name@example.com)."`);
    expect(validateContact('email', '')).toMatchInlineSnapshot(`"Enter an email address."`);
  });
  it('validates phones (10–15 digits)', () => {
    expect(validateContact('phone', '+919876543210')).toBeNull();
    expect(validateContact('phone', '12345')).toMatchInlineSnapshot(`"Enter a valid phone number (10–15 digits, e.g. +919876543210)."`);
    expect(validateContact('phone', '1234567890123456')).toMatchInlineSnapshot(`"Enter a valid phone number (10–15 digits, e.g. +919876543210)."`);
  });
  it('masks emails: local part masked, domain visible', () => {
    expect(maskContact('email', 'owner@example.com')).toBe('o••••r@example.com');
    expect(maskContact('email', 'ab@example.com')).toBe('a••@example.com');
  });
  it('masks phones: last 4 digits visible', () => {
    expect(maskContact('phone', '+919876543210')).toBe('+•••••••• 3210');
    expect(maskContact('phone', '9876543210')).toBe('•••••• 3210');
  });
});

describe('appLock — password hashing', () => {
  it('hashes and verifies a password (round-trip)', async () => {
    const { hash } = await hashLockPassword('passw0rd', 'aabbccdd00112233', FAST_ITER);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    const config = await makeConfig('passw0rd');
    await expect(verifyLockPassword(config, 'passw0rd')).resolves.toBe(true);
    await expect(verifyLockPassword(config, 'wrongpass1')).resolves.toBe(false);
  });
  it('never produces the same hash for different salts (per-config salt)', async () => {
    const a = await hashLockPassword('passw0rd', 'salt-a', FAST_ITER);
    const b = await hashLockPassword('passw0rd', 'salt-b', FAST_ITER);
    expect(a.hash).not.toBe(b.hash);
  });
  it('floors the iteration count on verify — a tampered low-iteration config cannot downgrade the hash', async () => {
    const { hash, salt } = await hashLockPassword('passw0rd', 'aabbccdd00112233', FAST_ITER);
    const config: AppLockConfig = {
      version: 1, enabled: true, passwordHash: hash, passwordSalt: salt, iterations: 1,
      autoLockMinutes: 0, failedAttempts: 0, lockoutUntil: null, createdAt: Date.now(), updatedAt: Date.now(),
    };
    await expect(verifyLockPassword(config, 'passw0rd')).resolves.toBe(true);
  });
});

describe('appLock — security questions', () => {
  it('normalizes answers (trim + collapse whitespace + lowercase)', () => {
    expect(normalizeSecurityAnswer('  New   Delhi ')).toBe('new delhi');
    expect(normalizeSecurityAnswer('New Delhi')).toBe('new delhi');
  });
  it('rejects too-short answers at setup', () => {
    expect(validateSecurityAnswer('a')).toMatchInlineSnapshot(`"Answer must be at least 2 characters."`);
    expect(validateSecurityAnswer('Jaipur')).toBeNull();
  });
  it('verifies answers case/spacing-insensitively, and rejects wrong ones', async () => {
    const { answerHash, answerSalt } = await hashSecurityAnswer('New Delhi', 'salt-q1');
    expect(answerHash).toMatch(/^[0-9a-f]{64}$/);
    const config = await makeConfig('passw0rd', {
      recovery: {
        contact: { type: 'email', value: 'owner@example.com' },
        questions: [{ id: 'q_birth_city', question: 'In which city were you born?', answerHash, answerSalt }],
      },
    });
    await expect(verifySecurityAnswers(config, { q_birth_city: '  NEW delhi ' })).resolves.toBe(true);
    await expect(verifySecurityAnswers(config, { q_birth_city: 'Mumbai' })).resolves.toBe(false);
  });
  it('requires EVERY configured question to match (AND, not OR)', async () => {
    const q1 = await hashSecurityAnswer('St. Xavier', 'salt-q1');
    const q2 = await hashSecurityAnswer('Spark', 'salt-q2');
    const config = await makeConfig('passw0rd', {
      recovery: {
        contact: { type: 'email', value: 'owner@example.com' },
        questions: [
          { id: 'q_first_school', question: 'What was the name of your first school?', answerHash: q1.answerHash, answerSalt: q1.answerSalt },
          { id: 'q_first_vehicle', question: 'What was the make of your first vehicle?', answerHash: q2.answerHash, answerSalt: q2.answerSalt },
        ],
      },
    });
    await expect(verifySecurityAnswers(config, { q_first_school: 'St. Xavier', q_first_vehicle: 'Spark' })).resolves.toBe(true);
    await expect(verifySecurityAnswers(config, { q_first_school: 'St. Xavier', q_first_vehicle: 'WRONG' })).resolves.toBe(false);
    await expect(verifySecurityAnswers(config, {})).resolves.toBe(false);
  });
  it('returns false for configs without questions', async () => {
    const config = await makeConfig('passw0rd');
    await expect(verifySecurityAnswers(config, { anything: 'x' })).resolves.toBe(false);
  });
});

describe('appLock — config persistence', () => {
  it('writes + reads a config round-trip', async () => {
    const config = await makeConfig('passw0rd');
    expect(writeLockConfig(config)).toBe(true);
    const read = readLockConfig();
    expect(read).not.toBeNull();
    expect(read!.passwordHash).toBe(config.passwordHash);
    expect(read!.enabled).toBe(true);
  });
  it('treats corrupted blobs as "no lock" (fail-open, documented)', () => {
    localStorage.setItem(APP_LOCK_STORAGE_KEY, '{not json');
    expect(readLockConfig()).toBeNull();
    localStorage.setItem(APP_LOCK_STORAGE_KEY, JSON.stringify({ version: 2 }));
    expect(readLockConfig()).toBeNull();
  });
  it('clearLockConfig removes the config', async () => {
    writeLockConfig(await makeConfig());
    expect(readLockConfig()).not.toBeNull();
    expect(clearLockConfig()).toBe(true);
    expect(readLockConfig()).toBeNull();
  });
  it('randomSaltHex is hex and unique', () => {
    const a = randomSaltHex();
    const b = randomSaltHex();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
  });
});

describe('appLock — failed-attempt lockout ladder', () => {
  it('applies no lockout for the first 4 failures', async () => {
    let config = await makeConfig();
    for (let i = 1; i <= 4; i++) {
      config = recordFailedUnlock(config);
      expect(config.failedAttempts).toBe(i);
      expect(config.lockoutUntil).toBeNull();
    }
    expect(getLockoutRemainingMs(config)).toBe(0);
  });
  it('locks out for 30s at 5 failures and 5min at 10', async () => {
    let config = await makeConfig();
    for (let i = 0; i < 5; i++) config = recordFailedUnlock(config);
    expect(config.failedAttempts).toBe(5);
    expect(config.lockoutUntil).not.toBeNull();
    expect(getLockoutRemainingMs(config)).toBeGreaterThan(0);
    expect(getLockoutRemainingMs(config)).toBeLessThanOrEqual(30_000);
    for (let i = 0; i < 5; i++) config = recordFailedUnlock(config);
    expect(config.failedAttempts).toBe(10);
    expect(getLockoutRemainingMs(config)).toBeGreaterThan(30_000);
  });
  it('clearFailedUnlock resets the counter + lockout (and persists)', async () => {
    let config = await makeConfig();
    for (let i = 0; i < 5; i++) config = recordFailedUnlock(config);
    config = clearFailedUnlock(config);
    expect(config.failedAttempts).toBe(0);
    expect(config.lockoutUntil).toBeNull();
    expect(getLockoutRemainingMs(config)).toBe(0);
  });
});

describe('appLock — config construction', () => {
  it('createLockConfig stores a 600k-iteration hash and never the password', async () => {
    const config = await createLockConfig({ password: 'passw0rd' });
    expect(config.enabled).toBe(true);
    expect(config.iterations).toBe(600_000);
    expect(JSON.stringify(config)).not.toContain('passw0rd');
    await expect(verifyLockPassword(config, 'passw0rd')).resolves.toBe(true);
  });
  it('buildRecoveryPayload hashes answers + keeps the contact verbatim', async () => {
    const payload = await buildRecoveryPayload({
      contact: { type: 'email', value: 'owner@example.com' },
      questions: [
        { id: 'q_birth_city', question: 'In which city were you born?', answer: 'Jaipur' },
        { id: 'q_first_vehicle', question: 'What was the make of your first vehicle?', answer: 'Honda Activa' },
      ],
    });
    expect(payload.contact.value).toBe('owner@example.com');
    expect(payload.questions).toHaveLength(2);
    expect(JSON.stringify(payload)).not.toContain('Jaipur');
    expect(payload.questions[0].answerHash).toMatch(/^[0-9a-f]{64}$/);
  });
  it('changeLockPassword re-hashes: old password stops verifying, new one works', async () => {
    const config = await createLockConfig({ password: 'oldpass123' });
    const updated = await changeLockPassword(config, 'newpass456');
    await expect(verifyLockPassword(updated, 'oldpass123')).resolves.toBe(false);
    await expect(verifyLockPassword(updated, 'newpass456')).resolves.toBe(true);
  });
});

describe('appLock — isRecoveryConfigured', () => {
  it('is false without recovery, or with a contact but too few questions', async () => {
    expect(isRecoveryConfigured(null)).toBe(false);
    const oneQuestion = await makeConfig('passw0rd', {
      recovery: {
        contact: { type: 'email', value: 'owner@example.com' },
        questions: [{ id: 'q_birth_city', question: 'In which city were you born?', answerHash: 'x'.repeat(64), answerSalt: 's' }],
      },
    });
    expect(isRecoveryConfigured(oneQuestion)).toBe(false);
  });
  it('is true with a contact + at least 2 questions', async () => {
    const config = await makeConfig('passw0rd', {
      recovery: {
        contact: { type: 'email', value: 'owner@example.com' },
        questions: [
          { id: 'q_birth_city', question: 'In which city were you born?', answerHash: 'x'.repeat(64), answerSalt: 's1' },
          { id: 'q_first_vehicle', question: 'What was the make of your first vehicle?', answerHash: 'y'.repeat(64), answerSalt: 's2' },
        ],
      },
    });
    expect(isRecoveryConfigured(config)).toBe(true);
  });
});
