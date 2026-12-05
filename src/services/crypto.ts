
import { logger } from './logger';

const _subtle: SubtleCrypto | null = typeof crypto !== 'undefined' && crypto.subtle ? crypto.subtle : null;

export async function deriveKeyFromPassphrase(
  passphrase: string,
  salt?: Uint8Array,
  iterations?: number
): Promise<{ key: CryptoKey; salt: Uint8Array }> {
  if (!_subtle) throw new Error('WebCrypto not available');
  if (!passphrase || passphrase.length < 8) {
    throw new Error('Passphrase must be at least 8 characters');
  }
  if (iterations !== undefined && (isNaN(iterations) || iterations < 100000)) {
    throw new Error('Iterations must be >= 100000 for PBKDF2 security');
  }
  const enc = new TextEncoder();
  const saltBytes = salt || crypto.getRandomValues(new Uint8Array(16));
  const iter = iterations ?? 600000;
  const keyMaterial = await _subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await _subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes as BufferSource, iterations: iter, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  return { key, salt: saltBytes };
}

export const BACKUP_MAGIC = 'SMBL2\n'; 
export const BACKUP_MAGIC_BYTES = new TextEncoder().encode(BACKUP_MAGIC);
export const BACKUP_MAGIC_V1 = 'SMBL1\n';
export const BACKUP_MAGIC_V1_BYTES = new TextEncoder().encode(BACKUP_MAGIC_V1);
export const BACKUP_ITERATIONS_V1 = 100000;
export const BACKUP_ITERATIONS_V2 = 600000;
export const MAX_BACKUP_SIZE_BYTES = 500 * 1024 * 1024; 

export async function encryptString(plaintext: string, passphrase: string): Promise<string> {
  if (!_subtle) throw new Error('WebCrypto not available');
  const plaintextBytes = new TextEncoder().encode(plaintext);
  if (plaintextBytes.byteLength > MAX_BACKUP_SIZE_BYTES) {
    throw new Error(`Plaintext exceeds MAX_BACKUP_SIZE_BYTES (${MAX_BACKUP_SIZE_BYTES} bytes — refusing to encrypt)`);
  }
  const { key, salt } = await deriveKeyFromPassphrase(passphrase);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await _subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintextBytes);
  const packed = new Uint8Array(BACKUP_MAGIC_BYTES.length + salt.length + iv.length + ciphertext.byteLength);
  packed.set(BACKUP_MAGIC_BYTES, 0);
  packed.set(salt, BACKUP_MAGIC_BYTES.length);
  packed.set(iv, BACKUP_MAGIC_BYTES.length + salt.length);
  packed.set(new Uint8Array(ciphertext), BACKUP_MAGIC_BYTES.length + salt.length + iv.length);
  return bytesToBase64(packed);
}

export async function decryptString(packedB64: string, passphrase: string): Promise<string | null> {
  if (!_subtle) throw new Error('WebCrypto not available');
  if (typeof packedB64 === 'string' && packedB64.length > (MAX_BACKUP_SIZE_BYTES * 4) / 3) {
    throw new Error(
      `Encrypted backup is ~${(packedB64.length / 1024 / 1024).toFixed(0)} MB (base64) — exceeds the ` +
      `${(MAX_BACKUP_SIZE_BYTES / 1024 / 1024).toFixed(0)} MB size cap. Refusing to decrypt.`
    );
  }
  let packed: Uint8Array;
  try {
    packed = base64ToBytes(packedB64);
  } catch {
    return null;
  }
  if (packed.length < BACKUP_MAGIC_BYTES.length) return null;
  let isV1 = false;
  let isV2 = false;
  if (packed.length >= BACKUP_MAGIC_V1_BYTES.length) {
    isV1 = true;
    for (let i = 0; i < BACKUP_MAGIC_V1_BYTES.length; i++) {
      if (packed[i] !== BACKUP_MAGIC_V1_BYTES[i]) { isV1 = false; break; }
    }
  }
  if (!isV1 && packed.length >= BACKUP_MAGIC_BYTES.length) {
    isV2 = true;
    for (let i = 0; i < BACKUP_MAGIC_BYTES.length; i++) {
      if (packed[i] !== BACKUP_MAGIC_BYTES[i]) { isV2 = false; break; }
    }
  }
  if (!isV1 && !isV2) return null;
  const magicLen = isV1 ? BACKUP_MAGIC_V1_BYTES.length : BACKUP_MAGIC_BYTES.length;
  const iterations = isV1 ? BACKUP_ITERATIONS_V1 : BACKUP_ITERATIONS_V2;
  const offset = magicLen;
  const salt = packed.slice(offset, offset + 16);
  const iv = packed.slice(offset + 16, offset + 28);
  const ciphertext = packed.slice(offset + 28);
  const { key } = await deriveKeyFromPassphrase(passphrase, salt, iterations);
  try {
    const plaintext = await _subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    return new TextDecoder().decode(plaintext);
  } catch (err) {
    logger.warn(
      'decrypt failed: AES-GCM auth-tag mismatch (wrong passphrase or tampered ciphertext payload).',
      {
        module: 'crypto',
        extra: {
          magicValid: true, 
          version: isV1 ? 'v1' : 'v2',
          iterations,
          packedLength: packed.length,
          magicLen,
          saltOffset: offset,
          ivOffset: offset + 16,
          ciphertextOffset: offset + 28,
          ciphertextLength: packed.length - (offset + 28),
          error: err instanceof Error ? err.message : String(err),
        },
      },
    );
    return null; 
  }
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = (hex || '').toLowerCase();
  if (clean.length === 0 || clean.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    const byte = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) return new Uint8Array(0);
    out[i] = byte;
  }
  return out;
}

