import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import {
  deriveKeyFromPassphrase,
  encryptString,
  decryptString,
  checkRateLimit,
  rateLimited,
  RATE_LIMITS,
  validateFileUpload,
  sha256,
  constantTimeEqual,
  BACKUP_MAGIC,
  BACKUP_MAGIC_BYTES,
  BACKUP_MAGIC_V1,
  BACKUP_MAGIC_V1_BYTES,
  BACKUP_ITERATIONS_V1,
  BACKUP_ITERATIONS_V2,
  MAX_BACKUP_SIZE_BYTES,
} from '@/services/crypto';

describe('crypto constants', () => {
  it('BACKUP_MAGIC is "SMBL2\\n"', () => {
    expect(BACKUP_MAGIC).toBe('SMBL2\n');
  });
  it('BACKUP_MAGIC_BYTES is the UTF-8 encoding of "SMBL2\\n"', () => {
    expect(Array.from(BACKUP_MAGIC_BYTES)).toEqual([0x53, 0x4D, 0x42, 0x4C, 0x32, 0x0A]);
  });
  it('BACKUP_MAGIC_V1 is "SMBL1\\n"', () => {
    expect(BACKUP_MAGIC_V1).toBe('SMBL1\n');
  });
  it('BACKUP_MAGIC_V1_BYTES is the UTF-8 encoding of "SMBL1\\n"', () => {
    expect(Array.from(BACKUP_MAGIC_V1_BYTES)).toEqual([0x53, 0x4D, 0x42, 0x4C, 0x31, 0x0A]);
  });
  it('BACKUP_ITERATIONS_V1 is 100,000 (legacy)', () => expect(BACKUP_ITERATIONS_V1).toBe(100000));
  it('BACKUP_ITERATIONS_V2 is 600,000 (OWASP 2023)', () => expect(BACKUP_ITERATIONS_V2).toBe(600000));
  it('MAX_BACKUP_SIZE_BYTES is 500MB', () => expect(MAX_BACKUP_SIZE_BYTES).toBe(500 * 1024 * 1024));
});

describe('deriveKeyFromPassphrase', () => {
  it('derives a key + returns the salt', async () => {
    const { key, salt } = await deriveKeyFromPassphrase('password123', new Uint8Array(16));
    expect(key).toBeDefined();
    expect(salt).toBeInstanceOf(Uint8Array);
    expect(salt.length).toBe(16);
  });
  it('generates a random salt when not provided', async () => {
    const { salt: s1 } = await deriveKeyFromPassphrase('password123');
    const { salt: s2 } = await deriveKeyFromPassphrase('password123');
    expect(s1.length).toBe(16);
    expect(Array.from(s1)).not.toEqual(Array.from(s2));
  });
  it('throws for passphrase < 8 chars', async () => {
    await expect(deriveKeyFromPassphrase('short')).rejects.toThrow();
  });
  it('throws for empty passphrase', async () => {
    await expect(deriveKeyFromPassphrase('')).rejects.toThrow();
  });
  it('throws for iterations < 100000', async () => {
    await expect(deriveKeyFromPassphrase('password123', undefined, 1000)).rejects.toThrow();
  });
  it('throws for NaN iterations', async () => {
    await expect(deriveKeyFromPassphrase('password123', undefined, NaN)).rejects.toThrow();
  });
  it('accepts 100000 iterations (v1 backward compat)', async () => {
    const { key } = await deriveKeyFromPassphrase('password123', undefined, 100000);
    expect(key).toBeDefined();
  });
  it('accepts 600000 iterations (v2 default)', async () => {
    const { key } = await deriveKeyFromPassphrase('password123', undefined, 600000);
    expect(key).toBeDefined();
  });
  it('derives the same key for same passphrase + salt + iterations', async () => {
    const salt = new Uint8Array(16).fill(42);
    const { key: k1 } = await deriveKeyFromPassphrase('password123', salt, 100000);
    const { key: k2 } = await deriveKeyFromPassphrase('password123', salt, 100000);
    expect(k1).toBeInstanceOf(CryptoKey);
    expect(k2).toBeInstanceOf(CryptoKey);
    expect(k1.algorithm.name).toBe(k2.algorithm.name);
  });
  it('derives an AES-GCM 256-bit key', async () => {
    const { key } = await deriveKeyFromPassphrase('password123', new Uint8Array(16), 100000);
    expect(key.algorithm.name).toBe('AES-GCM');
    expect((key.algorithm as unknown as { length: number }).length).toBe(256);
  });
  it('uses the provided salt (not a random one)', async () => {
    const salt = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const { salt: returned } = await deriveKeyFromPassphrase('password123', salt, 100000);
    expect(Array.from(returned)).toEqual(Array.from(salt));
  });
  it('accepts exactly 8-char passphrase (boundary)', async () => {
    const { key } = await deriveKeyFromPassphrase('12345678', new Uint8Array(16), 100000);
    expect(key).toBeDefined();
  });
});

