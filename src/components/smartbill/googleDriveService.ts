'use client';

import { MAX_BACKUP_SIZE_BYTES } from '@/services';
import { computeBackupRetentionKeep } from '@/services/backup';

const DRIVE_FOLDER_NAME = 'SmartBILL';
const LEGACY_DRIVE_FOLDER_NAME = 'SmartBILL_Backups';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const BACKUP_PREFIX = 'smartbill_backup_';
export const SYNC_FILE_NAME = 'smartbill_sync_current.json';
const RESUMABLE_THRESHOLD_BYTES = 4 * 1024 * 1024;
const DRIVE_BACKUP_RETENTION_COUNT = 15;
const MAX_LIST_PAGES = 100;

const TOKEN_KEY = 'smartbill_gdrive_token';
const TOKEN_EXPIRY_KEY = 'smartbill_gdrive_token_expiry';

function redactTokenFromMessage(msg: unknown): string {
  if (msg === null || msg === undefined) return '';
  let str: string;
  if (msg instanceof Error) str = msg.message + ' ' + (msg.stack || '');
  else if (typeof msg === 'string') str = msg;
  else {
    try { str = JSON.stringify(msg); } catch { str = String(msg); }
  }
  str = str.replace(/Bearer\s+[A-Za-z0-9._-]+/g, 'Bearer <redacted>');
  str = str.replace(/ya29\.[A-Za-z0-9._-]+/g, 'ya29.<redacted>');
  return str;
}

interface GISTokenResponse {
  access_token?: string;
  expires_in?: string;
  error?: string;
  error_description?: string;
}

interface DriveApiError {
  error?: { message?: string };
}

interface GISClient {
  requestAccessToken: (_opts: { prompt: string }) => void;
  callback: (_response: GISTokenResponse) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (_config: {
    client_id: string;
    scope: string;
    callback: (_response: GISTokenResponse) => void;
  }) => GISClient;
  revoke: (_token: string, _callback: () => void) => void;
}

interface GoogleAccounts {
  oauth2: GoogleAccountsOAuth2;
}

declare global {
  interface Window {
    google?: { accounts: GoogleAccounts };
  }
}

let tokenClient: GISClient | null = null;
let accessToken: string | null = null;
let tokenExpiry = 0;
let folderId = "";

const NON_ASCII_RE = /[^\x00-\x7F]/;
const UTF8_CHUNK_CHARS = 32 * 1024;
const utf8Encoder = new TextEncoder();

export function utf8ByteSize(text: string): number {
  if (!NON_ASCII_RE.test(text)) return text.length; 
  let bytes = 0;
  let i = 0;
  while (i < text.length) {
    let end = Math.min(i + UTF8_CHUNK_CHARS, text.length);
    if (end < text.length) {
      const edge = text.charCodeAt(end - 1);
      if (edge >= 0xD800 && edge <= 0xDBFF) end -= 1;
    }
    bytes += utf8Encoder.encode(text.slice(i, end)).byteLength;
    i = end;
  }
  return bytes;
}

function clearLegacyTokenFromStorage(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
  } catch {  }
}

if (typeof window !== 'undefined') {
  clearLegacyTokenFromStorage();
}

let gisScriptPromise: Promise<void> | null = null;
function loadGisScript(): Promise<void> {
  if (gisScriptPromise) return gisScriptPromise;
  const load = new Promise<void>((resolve, reject) => {
    if (typeof window !== 'undefined' && window.google?.accounts) return resolve();
    const existing = document.getElementById('smartbill-gis-script');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Identity Services.')));
      if (window.google?.accounts) { resolve(); return; }
      setTimeout(() => reject(new Error('Google Identity Services did not finish loading (timeout). Check your internet connection.')), 30_000);
      return;
    }
    const s = document.createElement('script');
    s.id = 'smartbill-gis-script';
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Failed to load Google Identity Services. Check your internet connection.'));
    setTimeout(() => reject(new Error('Google Identity Services did not finish loading (timeout). Check your internet connection.')), 30_000);
    document.head.appendChild(s);
  });
  gisScriptPromise = load.then(undefined, (err: unknown) => {
    gisScriptPromise = null;
    throw err;
  });
  return gisScriptPromise;
}