export interface AesGcmEnvelope {
  iv: Uint8Array;
  ct: Uint8Array;
}

export async function deriveAesKeyBytesFromPassword(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  if (!_subtle) throw new Error('WebCrypto not available');
  if (!passphrase || passphrase.length < 8) {
    throw new Error('Passphrase must be at least 8 characters');
  }
  if (isNaN(iterations) || iterations < 100000) {
    throw new Error('Iterations must be >= 100000 for PBKDF2 security');
  }
  const enc = new TextEncoder();
  const keyMaterial = await _subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveBits']);
  const bits = await _subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

export async function importAesKey(rawBytes: Uint8Array): Promise<CryptoKey> {
  if (!_subtle) throw new Error('WebCrypto not available');
  if (rawBytes.length !== 32) throw new Error('AES-256 key material must be 32 bytes');
  return _subtle.importKey('raw', rawBytes as BufferSource, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function deriveAesKeyFromPassword(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const raw = await deriveAesKeyBytesFromPassword(passphrase, salt, iterations);
  return importAesKey(raw);
}

export async function aesGcmEncrypt(key: CryptoKey, plaintext: Uint8Array): Promise<AesGcmEnvelope> {
  if (!_subtle) throw new Error('WebCrypto not available');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await _subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext as BufferSource);
  return { iv, ct: new Uint8Array(ct) };
}

export async function aesGcmDecrypt(key: CryptoKey, iv: Uint8Array, ct: Uint8Array): Promise<Uint8Array> {
  if (!_subtle) throw new Error('WebCrypto not available');
  const plaintext = await _subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, ct as BufferSource);
  return new Uint8Array(plaintext);
}

interface RateLimitWindow {
  timestamps: number[]; 
}

const _rateLimitStore = new Map<string, RateLimitWindow>();

export function checkRateLimit(actionKey: string, maxActions: number, windowMs: number): boolean {
  const now = Date.now();
  let entry = _rateLimitStore.get(actionKey);
  if (!entry) {
    entry = { timestamps: [] };
    _rateLimitStore.set(actionKey, entry);
  }
  entry.timestamps = entry.timestamps.filter(t => now - t < windowMs);
  if (entry.timestamps.length >= maxActions) {
    return false; 
  }
  entry.timestamps.push(now);
  return true;
}

export function rateLimited(
  actionKey: string,
  maxActions: number,
  windowMs: number,
  fn: () => void,
  onRateLimited?: () => void
): boolean {
  if (checkRateLimit(actionKey, maxActions, windowMs)) {
    fn();
    return true;
  }
  if (onRateLimited) onRateLimited();
  else logger.warn(`Action "${actionKey}" rate-limited (${maxActions}/${windowMs}ms)`, { module: 'crypto', extra: { actionKey, maxActions, windowMs } });
  return false;
}

export const RATE_LIMITS = {
  SAVE: { maxActions: 30, windowMs: 60000 },
  DELETE: { maxActions: 20, windowMs: 60000 },
  EXPORT: { maxActions: 10, windowMs: 60000 },
  BACKUP: { maxActions: 5, windowMs: 300000 },
} as const;

const MAGIC_BYTES: Record<string, number[]> = {
  'image/jpeg': [0xFF, 0xD8, 0xFF],
  'image/png': [0x89, 0x50, 0x4E, 0x47],
  'image/gif': [0x47, 0x49, 0x46, 0x38],
  'image/webp': [0x52, 0x49, 0x46, 0x46], 
  'image/bmp': [0x42, 0x4D],
  'image/tiff': [0x49, 0x49, 0x2A, 0x00],
  'application/pdf': [0x25, 0x50, 0x44, 0x46],
  'application/zip': [0x50, 0x4B, 0x03, 0x04],
};

const EXTENSION_MAP: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/gif': ['gif'],
  'image/webp': ['webp'],
  'image/bmp': ['bmp'],
  'image/tiff': ['tif', 'tiff'],
  'application/pdf': ['pdf'],
  'application/zip': ['zip'],
  'image/svg+xml': ['svg'],
  'text/csv': ['csv'],
  'application/vnd.ms-excel': ['xls', 'xlt'],
};