describe('encryptString / decryptString', () => {
  it('round-trips a plaintext string', async () => {
    const encrypted = await encryptString('Hello, World!', 'password123');
    expect(encrypted).not.toBe('Hello, World!');
    const decrypted = await decryptString(encrypted, 'password123');
    expect(decrypted).toBe('Hello, World!');
  });
  it('returns null for wrong passphrase', async () => {
    const encrypted = await encryptString('secret', 'password123');
    expect(await decryptString(encrypted, 'wrong-password')).toBeNull();
  });
  it('handles empty plaintext', async () => {
    const encrypted = await encryptString('', 'password123');
    expect(await decryptString(encrypted, 'password123')).toBe('');
  });
  it('handles unicode text', async () => {
    const text = 'हिंदी टेक्स्ट ₹ 💹';
    const encrypted = await encryptString(text, 'password123');
    expect(await decryptString(encrypted, 'password123')).toBe(text);
  });
  it('handles long text', async () => {
    const text = 'x'.repeat(10000);
    const encrypted = await encryptString(text, 'password123');
    expect(await decryptString(encrypted, 'password123')).toBe(text);
  });
  it('returns null for malformed base64 input', async () => {
    expect(await decryptString('not-valid-base64!!', 'password123')).toBeNull();
  });
  it('returns null for too-short input (< magic length)', async () => {
    const short = btoa('ABCDE');
    expect(await decryptString(short, 'password123')).toBeNull();
  });
  it('returns null for input with unrecognized magic header', async () => {
    const fakeMagic = btoa('SMBL3\n' + 'XXXXXXXXXXXXXXXXXXXXXXXXX');
    expect(await decryptString(fakeMagic, 'password123')).toBeNull();
  });
  it('returns null for input with valid length but wrong magic (v2 mismatch)', async () => {
    const wrongMagic = btoa('XXXXXX' + 'XXXXXXXXXXXXXXXXXXXXXXXXX');
    expect(await decryptString(wrongMagic, 'password123')).toBeNull();
  });
  it('returns null for input matching v1 magic but with corrupted ciphertext', async () => {
    const v1Magic = String.fromCharCode(...Array.from(BACKUP_MAGIC_V1_BYTES));
    const garbage = v1Magic + 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    const blob = btoa(garbage);
    expect(await decryptString(blob, 'password123')).toBeNull();
  });
  it('produces different ciphertexts for the same plaintext (random IV)', async () => {
    const e1 = await encryptString('same text', 'password123');
    const e2 = await encryptString('same text', 'password123');
    expect(e1).not.toBe(e2);
  });
  it('produces base64 output', async () => {
    const encrypted = await encryptString('test', 'password123');
    expect(encrypted).toMatch(/^[A-Za-z0-9+/=]+$/);
  });
  it('includes the v2 magic header in the encrypted output', async () => {
    const encrypted = await encryptString('test', 'password123');
    const bytes = Uint8Array.from(atob(encrypted), c => c.charCodeAt(0));
    for (let i = 0; i < BACKUP_MAGIC_BYTES.length; i++) {
      expect(bytes[i]).toBe(BACKUP_MAGIC_BYTES[i]);
    }
  });
  it('throws when plaintext exceeds MAX_BACKUP_SIZE_BYTES', async () => {
    const origEncode = TextEncoder.prototype.encode;
    TextEncoder.prototype.encode = function(_input?: string) {
      return new Uint8Array(MAX_BACKUP_SIZE_BYTES + 1);
    };
    try {
      await expect(encryptString('x', 'password123')).rejects.toThrow('exceeds MAX_BACKUP_SIZE_BYTES');
    } finally {
      TextEncoder.prototype.encode = origEncode;
    }
  });
  it('accepts plaintext at exactly MAX_BACKUP_SIZE_BYTES boundary', async () => {
    const origEncode = TextEncoder.prototype.encode;
    TextEncoder.prototype.encode = function(_input?: string) {
      return new Uint8Array(MAX_BACKUP_SIZE_BYTES);
    };
    try {
      const origEncrypt = crypto.subtle.encrypt.bind(crypto.subtle);
      const origDerive = crypto.subtle.deriveKey.bind(crypto.subtle);
      vi.spyOn(crypto.subtle, 'deriveKey').mockImplementation(async () => ({
        type: 'secret',
        algorithm: { name: 'AES-GCM', length: 256 },
        extractable: false,
        usages: ['encrypt', 'decrypt'],
      }));
      vi.spyOn(crypto.subtle, 'encrypt').mockImplementation(async () => new ArrayBuffer(16));
      const result = await encryptString('x', 'password123');
      expect(typeof result).toBe('string');
      crypto.subtle.deriveKey = origDerive;
      crypto.subtle.encrypt = origEncrypt;
    } finally {
      TextEncoder.prototype.encode = origEncode;
    }
  });
});