function formatGisError(response: GISTokenResponse): string {
  const code = response.error || '';
  const desc = response.error_description || '';
  const messages: Record<string, string> = {
    'user_cancelled': 'Sign-in was cancelled. Please try again.',
    'access_denied': 'Access was denied. Please grant permission to use Google Drive backup.',
    'immediate_failed': 'Could not sign in automatically. Please click sign-in again.',
    'popup_closed': 'The sign-in popup was closed before completing.',
    'idpiframe_initialization_failed': 'Google Sign-In failed to initialize. Check your browser settings (third-party cookies may be blocked).',
  };
  return messages[code] || desc || code || 'Google Sign-In failed.';
}

export function initGoogleDrive(clientId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!clientId || !clientId.includes('.apps.googleusercontent.com')) {
      return reject(new Error('Invalid Client ID format. Expected xxxxx.apps.googleusercontent.com'));
    }
    loadGisScript().then(() => {
      try {
        if (!window.google?.accounts?.oauth2) {
          throw new Error('Google Identity Services not available.');
        }
        tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: DRIVE_SCOPE,
          callback: (response: GISTokenResponse) => {
            if (response.access_token) {
              accessToken = response.access_token;
              tokenExpiry = Date.now() + (parseInt(response.expires_in || '3600', 10) - 60) * 1000;
            }
          },
        });
        resolve();
      } catch (e: unknown) {
        const err = e as { message?: string } | null | undefined;
        reject(new Error('Failed to initialize Google Sign-In: ' + (err?.message || String(e))));
      }
    }).catch(reject);
  });
}

export function signInWithGoogle(): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!tokenClient) return reject(new Error('Google Drive not initialized. Set your Client ID first.'));
    tokenClient.callback = (response: GISTokenResponse) => {
      if (response.error) {
        reject(new Error(formatGisError(response)));
        return;
      }
      if (response.access_token) {
        accessToken = response.access_token;
        tokenExpiry = Date.now() + (parseInt(response.expires_in || '3600', 10) - 60) * 1000;
        resolve(accessToken);
      } else {
        reject(new Error('No access token received from Google.'));
      }
    };
    tokenClient.requestAccessToken({ prompt: 'consent' });
  });
}

export function isSignedIn(): boolean {
  return !!accessToken && Date.now() < tokenExpiry;
}

export function hasTokenClient(): boolean {
  return !!tokenClient;
}

export async function ensureToken(): Promise<string> {
  if (isSignedIn() && accessToken) return accessToken;
  return new Promise((resolve, reject) => {
    if (!tokenClient) return reject(new Error('Google Drive not initialized. Set your Client ID first.'));
    tokenClient.callback = (response: GISTokenResponse) => {
      if (response.error) { reject(new Error(formatGisError(response))); return; }
      if (response.access_token) {
        accessToken = response.access_token;
        tokenExpiry = Date.now() + (parseInt(response.expires_in || '3600', 10) - 60) * 1000;
        resolve(accessToken);
      } else {
        reject(new Error('No access token received from Google.'));
      }
    };
    tokenClient.requestAccessToken({ prompt: 'none' }); 
  });
}

export function signOut(): void {
  if (accessToken && typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(accessToken, () => {});
  }
  accessToken = null;
  tokenExpiry = 0;
  folderId = "";
  clearLegacyTokenFromStorage();
}