const NO_MAGIC_BYTE_TYPES = new Set([
  'image/svg+xml',
  'text/csv',
  'application/vnd.ms-excel',
]);

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  detectedType?: string;
}

export async function validateFileUpload(
  file: File,
  allowedTypes: string[] = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'],
  maxSizeBytes: number = 10 * 1024 * 1024
): Promise<FileValidationResult> {
  if (file.size > maxSizeBytes) {
    return { valid: false, error: `File too large. Max size is ${(maxSizeBytes / 1024 / 1024).toFixed(0)}MB.` };
  }
  if (file.size === 0) {
    return { valid: false, error: 'File is empty.' };
  }

  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const allowedExts = allowedTypes.flatMap(t => EXTENSION_MAP[t] || []);
  if (ext && !allowedExts.includes(ext)) {
    return { valid: false, error: `File type ".${ext}" is not allowed. Allowed: ${allowedExts.join(', ')}` };
  }

  if (file.type && !allowedTypes.includes(file.type)) {
    return { valid: false, error: `MIME type "${file.type}" is not allowed.` };
  }

  const extToType: Record<string, string> = {};
  for (const [mimeType, exts] of Object.entries(EXTENSION_MAP)) {
    for (const e of exts) extToType[e] = mimeType;
  }
  const declaredNoMagicType = extToType[ext];
  const isNoMagicByteUpload =
    declaredNoMagicType &&
    NO_MAGIC_BYTE_TYPES.has(declaredNoMagicType) &&
    allowedTypes.includes(declaredNoMagicType);

  if (isNoMagicByteUpload) {
    try {
      const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const headerLooksBinary = header.includes(0);
      for (const [mimeType, signature] of Object.entries(MAGIC_BYTES)) {
        if (signature.length < 3 && !headerLooksBinary) continue;
        if (signature.every((byte, i) => header[i] === byte)) {
          if (mimeType === 'image/webp') {
            if (header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50) {
              return { valid: false, error: `File appears to be WEBP, not the declared ".${ext}" type.` };
            }
            continue;
          }
          return { valid: false, error: `File appears to be ${mimeType}, not the declared ".${ext}" type.` };
        }
      }
    } catch {
    }
    return { valid: true, detectedType: declaredNoMagicType };
  }

  try {
    const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    let detectedType: string | undefined;
    for (const [mimeType, signature] of Object.entries(MAGIC_BYTES)) {
      if (signature.every((byte, i) => header[i] === byte)) {
        if (mimeType === 'image/webp') {
          if (header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50) {
            detectedType = 'image/webp';
          }
          continue;
        }
        detectedType = mimeType;
        break;
      }
    }
    if (!detectedType) {
      return { valid: false, error: 'Unrecognized file type (magic bytes do not match any allowed type).' };
    }
    if (!allowedTypes.includes(detectedType)) {
      return { valid: false, error: `File type "${detectedType}" is not allowed.`, detectedType };
    }
    return { valid: true, detectedType };
  } catch {
    return { valid: false, error: 'Could not read file header.' };
  }
}

export async function sha256(text: string): Promise<string> {
  if (!_subtle) throw new Error('WebCrypto not available');
  const enc = new TextEncoder();
  const hashBuffer = await _subtle.digest('SHA-256', enc.encode(text));
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export { constantTimeEqual };

function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 8192;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const chunk = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    binary += String.fromCharCode.apply(null, chunk as unknown as number[]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