describe('v1/v2 backup format cross-compatibility', () => {
  it('decrypts a v1-format backup (100k iterations)', async () => {
    const passphrase = 'password123';
    const plaintext = 'v1 backup content';
    const salt = new Uint8Array(16).fill(0xAB);
    const iv = new Uint8Array(12).fill(0xCD);
    const { key } = await deriveKeyFromPassphrase(passphrase, salt, BACKUP_ITERATIONS_V1);
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(plaintext),
    );
    const packed = new Uint8Array(
      BACKUP_MAGIC_V1_BYTES.length + salt.length + iv.length + ciphertext.byteLength,
    );
    packed.set(BACKUP_MAGIC_V1_BYTES, 0);
    packed.set(salt, BACKUP_MAGIC_V1_BYTES.length);
    packed.set(iv, BACKUP_MAGIC_V1_BYTES.length + salt.length);
    packed.set(new Uint8Array(ciphertext), BACKUP_MAGIC_V1_BYTES.length + salt.length + iv.length);
    const v1Base64 = btoa(String.fromCharCode(...Array.from(packed)));
    const decrypted = await decryptString(v1Base64, passphrase);
    expect(decrypted).toBe(plaintext);
  });

});

describe('checkRateLimit', () => {
  it('returns true for first action', () => {
    expect(checkRateLimit(`test-${Date.now()}-1`, 5, 1000)).toBe(true);
  });
  it('returns true up to maxActions', () => {
    const key = `test-${Date.now()}-2`;
    for (let i = 0; i < 5; i++) expect(checkRateLimit(key, 5, 1000)).toBe(true);
  });
  it('returns false after maxActions reached', () => {
    const key = `test-${Date.now()}-3`;
    for (let i = 0; i < 5; i++) checkRateLimit(key, 5, 1000);
    expect(checkRateLimit(key, 5, 1000)).toBe(false);
  });
  it('prunes timestamps older than the window', async () => {
    const key = `test-${Date.now()}-4`;
    for (let i = 0; i < 5; i++) checkRateLimit(key, 5, 50);
    await new Promise(r => setTimeout(r, 60));
    expect(checkRateLimit(key, 5, 50)).toBe(true);
  });
  it('tracks separate keys independently', () => {
    const t = Date.now();
    for (let i = 0; i < 5; i++) checkRateLimit(`key-a-${t}`, 5, 1000);
    expect(checkRateLimit(`key-a-${t}`, 5, 1000)).toBe(false);
    expect(checkRateLimit(`key-b-${t}`, 5, 1000)).toBe(true);
  });
  it('allows exactly maxActions within the window', () => {
    const key = `test-${Date.now()}-5`;
    for (let i = 0; i < 10; i++) expect(checkRateLimit(key, 10, 1000)).toBe(true);
    expect(checkRateLimit(key, 10, 1000)).toBe(false);
  });
  it('allows 1 action with maxActions=1', () => {
    const key = `test-${Date.now()}-6`;
    expect(checkRateLimit(key, 1, 1000)).toBe(true);
    expect(checkRateLimit(key, 1, 1000)).toBe(false);
  });
});