async function ensureBackupFolder(): Promise<string> {
  if (folderId) return folderId;
  const token = await ensureToken();
  const escapedFolderName = DRIVE_FOLDER_NAME.replace(/'/g, "\\'");
  const searchResp = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`name='${escapedFolderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!searchResp.ok) {
    const errBody = await searchResp.json().catch(() => ({} as DriveApiError));
    throw new Error(`Drive folder search failed: ${redactTokenFromMessage(errBody?.error?.message || searchResp.status)}`);
  }
  const searchData = await searchResp.json();
  if (searchData.files && searchData.files.length > 0) {
    folderId = searchData.files[0].id || "";
    return folderId;
  }
  try {
    const escapedLegacyName = LEGACY_DRIVE_FOLDER_NAME.replace(/'/g, "\\'");
    const legacyResp = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`name='${escapedLegacyName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (legacyResp.ok) {
      const legacyData = await legacyResp.json();
      if (legacyData.files && legacyData.files.length > 0) {
        const legacyId = legacyData.files[0].id || "";
        const renameResp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(legacyId)}`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: DRIVE_FOLDER_NAME }),
        });
        if (renameResp.ok) {
          folderId = legacyId;
          return folderId;
        }
        console.warn('[gdrive] legacy folder rename failed — creating a new SmartBILL folder instead.');
      }
    }
  } catch (legacyErr) {
    console.warn('[gdrive] legacy folder probe failed — creating a new SmartBILL folder instead:', legacyErr instanceof Error ? legacyErr.message : String(legacyErr));
  }
  const createResp = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: DRIVE_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  });
  if (!createResp.ok) {
    const errBody = await createResp.json().catch(() => ({} as DriveApiError));
    throw new Error(`Drive folder create failed: ${redactTokenFromMessage(errBody?.error?.message || String(createResp.status))}`);
  }
  const createData = await createResp.json();
  folderId = createData.id || "";
  return folderId;
}

export async function uploadBackup(jsonData: string): Promise<string> {
  const token = await ensureToken();
  const fid = await ensureBackupFolder();
  const fileName = BACKUP_PREFIX + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
  const byteLength = new Blob([jsonData]).size;
  if (byteLength > RESUMABLE_THRESHOLD_BYTES) {
    const sessionResp = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': 'application/json',
          'X-Upload-Content-Length': String(byteLength),
        },
        body: JSON.stringify({ name: fileName, parents: [fid] }),
      },
    );
    if (!sessionResp.ok) {
      const err = await sessionResp.json().catch(() => ({} as DriveApiError));
      throw new Error(`Drive resumable session create failed: ${redactTokenFromMessage(err?.error?.message || String(sessionResp.status))}`);
    }
    const sessionUrl = sessionResp.headers.get('Location');
    if (!sessionUrl) {
      throw new Error('Drive resumable upload failed: no session URL returned.');
    }
    const putResp = await fetch(sessionUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: jsonData,
    });
    if (!putResp.ok) {
      const err = await putResp.json().catch(() => ({} as DriveApiError));
      throw new Error(`Drive upload failed: ${redactTokenFromMessage(err?.error?.message || putResp.status)}`);
    }
    const data = await putResp.json();
    return data.id;
  }
  const boundary = 'smartbill_boundary_' + Date.now();
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: fileName, parents: [fid] })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${jsonData}\r\n--${boundary}--`;
  const resp = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({} as DriveApiError));
    throw new Error(`Drive upload failed: ${redactTokenFromMessage(err?.error?.message || resp.status)}`);
  }
  const data = await resp.json();
  return data.id;
}