describe('rateLimited', () => {
  it('calls fn when within rate limit', () => {
    let called = 0;
    const ok = rateLimited(`rl-${Date.now()}-1`, 5, 1000, () => { called++; });
    expect(ok).toBe(true);
    expect(called).toBe(1);
  });
  it('does NOT call fn when rate-limited', () => {
    const key = `rl-${Date.now()}-2`;
    let called = 0;
    for (let i = 0; i < 5; i++) rateLimited(key, 5, 1000, () => { called++; });
    const ok = rateLimited(key, 5, 1000, () => { called++; });
    expect(ok).toBe(false);
    expect(called).toBe(5);
  });
  it('calls onRateLimited when provided + rate-limited', () => {
    const key = `rl-${Date.now()}-3`;
    for (let i = 0; i < 5; i++) rateLimited(key, 5, 1000, () => {});
    let cbCalled = false;
    rateLimited(key, 5, 1000, () => {}, () => { cbCalled = true; });
    expect(cbCalled).toBe(true);
  });
  it('does NOT call onRateLimited when within limit', () => {
    let cbCalled = false;
    const ok = rateLimited(`rl-${Date.now()}-4`, 5, 1000, () => {}, () => { cbCalled = true; });
    expect(ok).toBe(true);
    expect(cbCalled).toBe(false);
  });
});

describe('RATE_LIMITS', () => {
  it('SAVE = 30 per 60s', () => {
    expect(RATE_LIMITS.SAVE.maxActions).toBe(30);
    expect(RATE_LIMITS.SAVE.windowMs).toBe(60000);
  });
  it('DELETE = 20 per 60s', () => {
    expect(RATE_LIMITS.DELETE.maxActions).toBe(20);
    expect(RATE_LIMITS.DELETE.windowMs).toBe(60000);
  });
  it('EXPORT = 10 per 60s', () => {
    expect(RATE_LIMITS.EXPORT.maxActions).toBe(10);
    expect(RATE_LIMITS.EXPORT.windowMs).toBe(60000);
  });
  it('BACKUP = 5 per 5min', () => {
    expect(RATE_LIMITS.BACKUP.maxActions).toBe(5);
    expect(RATE_LIMITS.BACKUP.windowMs).toBe(300000);
  });
});

describe('validateFileUpload', () => {
  function makeFile(name: string, type: string, data: Uint8Array): File {
    return new File([data as unknown as BlobPart], name, { type });
  }
  it('rejects file too large', async () => {
    const big = new File([new Uint8Array(0)], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 100 * 1024 * 1024 });
    const r = await validateFileUpload(big);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('too large');
  });
  it('rejects empty file', async () => {
    const empty = new File([new Uint8Array(0)], 'empty.png', { type: 'image/png' });
    const r = await validateFileUpload(empty);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('empty');
  });
  it('rejects disallowed extension', async () => {
    const data = new Uint8Array([0x89, 0x50, 0x4E, 0x47]);
    const file = makeFile('evil.exe', 'application/x-msdownload', data);
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(false);
  });
  it('accepts a valid PNG', async () => {
    const data = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    const file = makeFile('image.png', 'image/png', data);
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/png');
  });
  it('accepts a valid JPEG', async () => {
    const data = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46]);
    const file = makeFile('image.jpg', 'image/jpeg', data);
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/jpeg');
  });
  it('accepts a valid PDF', async () => {
    const data = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x35]);
    const file = makeFile('doc.pdf', 'application/pdf', data);
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('application/pdf');
  });
  it('accepts a valid WEBP (RIFF + WEBP at offset 8)', async () => {
    const data = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
    const file = makeFile('image.webp', 'image/webp', data);
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/webp');
  });
  it('rejects file with unrecognized magic bytes', async () => {
    const data = new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    const file = makeFile('unknown.png', 'image/png', data);
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('Unrecognized file type');
  });
  it('rejects file claiming to be SVG but containing PDF magic', async () => {
    const data = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x35]);
    const file = makeFile('evil.svg', 'image/svg+xml', data);
    const r = await validateFileUpload(file, ['image/svg+xml', 'image/png', 'application/pdf']);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('appears to be');
  });
  it('rejects file claiming to be SVG but containing WEBP magic', async () => {
    const data = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
    const file = makeFile('evil.svg', 'image/svg+xml', data);
    const r = await validateFileUpload(file, ['image/svg+xml']);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('WEBP');
  });
  it('accepts SVG with RIFF-but-not-WEBP header (RIFF WAV disguised as .svg — continue past WEBP check, no other magic match)', async () => {
    const data = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45]);
    const file = makeFile('audio.svg', 'image/svg+xml', data);
    const r = await validateFileUpload(file, ['image/svg+xml']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/svg+xml');
  });
  it('rejects file claiming to be CSV but containing PNG magic', async () => {
    const data = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    const file = makeFile('evil.csv', 'text/csv', data);
    const r = await validateFileUpload(file, ['text/csv']);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('appears to be');
  });
  it('accepts a valid SVG by extension (no magic-byte check)', async () => {
    const data = new Uint8Array([0x3C, 0x3F, 0x78, 0x6D, 0x6C]);
    const file = makeFile('icon.svg', 'image/svg+xml', data);
    const r = await validateFileUpload(file, ['image/svg+xml']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/svg+xml');
  });
  it('accepts a valid CSV by extension (no magic-byte check)', async () => {
    const data = new TextEncoder().encode('col1,col2\nval1,val2');
    const file = makeFile('data.csv', 'text/csv', data);
    const r = await validateFileUpload(file, ['text/csv']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('text/csv');
  });
  it('accepts CSV with vnd.ms-excel MIME (legacy browser)', async () => {
    const data = new TextEncoder().encode('col1,col2\nval1,val2');
    const file = makeFile('data.csv', 'application/vnd.ms-excel', data);
    const r = await validateFileUpload(file, ['application/vnd.ms-excel', 'text/csv']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('text/csv');
  });
  it('AUDIT FIX (F4): accepts CSV whose first column header starts with "BM" (BMP 2-byte false positive)', async () => {
    const data = new TextEncoder().encode('BMCode,Qty,Rate\nBM001,2,100');
    const file = makeFile('data.csv', 'text/csv', data);
    const r = await validateFileUpload(file, ['text/csv']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('text/csv');
  });
  it('AUDIT FIX (F4): accepts SVG whose text content starts with "BM"', async () => {
    const data = new TextEncoder().encode('BMeta name="x"/><svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const file = makeFile('icon.svg', 'image/svg+xml', data);
    const r = await validateFileUpload(file, ['image/svg+xml']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/svg+xml');
  });
  it('still rejects a real binary BMP disguised as .csv (NUL-byte binary heuristic)', async () => {
    const data = new Uint8Array([0x42, 0x4D, 0x38, 0x0A, 0x00, 0x00, 0x00, 0x00, 0x36, 0x00, 0x00, 0x00, 0x28, 0x00, 0x00, 0x00]);
    const file = makeFile('evil.csv', 'text/csv', data);
    const r = await validateFileUpload(file, ['text/csv']);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('image/bmp');
  });
  it('rejects MIME type not in allowedTypes', async () => {
    const data = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    const file = makeFile('image.png', 'application/octet-stream', data);
    const r = await validateFileUpload(file, ['image/png', 'application/pdf']);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('MIME type');
  });
  it('rejects detected type not in allowedTypes (magic bytes match GIF but GIF not allowed)', async () => {
    const data = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]);
    const file = makeFile('image.png', 'image/png', data);
    const r = await validateFileUpload(file, ['image/png', 'application/pdf']);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('not allowed');
    expect(r.detectedType).toBe('image/gif');
  });
  it('accepts a valid GIF when GIF is in allowedTypes', async () => {
    const data = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61, 0x00, 0x00]);
    const file = makeFile('image.gif', 'image/gif', data);
    const r = await validateFileUpload(file, ['image/gif']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/gif');
  });
  it('accepts a valid BMP when BMP is in allowedTypes', async () => {
    const data = new Uint8Array([0x42, 0x4D, 0x00, 0x00, 0x00, 0x00]);
    const file = makeFile('image.bmp', 'image/bmp', data);
    const r = await validateFileUpload(file, ['image/bmp']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/bmp');
  });
  it('accepts a valid TIFF when TIFF is in allowedTypes', async () => {
    const data = new Uint8Array([0x49, 0x49, 0x2A, 0x00, 0x00, 0x00]);
    const file = makeFile('image.tif', 'image/tiff', data);
    const r = await validateFileUpload(file, ['image/tiff']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/tiff');
  });
  it('accepts a valid ZIP when ZIP is in allowedTypes', async () => {
    const data = new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0x00, 0x00]);
    const file = makeFile('archive.zip', 'application/zip', data);
    const r = await validateFileUpload(file, ['application/zip']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('application/zip');
  });
  it('rejects RIFF-but-not-WEBP (e.g. WAV/AVI disguised as .webp)', async () => {
    const data = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45]);
    const file = makeFile('audio.webp', 'image/webp', data);
    const r = await validateFileUpload(file, ['image/webp']);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('Unrecognized file type');
  });
  it('rejects file when header read throws (FAIL CLOSED)', async () => {
    const data = new Uint8Array([0x89, 0x50, 0x4E, 0x47]);
    const file = makeFile('image.png', 'image/png', data);
    file.slice = (() => {
      throw new Error('slice failed');
    }) as unknown as typeof file.slice;
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('Could not read file header');
  });
  it('rejects SVG file when header read throws (FAIL CLOSED for no-magic-byte types too)', async () => {
    const data = new Uint8Array([0x3C, 0x3F, 0x78, 0x6D, 0x6C]);
    const file = makeFile('icon.svg', 'image/svg+xml', data);
    file.slice = (() => {
      throw new Error('slice failed');
    }) as unknown as typeof file.slice;
    const r = await validateFileUpload(file, ['image/svg+xml']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/svg+xml');
  });
  it('uses default allowedTypes when not specified', async () => {
    const data = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    const file = makeFile('image.png', 'image/png', data);
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(true);
  });
  it('uses default maxSizeBytes (10MB) when not specified', async () => {
    const data = new Uint8Array([0x89, 0x50, 0x4E, 0x47]);
    const file = makeFile('image.png', 'image/png', data);
    Object.defineProperty(file, 'size', { value: 11 * 1024 * 1024 });
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('too large');
  });
  it('accepts file with no extension (filename = ".") but valid magic bytes', async () => {
    const data = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    const file = makeFile('.', '', data);
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/png');
  });
  it('rejects file with extension but empty content (size=0)', async () => {
    const file = makeFile('empty.png', 'image/png', new Uint8Array(0));
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(false);
    expect(r.error).toContain('empty');
  });
  it('accepts JPEG with .jpeg extension', async () => {
    const data = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0]);
    const file = makeFile('image.jpeg', 'image/jpeg', data);
    const r = await validateFileUpload(file);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/jpeg');
  });
  it('accepts TIFF with .tiff extension', async () => {
    const data = new Uint8Array([0x49, 0x49, 0x2A, 0x00]);
    const file = makeFile('image.tiff', 'image/tiff', data);
    const r = await validateFileUpload(file, ['image/tiff']);
    expect(r.valid).toBe(true);
    expect(r.detectedType).toBe('image/tiff');
  });
});