export async function pruneDriveBackups(): Promise<number> {
  const token = await ensureToken();
  const fid = await ensureBackupFolder();
  const files: Array<{ id: string; name: string; modifiedTime?: string }> = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const params = new URLSearchParams({
      q: `'${fid}' in parents and trashed=false and name contains '${BACKUP_PREFIX}'`,
      orderBy: 'modifiedTime desc',
      fields: 'files(id,name,modifiedTime,size)',
      pageSize: '100',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const resp = await fetch(
      `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!resp.ok) throw new Error('Failed to list backups for retention prune.');
    const data = await resp.json();
    if (Array.isArray(data.files)) files.push(...(data.files as Array<{ id: string; name: string; modifiedTime?: string }>));
    pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : undefined;
    pages++;
  } while (pageToken && pages < MAX_LIST_PAGES);
  const candidates = files
    .filter(f => f && typeof f.name === 'string' && f.name.startsWith(BACKUP_PREFIX) && f.name.endsWith('.json'))
    .map(f => ({
      id: f.id,
      name: f.name,
      lastModified: Date.parse(String(f.modifiedTime || '')) || 0,
    }));
  const keepNames = computeBackupRetentionKeep(candidates, DRIVE_BACKUP_RETENTION_COUNT);
  const excess = candidates.filter(f => !keepNames.has(f.name));
  let deleted = 0;
  for (const file of excess) {
    try {
      await deleteBackup(file.id);
      deleted++;
    } catch (e) {
      console.warn('[gdrive] retention prune: failed to delete old backup', file.name, e instanceof Error ? e.message : String(e));
    }
  }
  return deleted;
}

export async function listBackups(): Promise<Array<{ id: string; name: string; modifiedTime: string; size: string }>> {
  const token = await ensureToken();
  const fid = await ensureBackupFolder();
  const files: Array<{ id: string; name: string; modifiedTime: string; size: string }> = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const params = new URLSearchParams({
      q: `'${fid}' in parents and trashed=false`,
      orderBy: 'modifiedTime desc',
      fields: 'files(id,name,modifiedTime,size)',
      pageSize: '100',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const resp = await fetch(
      `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!resp.ok) throw new Error('Failed to list backups from Drive.');
    const data = await resp.json();
    if (Array.isArray(data.files)) files.push(...(data.files as Array<{ id: string; name: string; modifiedTime: string; size: string }>));
    pageToken = typeof data.nextPageToken === 'string' ? data.nextPageToken : undefined;
    pages++;
  } while (pageToken && pages < MAX_LIST_PAGES);
  return files;
}

export async function downloadFileById(fileId: string): Promise<string> {
  const token = await ensureToken();
  const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) throw new Error('Failed to download file from Drive.');
  const contentLength = parseInt(resp.headers.get('Content-Length') || '0', 10);
  if (contentLength > MAX_BACKUP_SIZE_BYTES) {
    throw new Error(`File too large (${contentLength} bytes). Maximum is ${MAX_BACKUP_SIZE_BYTES} bytes.`);
  }
  const text = await resp.text();
  const actualBytes = utf8ByteSize(text);
  if (actualBytes > MAX_BACKUP_SIZE_BYTES) {
    throw new Error(`File too large (${actualBytes} bytes). Maximum is ${MAX_BACKUP_SIZE_BYTES} bytes.`);
  }
  return text;
}

export async function downloadBackup(fileId: string): Promise<string> {
  return downloadFileById(fileId);
}

export interface DriveSyncFileMeta {
  id: string;
  name: string;
  version: string;
  modifiedTime: string;
  md5Checksum: string;
  size: string;
}

export async function getSyncFileMeta(): Promise<DriveSyncFileMeta | null> {
  const token = await ensureToken();
  const fid = await ensureBackupFolder();
  const escapedSyncName = SYNC_FILE_NAME.replace(/'/g, "\\'");
  const params = new URLSearchParams({
    q: `'${fid}' in parents and trashed=false and name='${escapedSyncName}'`,
    fields: 'files(id,name,version,modifiedTime,md5Checksum,size)',
    pageSize: '5',
  });
  const resp = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({} as DriveApiError));
    throw new Error(`Drive sync file search failed: ${redactTokenFromMessage(errBody?.error?.message || resp.status)}`);
  }
  const data = await resp.json();
  const file = Array.isArray(data.files) && data.files.length > 0 ? data.files[0] : null;
  if (!file || typeof file.id !== 'string') return null;
  return {
    id: file.id,
    name: typeof file.name === 'string' ? file.name : SYNC_FILE_NAME,
    version: String(file.version ?? ''),
    modifiedTime: typeof file.modifiedTime === 'string' ? file.modifiedTime : '',
    md5Checksum: typeof file.md5Checksum === 'string' ? file.md5Checksum : '',
    size: typeof file.size === 'string' ? file.size : '0',
  };
}