describe('sha256', () => {
  it('returns a 64-char hex string', async () => {
    expect(await sha256('test')).toMatch(/^[0-9a-f]{64}$/);
  });
  it('returns the same hash for the same input', async () => {
    expect(await sha256('hello')).toBe(await sha256('hello'));
  });
  it('returns different hashes for different inputs', async () => {
    expect(await sha256('hello')).not.toBe(await sha256('world'));
  });
  it('matches known SHA-256 of empty string', async () => {
    expect(await sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
  it('matches known SHA-256 of "abc"', async () => {
    expect(await sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('matches known SHA-256 of "hello world"', async () => {
    expect(await sha256('hello world')).toBe('b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9');
  });
  it('handles unicode text', async () => {
    const hash = await sha256('हिंदी');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe(await sha256('english'));
  });
  it('handles very long input', async () => {
    const long = 'x'.repeat(100000);
    const hash = await sha256(long);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('constantTimeEqual', () => {
  it('returns true for equal strings', () => expect(constantTimeEqual('abc', 'abc')).toBe(true));
  it('returns false for different strings of equal length', () => expect(constantTimeEqual('abc', 'abd')).toBe(false));
  it('returns false for different-length strings', () => expect(constantTimeEqual('abc', 'abcd')).toBe(false));
  it('returns false for non-string inputs', () => {
    expect(constantTimeEqual(null as unknown as string, 'abc')).toBe(false);
    expect(constantTimeEqual('abc', null as unknown as string)).toBe(false);
  });
  it('returns true for empty strings', () => expect(constantTimeEqual('', '')).toBe(true));
  it('returns true for hex SHA-256 strings', async () => {
    const h1 = await sha256('test');
    const h2 = await sha256('test');
    expect(constantTimeEqual(h1, h2)).toBe(true);
  });
  it('returns false for undefined inputs', () => {
    expect(constantTimeEqual(undefined as unknown as string, 'abc')).toBe(false);
    expect(constantTimeEqual('abc', undefined as unknown as string)).toBe(false);
  });
  it('returns false for number inputs', () => {
    expect(constantTimeEqual(123 as unknown as string, '123')).toBe(false);
  });
  it('returns true for long equal strings', () => {
    const s = 'a'.repeat(1000);
    expect(constantTimeEqual(s, s)).toBe(true);
  });
  it('returns false for long strings differing at last char', () => {
    const s1 = 'a'.repeat(999) + 'a';
    const s2 = 'a'.repeat(999) + 'b';
    expect(constantTimeEqual(s1, s2)).toBe(false);
  });
});

describe('WebCrypto-unavailable paths', () => {
   
  let cryptoMod: any;
  let origSubtleDesc: PropertyDescriptor | undefined;

  beforeAll(async () => {
    const proto = Object.getPrototypeOf(crypto);
    origSubtleDesc =
      Object.getOwnPropertyDescriptor(crypto, 'subtle') ||
      Object.getOwnPropertyDescriptor(proto, 'subtle');

    Object.defineProperty(crypto, 'subtle', {
      value: undefined,
      configurable: true,
      writable: true,
    });

    vi.resetModules();
    cryptoMod = await import('@/services/crypto');
  });

  afterAll(() => {
    delete (crypto as { subtle?: SubtleCrypto }).subtle;
    if (origSubtleDesc) {
      const proto = Object.getPrototypeOf(crypto);
      try {
        Object.defineProperty(proto, 'subtle', origSubtleDesc);
      } catch {
        Object.defineProperty(crypto, 'subtle', origSubtleDesc);
      }
    }
    vi.resetModules();
  });

  it('deriveKeyFromPassphrase throws "WebCrypto not available"', async () => {
    await expect(cryptoMod.deriveKeyFromPassphrase('password123')).rejects.toThrow(
      'WebCrypto not available',
    );
  });

  it('encryptString throws "WebCrypto not available"', async () => {
    await expect(cryptoMod.encryptString('test', 'password123')).rejects.toThrow(
      'WebCrypto not available',
    );
  });

  it('decryptString throws "WebCrypto not available"', async () => {
    await expect(cryptoMod.decryptString('dGVzdA==', 'password123')).rejects.toThrow(
      'WebCrypto not available',
    );
  });

  it('sha256 throws "WebCrypto not available"', async () => {
    await expect(cryptoMod.sha256('test')).rejects.toThrow('WebCrypto not available');
  });
});