export async function uploadSyncFile(jsonData: string): Promise<DriveSyncFileMeta> {
  const token = await ensureToken();
  const fid = await ensureBackupFolder();
  const byteLength = new Blob([jsonData]).size;
  const existing = await getSyncFileMeta();
  if (existing) {
    if (byteLength > RESUMABLE_THRESHOLD_BYTES) {
      const sessionResp = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=resumable`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Upload-Content-Type': 'application/json',
            'X-Upload-Content-Length': String(byteLength),
          },
        },
      );
      if (!sessionResp.ok) {
        const err = await sessionResp.json().catch(() => ({} as DriveApiError));
        throw new Error(`Drive sync upload session failed: ${redactTokenFromMessage(err?.error?.message || String(sessionResp.status))}`);
      }
      const sessionUrl = sessionResp.headers.get('Location');
      if (!sessionUrl) throw new Error('Drive sync upload failed: no session URL returned.');
      const putResp = await fetch(sessionUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: jsonData,
      });
      if (!putResp.ok) {
        const err = await putResp.json().catch(() => ({} as DriveApiError));
        throw new Error(`Drive sync upload failed: ${redactTokenFromMessage(err?.error?.message || putResp.status)}`);
      }
      const data = await putResp.json();
      return {
        id: existing.id,
        name: SYNC_FILE_NAME,
        version: String(data.version ?? ''),
        modifiedTime: typeof data.modifiedTime === 'string' ? data.modifiedTime : '',
        md5Checksum: typeof data.md5Checksum === 'string' ? data.md5Checksum : '',
        size: String(data.size ?? byteLength),
      };
    }
    const patchResp = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=media&fields=id,version,modifiedTime,md5Checksum,size`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: jsonData,
      },
    );
    if (!patchResp.ok) {
      const err = await patchResp.json().catch(() => ({} as DriveApiError));
      throw new Error(`Drive sync upload failed: ${redactTokenFromMessage(err?.error?.message || patchResp.status)}`);
    }
    const data = await patchResp.json();
    return {
      id: existing.id,
      name: SYNC_FILE_NAME,
      version: String(data.version ?? ''),
      modifiedTime: typeof data.modifiedTime === 'string' ? data.modifiedTime : '',
      md5Checksum: typeof data.md5Checksum === 'string' ? data.md5Checksum : '',
      size: String(data.size ?? byteLength),
    };
  }
  if (byteLength > RESUMABLE_THRESHOLD_BYTES) {
    const sessionResp = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,version,modifiedTime,md5Checksum,size',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': 'application/json',
          'X-Upload-Content-Length': String(byteLength),
        },
        body: JSON.stringify({ name: SYNC_FILE_NAME, parents: [fid] }),
      },
    );
    if (!sessionResp.ok) {
      const err = await sessionResp.json().catch(() => ({} as DriveApiError));
      throw new Error(`Drive sync upload session failed: ${redactTokenFromMessage(err?.error?.message || String(sessionResp.status))}`);
    }
    const sessionUrl = sessionResp.headers.get('Location');
    if (!sessionUrl) throw new Error('Drive sync upload failed: no session URL returned.');
    const putResp = await fetch(sessionUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: jsonData,
    });
    if (!putResp.ok) {
      const err = await putResp.json().catch(() => ({} as DriveApiError));
      throw new Error(`Drive sync upload failed: ${redactTokenFromMessage(err?.error?.message || putResp.status)}`);
    }
    const data = await putResp.json();
    return {
      id: String(data.id ?? ''),
      name: SYNC_FILE_NAME,
      version: String(data.version ?? ''),
      modifiedTime: typeof data.modifiedTime === 'string' ? data.modifiedTime : '',
      md5Checksum: typeof data.md5Checksum === 'string' ? data.md5Checksum : '',
      size: String(data.size ?? byteLength),
    };
  }
  const boundary = 'smartbill_boundary_' + Date.now();
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: SYNC_FILE_NAME, parents: [fid] })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${jsonData}\r\n--${boundary}--`;
  const resp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,version,modifiedTime,md5Checksum,size',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
  );
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({} as DriveApiError));
    throw new Error(`Drive sync upload failed: ${redactTokenFromMessage(err?.error?.message || resp.status)}`);
  }
  const data = await resp.json();
  return {
    id: String(data.id ?? ''),
    name: SYNC_FILE_NAME,
    version: String(data.version ?? ''),
    modifiedTime: typeof data.modifiedTime === 'string' ? data.modifiedTime : '',
    md5Checksum: typeof data.md5Checksum === 'string' ? data.md5Checksum : '',
    size: String(data.size ?? byteLength),
  };
}

export async function deleteBackup(fileId: string): Promise<void> {
  const token = await ensureToken();
  const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok && resp.status !== 204) {
    throw new Error('Failed to delete backup from Drive.');
  }
}
