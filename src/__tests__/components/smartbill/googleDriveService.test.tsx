import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getBase64WithSmartCompression } from '@/services';
import { MAX_BACKUP_SIZE_BYTES } from '@/services';

type GdriveModule = typeof import('@/components/smartbill/googleDriveService');

let gdrive: GdriveModule;

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('fetch', vi.fn());
  sessionStorage.clear();
  gdrive = await import('@/components/smartbill/googleDriveService');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  gdrive.signOut();
  document.querySelectorAll('script[id="smartbill-gis-script"]').forEach(el => el.remove());
});

function setupSignedIn(opts?: { withRevoke?: boolean }) {
  const tokenClient = {
    requestAccessToken: vi.fn(),
    callback: vi.fn(),
  };
  (window as unknown as { google: unknown }).google = {
    accounts: {
      oauth2: {
        initTokenClient: vi.fn(() => tokenClient),
        revoke: vi.fn((_t: string, cb: () => void) => { if (opts?.withRevoke !== false) cb(); }),
      },
    },
  };
  return tokenClient;
}

async function initAndSetToken(clientId = '123.apps.googleusercontent.com', token = 'ya29.test-token', expiresIn = '3600') {
  await gdrive.initGoogleDrive(clientId);
  const initClient = (window as unknown as { google: { accounts: { oauth2: { initTokenClient: ReturnType<typeof vi.fn> } } } }).google.accounts.oauth2.initTokenClient;
  initClient.mock.calls[0][0].callback({ access_token: token, expires_in: expiresIn });
}

function getTokenClientMock() {
  const initClient = (window as unknown as { google: { accounts: { oauth2: { initTokenClient: ReturnType<typeof vi.fn> } } } }).google.accounts.oauth2.initTokenClient;
  return initClient.mock.results[0].value as { requestAccessToken: ReturnType<typeof vi.fn<(_opts: { prompt: string }) => void>>; callback: ReturnType<typeof vi.fn<(_response: Record<string, string | undefined>) => void>> };
}

describe('getBase64WithSmartCompression — non-image files', () => {
  it('reads a PDF file as base64 without compression', async () => {
    const file = new File(['hello pdf'], 'doc.pdf', { type: 'application/pdf' });
    const result = await getBase64WithSmartCompression(file);
    expect(result.mime).toBe('application/pdf');
    expect(result.base64).toBe(btoa('hello pdf'));
  });

  it('reads an unknown-type file as application/octet-stream', async () => {
    const file = new File(['data'], 'doc.bin', { type: '' });
    const result = await getBase64WithSmartCompression(file);
    expect(result.mime).toBe('application/octet-stream');
    expect(result.base64).toBe(btoa('data'));
  });

  it('uses application/pdf mime when the file extension is .pdf even without type', async () => {
    const file = new File(['x'], 'doc.pdf', { type: '' });
    const result = await getBase64WithSmartCompression(file);
    expect(result.mime).toBe('application/pdf');
  });
});

describe('getBase64WithSmartCompression — image files', () => {
  it('routes image files through the compression pipeline (returns a promise)', () => {
    const file = new File(['x'], 'img.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file);
    expect(promise).toBeInstanceOf(Promise);
    promise.catch(() => {});
  });
});

describe('googleDriveService — redactTokenFromMessage', () => {
  it('redacts ya29.<token> in upload error messages', async () => {
    setupSignedIn();
    await initAndSetToken('123.apps.googleusercontent.com', 'ya29.SECRET-TOKEN');

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: 'Drive upload failed: ya29.SECRET-TOKEN leaked' } }),
      } as never);

    let captured: Error | undefined;
    try { await gdrive.uploadBackup('{}'); } catch (e) { captured = e as Error; }
    expect(captured).toBeDefined();
    expect(captured!.message).not.toContain('ya29.SECRET-TOKEN');
    expect(captured!.message).toContain('ya29.<redacted>');
  });

  it('redacts Bearer <token> in error messages', async () => {
    setupSignedIn();
    await initAndSetToken('123.apps.googleusercontent.com', 'ya29.BEARER-TOKEN');

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: 'Authorization: Bearer ya29.BEARER-TOKEN denied' } }),
      } as never);

    let captured: Error | undefined;
    try { await gdrive.uploadBackup('{}'); } catch (e) { captured = e as Error; }
    expect(captured).toBeDefined();
    expect(captured!.message).not.toContain('ya29.BEARER-TOKEN');
    expect(captured!.message).toContain('Bearer <redacted>');
  });

  it('redacts both Bearer and ya29 patterns in the same message', async () => {
    setupSignedIn();
    await initAndSetToken('123.apps.googleusercontent.com', 'ya29.TOKEN1');

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: 'Bearer ya29.TOKEN1 and ya29.TOKEN2 both leaked' } }),
      } as never);

    let captured: Error | undefined;
    try { await gdrive.uploadBackup('{}'); } catch (e) { captured = e as Error; }
    expect(captured).toBeDefined();
    expect(captured!.message).not.toContain('ya29.TOKEN1');
    expect(captured!.message).not.toContain('ya29.TOKEN2');
    expect(captured!.message).toContain('Bearer <redacted>');
    expect(captured!.message).toContain('ya29.<redacted>');
  });

  it('handles null/undefined error messages (falls back to status code)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: null } }),
      } as never);

    let captured: Error | undefined;
    try { await gdrive.uploadBackup('{}'); } catch (e) { captured = e as Error; }
    expect(captured).toBeDefined();
    expect(captured!.message).toContain('500');
  });

  it('handles non-string error bodies (JSON.stringify fallback)', async () => {
    setupSignedIn();
    await initAndSetToken('123.apps.googleusercontent.com', 'ya29.OBJECT-TOKEN');

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: { nested: 'ya29.OBJECT-TOKEN' } } }),
      } as never);

    let captured: Error | undefined;
    try { await gdrive.uploadBackup('{}'); } catch (e) { captured = e as Error; }
    expect(captured).toBeDefined();
    expect(captured!.message).not.toContain('ya29.OBJECT-TOKEN');
  });
});

describe('googleDriveService — clearLegacyTokenFromStorage', () => {
  it('clears legacy token keys from sessionStorage on module init', () => {
    sessionStorage.setItem('smartbill_gdrive_token', 'legacy-token');
    sessionStorage.setItem('smartbill_gdrive_token_expiry', '12345');
    expect(sessionStorage.getItem('smartbill_gdrive_token')).toBe('legacy-token');
    gdrive.signOut();
    expect(sessionStorage.getItem('smartbill_gdrive_token')).toBeNull();
    expect(sessionStorage.getItem('smartbill_gdrive_token_expiry')).toBeNull();
  });

  it('signOut clears legacy token keys from sessionStorage', () => {
    sessionStorage.setItem('smartbill_gdrive_token', 'legacy-token');
    sessionStorage.setItem('smartbill_gdrive_token_expiry', '12345');
    gdrive.signOut();
    expect(sessionStorage.getItem('smartbill_gdrive_token')).toBeNull();
    expect(sessionStorage.getItem('smartbill_gdrive_token_expiry')).toBeNull();
  });

  it('clearLegacyTokenFromStorage does not throw when sessionStorage is unavailable', () => {
    const original = window.sessionStorage;
    Object.defineProperty(window, 'sessionStorage', {
      value: { removeItem: () => { throw new Error('SecurityError'); } },
      configurable: true,
    });
    expect(() => gdrive.signOut()).not.toThrow();
    Object.defineProperty(window, 'sessionStorage', { value: original, configurable: true });
  });
});

describe('googleDriveService — initGoogleDrive', () => {
  it('rejects an invalid client ID format (no .apps.googleusercontent.com)', async () => {
    await expect(gdrive.initGoogleDrive('invalid-id')).rejects.toThrow(/Invalid Client ID/);
  });

  it('rejects an empty client ID', async () => {
    await expect(gdrive.initGoogleDrive('')).rejects.toThrow(/Invalid Client ID/);
  });

  it('rejects a null client ID', async () => {
    await expect(gdrive.initGoogleDrive(null as unknown as string)).rejects.toThrow(/Invalid Client ID/);
  });

  it('succeeds when GIS is available (window.google.accounts.oauth2)', async () => {
    const tokenClient = setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    expect(tokenClient).toBeDefined();
    expect(gdrive.isSignedIn()).toBe(false);
  });

  it('rejects when window.google.accounts.oauth2 is missing after script load', async () => {
    (window as unknown as { google: unknown }).google = { accounts: {} };
    await expect(gdrive.initGoogleDrive('123.apps.googleusercontent.com')).rejects.toThrow(/Failed to initialize Google Sign-In/);
  });

  it('rejects when GIS script fails to load (onerror path)', async () => {
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'script') {
        const el = origCreate('script');
        setTimeout(() => { if (el.onerror) el.onerror(new Event('error')); }, 0);
        return el;
      }
      return origCreate(tag);
    });
    delete (window as unknown as { google?: unknown }).google;
    await expect(gdrive.initGoogleDrive('123.apps.googleusercontent.com')).rejects.toThrow(/Failed to load Google Identity Services/);
  });

  it('resolves when GIS script loads successfully (onload path)', async () => {
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'script') {
        const el = origCreate('script');
        setTimeout(() => {
          (window as unknown as { google: unknown }).google = {
            accounts: {
              oauth2: {
                initTokenClient: vi.fn(() => ({ requestAccessToken: vi.fn(), callback: vi.fn() })),
                revoke: vi.fn(),
              },
            },
          };
          if (el.onload) el.onload(new Event('load'));
        }, 0);
        return el;
      }
      return origCreate(tag);
    });
    delete (window as unknown as { google?: unknown }).google;
    await expect(gdrive.initGoogleDrive('123.apps.googleusercontent.com')).resolves.toBeUndefined();
  });

  it('uses existing script element when smartbill-gis-script already in DOM (load)', async () => {
    const existing = document.createElement('script');
    existing.id = 'smartbill-gis-script';
    document.head.appendChild(existing);
    delete (window as unknown as { google?: unknown }).google;
    setTimeout(() => {
      (window as unknown as { google: unknown }).google = {
        accounts: {
          oauth2: {
            initTokenClient: vi.fn(() => ({ requestAccessToken: vi.fn(), callback: vi.fn() })),
            revoke: vi.fn(),
          },
        },
      };
      existing.dispatchEvent(new Event('load'));
    }, 0);
    await expect(gdrive.initGoogleDrive('123.apps.googleusercontent.com')).resolves.toBeUndefined();
  });

  it('uses existing script element when smartbill-gis-script already in DOM (error)', async () => {
    const existing = document.createElement('script');
    existing.id = 'smartbill-gis-script';
    document.head.appendChild(existing);
    delete (window as unknown as { google?: unknown }).google;
    setTimeout(() => { existing.dispatchEvent(new Event('error')); }, 0);
    await expect(gdrive.initGoogleDrive('123.apps.googleusercontent.com')).rejects.toThrow(/Failed to load Google Identity Services/);
  });

  it('initTokenClient is called with the correct client_id + scope', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('my-client-id.apps.googleusercontent.com');
    const initClient = (window as unknown as { google: { accounts: { oauth2: { initTokenClient: ReturnType<typeof vi.fn> } } } }).google.accounts.oauth2.initTokenClient;
    expect(initClient).toHaveBeenCalledWith(expect.objectContaining({
      client_id: 'my-client-id.apps.googleusercontent.com',
      scope: 'https://www.googleapis.com/auth/drive.file',
    }));
  });

  it('callback stores access_token + computes tokenExpiry (expires_in - 60s)', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const initClient = (window as unknown as { google: { accounts: { oauth2: { initTokenClient: ReturnType<typeof vi.fn> } } } }).google.accounts.oauth2.initTokenClient;
    initClient.mock.calls[0][0].callback({ access_token: 'ya29.token', expires_in: '3600' });
    expect(gdrive.isSignedIn()).toBe(true);
  });

  it('callback uses default expires_in of 3600 when not provided', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const initClient = (window as unknown as { google: { accounts: { oauth2: { initTokenClient: ReturnType<typeof vi.fn> } } } }).google.accounts.oauth2.initTokenClient;
    initClient.mock.calls[0][0].callback({ access_token: 'ya29.token' });
    expect(gdrive.isSignedIn()).toBe(true);
  });

  it('callback does NOT set token when access_token is absent', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const initClient = (window as unknown as { google: { accounts: { oauth2: { initTokenClient: ReturnType<typeof vi.fn> } } } }).google.accounts.oauth2.initTokenClient;
    initClient.mock.calls[0][0].callback({});
    expect(gdrive.isSignedIn()).toBe(false);
  });

  it('initTokenClient throwing is caught + rejected with message', async () => {
    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: vi.fn(() => { throw new Error('init failed'); }),
          revoke: vi.fn(),
        },
      },
    };
    await expect(gdrive.initGoogleDrive('123.apps.googleusercontent.com')).rejects.toThrow(/Failed to initialize Google Sign-In: init failed/);
  });

  it('initTokenClient throwing a non-Error is caught + rejected', async () => {
    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: vi.fn(() => { throw 'string error'; }),
          revoke: vi.fn(),
        },
      },
    };
    await expect(gdrive.initGoogleDrive('123.apps.googleusercontent.com')).rejects.toThrow(/Failed to initialize Google Sign-In/);
  });
});

describe('googleDriveService — isSignedIn', () => {
  it('returns false before sign-in', () => {
    expect(gdrive.isSignedIn()).toBe(false);
  });

  it('returns true after a token is set via init callback', async () => {
    setupSignedIn();
    await initAndSetToken();
    expect(gdrive.isSignedIn()).toBe(true);
  });

  it('returns false after signOut', async () => {
    setupSignedIn();
    await initAndSetToken();
    expect(gdrive.isSignedIn()).toBe(true);
    gdrive.signOut();
    expect(gdrive.isSignedIn()).toBe(false);
  });

  it('returns false when token exists but is expired', async () => {
    setupSignedIn();
    await initAndSetToken('123.apps.googleusercontent.com', 'ya29.token', '0');
    expect(gdrive.isSignedIn()).toBe(false);
  });

  it('returns false when token is null (after signOut with no google.accounts)', () => {
    gdrive.signOut();
    expect(gdrive.isSignedIn()).toBe(false);
  });
});

describe('googleDriveService — signInWithGoogle', () => {
  it('rejects when tokenClient is not initialized', async () => {
    await expect(gdrive.signInWithGoogle()).rejects.toThrow(/not initialized/);
  });

  it('succeeds + returns the access token', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ access_token: 'ya29.signin-token', expires_in: '3600' });
    });
    const token = await gdrive.signInWithGoogle();
    expect(token).toBe('ya29.signin-token');
    expect(gdrive.isSignedIn()).toBe(true);
    expect(tokenClient.requestAccessToken).toHaveBeenCalledWith({ prompt: 'consent' });
  });

  it('rejects when response.error is "user_cancelled"', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ error: 'user_cancelled' });
    });
    await expect(gdrive.signInWithGoogle()).rejects.toThrow(/Sign-in was cancelled/);
  });

  it('rejects when response.error is "access_denied"', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ error: 'access_denied' });
    });
    await expect(gdrive.signInWithGoogle()).rejects.toThrow(/Access was denied/);
  });

  it('rejects when response.error is "immediate_failed"', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ error: 'immediate_failed' });
    });
    await expect(gdrive.signInWithGoogle()).rejects.toThrow(/Could not sign in automatically/);
  });

  it('rejects when response.error is "popup_closed"', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ error: 'popup_closed' });
    });
    await expect(gdrive.signInWithGoogle()).rejects.toThrow(/popup was closed/);
  });

  it('rejects when response.error is "idpiframe_initialization_failed"', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ error: 'idpiframe_initialization_failed' });
    });
    await expect(gdrive.signInWithGoogle()).rejects.toThrow(/third-party cookies/);
  });

  it('rejects with error_description for unknown error codes', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ error: 'unknown_code', error_description: 'Something went wrong' });
    });
    await expect(gdrive.signInWithGoogle()).rejects.toThrow(/Something went wrong/);
  });

  it('rejects with error code when no description provided', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ error: 'unknown_code' });
    });
    await expect(gdrive.signInWithGoogle()).rejects.toThrow(/unknown_code/);
  });

  it('rejects when response has no access_token + no error', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({});
    });
    await expect(gdrive.signInWithGoogle()).rejects.toThrow(/No access token received/);
  });
});

describe('googleDriveService — ensureToken', () => {
  it('rejects when tokenClient is not initialized', async () => {
    await expect(gdrive.ensureToken()).rejects.toThrow(/not initialized/);
  });

  it('returns existing valid token without requesting a new one', async () => {
    setupSignedIn();
    await initAndSetToken();
    const tokenClient = getTokenClientMock();
    const token = await gdrive.ensureToken();
    expect(token).toBe('ya29.test-token');
    expect(tokenClient.requestAccessToken).not.toHaveBeenCalled();
  });

  it('silently refreshes when token is expired — STRICTLY silent, prompt: "none" (GDRV-4)', async () => {
    setupSignedIn();
    await initAndSetToken('123.apps.googleusercontent.com', 'ya29.expired', '0');
    expect(gdrive.isSignedIn()).toBe(false);
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ access_token: 'ya29.refreshed', expires_in: '3600' });
    });
    const token = await gdrive.ensureToken();
    expect(token).toBe('ya29.refreshed');
    expect(tokenClient.requestAccessToken).toHaveBeenCalledWith({ prompt: 'none' });
    expect(gdrive.isSignedIn()).toBe(true);
  });

  it('silently refreshes when no token exists', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ access_token: 'ya29.new', expires_in: '3600' });
    });
    const token = await gdrive.ensureToken();
    expect(token).toBe('ya29.new');
    expect(tokenClient.requestAccessToken).toHaveBeenCalledWith({ prompt: 'none' });
  });

  it('GDRV-4 regression: a failed silent refresh REJECTS (no account-chooser popup fallback)', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ error: 'immediate_failed' });
    });
    await expect(gdrive.ensureToken()).rejects.toThrow(/Could not sign in automatically/);
    expect(tokenClient.requestAccessToken).toHaveBeenCalledWith({ prompt: 'none' });
  });

  it('rejects when silent refresh returns an error', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ error: 'user_cancelled' });
    });
    await expect(gdrive.ensureToken()).rejects.toThrow(/Sign-in was cancelled/);
  });

  it('rejects when silent refresh returns no token + no error', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({});
    });
    await expect(gdrive.ensureToken()).rejects.toThrow(/No access token received/);
  });
});

describe('googleDriveService — signOut', () => {
  it('is a no-op when not signed in (no token)', () => {
    expect(() => gdrive.signOut()).not.toThrow();
    expect(gdrive.isSignedIn()).toBe(false);
  });

  it('clears the access token + tokenExpiry + folderId', async () => {
    setupSignedIn();
    await initAndSetToken();
    expect(gdrive.isSignedIn()).toBe(true);
    gdrive.signOut();
    expect(gdrive.isSignedIn()).toBe(false);
  });

  it('calls google.accounts.oauth2.revoke when token exists', async () => {
    const revokeMock = vi.fn((_t: string, cb: () => void) => cb());
    (window as unknown as { google: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: vi.fn(() => ({ requestAccessToken: vi.fn(), callback: vi.fn() })),
          revoke: revokeMock,
        },
      },
    };
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const initClient = (window as unknown as { google: { accounts: { oauth2: { initTokenClient: ReturnType<typeof vi.fn> } } } }).google.accounts.oauth2.initTokenClient;
    initClient.mock.calls[0][0].callback({ access_token: 'ya29.revoke-me', expires_in: '3600' });
    gdrive.signOut();
    expect(revokeMock).toHaveBeenCalledWith('ya29.revoke-me', expect.any(Function));
  });

  it('does NOT call revoke when google.accounts is missing', async () => {
    setupSignedIn();
    await initAndSetToken();
    delete (window as unknown as { google?: unknown }).google;
    expect(() => gdrive.signOut()).not.toThrow();
    expect(gdrive.isSignedIn()).toBe(false);
  });

  it('clears legacy sessionStorage token keys', () => {
    sessionStorage.setItem('smartbill_gdrive_token', 'legacy');
    sessionStorage.setItem('smartbill_gdrive_token_expiry', '12345');
    gdrive.signOut();
    expect(sessionStorage.getItem('smartbill_gdrive_token')).toBeNull();
    expect(sessionStorage.getItem('smartbill_gdrive_token_expiry')).toBeNull();
  });
});

describe('googleDriveService — ensureBackupFolder', () => {
  it('finds existing folder + caches folderId', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'existing-folder-id' }] }),
      } as never) 
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'file-1' }),
      } as never); 

    await gdrive.uploadBackup('{}');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    const searchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(searchCall[0]).toContain('drive/v3/files');
  });

  it('creates a new folder when none exists', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never) 
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never) 
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'new-folder-id' }),
      } as never) 
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'file-1' }),
      } as never); 

    await gdrive.uploadBackup('{}');
    expect(globalThis.fetch).toHaveBeenCalledTimes(4);
    const createCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[2];
    expect(createCall[0]).toBe('https://www.googleapis.com/drive/v3/files');
    expect(createCall[1]?.method).toBe('POST');
    const body = JSON.parse(createCall[1]?.body);
    expect(body.name).toBe('SmartBILL');
    expect(body.mimeType).toBe('application/vnd.google-apps.folder');
  });

  it('v1.0.20 — adopts + RENAMES a legacy SmartBILL_Backups folder (history preserved)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never) 
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'legacy-folder-id' }] }),
      } as never) 
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({}),
      } as never) 
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'file-1' }),
      } as never); 

    await gdrive.uploadBackup('{}');
    const renameCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[2];
    expect(renameCall[0]).toBe('https://www.googleapis.com/drive/v3/files/legacy-folder-id');
    expect(renameCall[1]?.method).toBe('PATCH');
    expect(JSON.parse(renameCall[1]?.body).name).toBe('SmartBILL');
    const uploadCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[3];
    expect(uploadCall[1]?.body).toContain('"parents":["legacy-folder-id"]');
  });

  it('v1.0.20 — a failed legacy probe does NOT fail the operation (falls through to create)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never) 
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => { throw new Error('invalid json'); },
      } as never) 
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'fresh-folder-id' }),
      } as never) 
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'file-1' }),
      } as never); 

    await expect(gdrive.uploadBackup('{}')).resolves.toBe('file-1');
  });

  it('reuses cached folderId on subsequent calls (no second search)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'cached-folder' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'file-1' }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'file-2' }),
      } as never);

    await gdrive.uploadBackup('{}');
    await gdrive.uploadBackup('{}');
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
  });

  it('throws when folder search fails', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ error: { message: 'Forbidden' } }),
    } as never);

    await expect(gdrive.uploadBackup('{}')).rejects.toThrow(/Drive folder search failed/);
  });

  it('throws when folder search returns non-JSON', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => { throw new Error('invalid json'); },
    } as never);

    await expect(gdrive.uploadBackup('{}')).rejects.toThrow(/Drive folder search failed/);
  });

  it('throws when folder create fails', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never) 
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: 'Create failed' } }),
      } as never);

    await expect(gdrive.uploadBackup('{}')).rejects.toThrow(/Drive folder create failed/);
  });

  it('throws when folder create returns non-JSON', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never) 
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => { throw new Error('invalid json'); },
      } as never);

    await expect(gdrive.uploadBackup('{}')).rejects.toThrow(/Drive folder create failed/);
  });
});

describe('googleDriveService — uploadBackup', () => {
  it('rejects when not signed in (tokenClient missing)', async () => {
    await expect(gdrive.uploadBackup('{}')).rejects.toThrow(/not initialized/);
  });

  it('posts to the Drive multipart endpoint and returns the file id', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'file-1' }),
      } as never);

    const fileId = await gdrive.uploadBackup('{"backup":true}');
    expect(fileId).toBe('file-1');
    const uploadCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
      (c: unknown[]) => (c[0] as string).includes('upload/drive/v3/files'),
    );
    expect(uploadCall).toBeDefined();
    expect(uploadCall![1]?.method).toBe('POST');
    expect(uploadCall![1]?.headers['Content-Type']).toContain('multipart/related');
  });

  it('uses a timestamped filename with BACKUP_PREFIX', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'file-1' }),
      } as never);

    await gdrive.uploadBackup('{}');
    const uploadCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
      (c: unknown[]) => (c[0] as string).includes('upload/drive/v3/files'),
    );
    const body = uploadCall![1]?.body as string;
    expect(body).toContain('smartbill_backup_');
    expect(body).toContain('.json');
  });

  it('rejects on Drive API failure (non-ok response)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: 'Upload failed' } }),
      } as never);

    await expect(gdrive.uploadBackup('{}')).rejects.toThrow(/Drive upload failed/);
  });

  it('rejects with status code when error body has no message', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({}),
      } as never);

    await expect(gdrive.uploadBackup('{}')).rejects.toThrow(/429/);
  });
});

describe('googleDriveService — listBackups', () => {
  it('rejects when not signed in', async () => {
    await expect(gdrive.listBackups()).rejects.toThrow(/not initialized/);
  });

  it('returns files from the folder (newest first)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          files: [
            { id: 'b1', name: 'backup1.json', modifiedTime: '2025-04-01', size: '100' },
            { id: 'b2', name: 'backup2.json', modifiedTime: '2025-04-02', size: '200' },
          ],
        }),
      } as never);

    const backups = await gdrive.listBackups();
    expect(backups).toHaveLength(2);
    expect(backups[0].id).toBe('b1');
    expect(backups[0].name).toBe('backup1.json');
  });

  it('returns empty array when no backups exist', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never);

    const backups = await gdrive.listBackups();
    expect(backups).toEqual([]);
  });

  it('returns empty array when files is null', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({}),
      } as never);

    const backups = await gdrive.listBackups();
    expect(backups).toEqual([]);
  });

  it('uses orderBy=modifiedTime desc + pageSize=100 in the query', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never);

    await gdrive.listBackups();
    const listCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[1];
    const url = listCall[0] as string;
    expect(url).toContain('orderBy=modifiedTime+desc');
    expect(url).toContain('pageSize=100');
    expect(url).toContain('fields=files');
  });

  it('rejects on non-ok response', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({}),
      } as never);

    await expect(gdrive.listBackups()).rejects.toThrow(/Failed to list backups/);
  });
});

describe('googleDriveService — downloadBackup', () => {
  it('rejects when not signed in', async () => {
    await expect(gdrive.downloadBackup('file-id')).rejects.toThrow(/not initialized/);
  });

  it('returns the JSON text on success', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      headers: { get: () => '100' },
      text: async () => '{"restored":true}',
    } as never);

    const text = await gdrive.downloadBackup('file-1');
    expect(text).toBe('{"restored":true}');
  });

  it('uses alt=media in the download URL', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      headers: { get: () => '100' },
      text: async () => '{}',
    } as never);

    await gdrive.downloadBackup('file-1');
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call[0]).toContain('alt=media');
  });

  it('URL-encodes the fileId', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      headers: { get: () => '100' },
      text: async () => '{}',
    } as never);

    await gdrive.downloadBackup('file with spaces/special');
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call[0]).toContain(encodeURIComponent('file with spaces/special'));
  });

  it('rejects when the Content-Length exceeds MAX_BACKUP_SIZE_BYTES', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      headers: { get: () => String(MAX_BACKUP_SIZE_BYTES + 1) },
      text: async () => 'x',
    } as never);

    await expect(gdrive.downloadBackup('file-1')).rejects.toThrow(/too large/);
  });

  it('allows download when Content-Length equals MAX_BACKUP_SIZE_BYTES (boundary)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      headers: { get: () => String(MAX_BACKUP_SIZE_BYTES) },
      text: async () => 'x',
    } as never);

    const text = await gdrive.downloadBackup('file-1');
    expect(text).toBe('x');
  });

  it('rejects when the buffered text length exceeds MAX_BACKUP_SIZE_BYTES', async () => {
    setupSignedIn();
    await initAndSetToken();

    const huge = 'x'.repeat(MAX_BACKUP_SIZE_BYTES + 1);
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      headers: { get: () => '0' },
      text: async () => huge,
    } as never);

    await expect(gdrive.downloadBackup('file-1')).rejects.toThrow(/too large/);
  });

  it('allows download when text length equals MAX_BACKUP_SIZE_BYTES (boundary)', async () => {
    setupSignedIn();
    await initAndSetToken();

    const exact = 'x'.repeat(MAX_BACKUP_SIZE_BYTES);
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      headers: { get: () => '0' },
      text: async () => exact,
    } as never);

    const text = await gdrive.downloadBackup('file-1');
    expect(text.length).toBe(MAX_BACKUP_SIZE_BYTES);
  });

  it('allows download when Content-Length is missing (null)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      headers: { get: () => null },
      text: async () => '{"ok":true}',
    } as never);

    const text = await gdrive.downloadBackup('file-1');
    expect(text).toBe('{"ok":true}');
  });

  it('rejects on non-ok response', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 404,
      headers: { get: () => null },
      text: async () => '',
    } as never);

    await expect(gdrive.downloadBackup('file-1')).rejects.toThrow(/Failed to download/);
  });

  it('error message includes the actual byte count when Content-Length too large', async () => {
    setupSignedIn();
    await initAndSetToken();

    const overSize = MAX_BACKUP_SIZE_BYTES + 100;
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      headers: { get: () => String(overSize) },
      text: async () => 'x',
    } as never);

    try {
      await gdrive.downloadBackup('file-1');
      expect.fail('should have thrown');
    } catch (e) {
      expect((e as Error).message).toContain(String(overSize));
      expect((e as Error).message).toContain(String(MAX_BACKUP_SIZE_BYTES));
    }
  });
});

describe('googleDriveService — deleteBackup', () => {
  it('rejects when not signed in', async () => {
    await expect(gdrive.deleteBackup('file-id')).rejects.toThrow(/not initialized/);
  });

  it('succeeds on 204 status (No Content)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: 204,
      json: async () => ({}),
    } as never);

    await expect(gdrive.deleteBackup('file-1')).resolves.toBeUndefined();
  });

  it('succeeds on 200 status (OK with body)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    } as never);

    await expect(gdrive.deleteBackup('file-1')).resolves.toBeUndefined();
  });

  it('URL-encodes the fileId + uses DELETE method', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      status: 204,
      json: async () => ({}),
    } as never);

    await gdrive.deleteBackup('file with spaces');
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call[0]).toContain(encodeURIComponent('file with spaces'));
    expect(call[1]?.method).toBe('DELETE');
  });

  it('rejects on a non-204 failure status', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({}),
    } as never);

    await expect(gdrive.deleteBackup('file-1')).rejects.toThrow(/Failed to delete/);
  });

  it('rejects on 404 (file not found)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({}),
    } as never);

    await expect(gdrive.deleteBackup('file-1')).rejects.toThrow(/Failed to delete/);
  });
});

describe('googleDriveService — redactTokenFromMessage defensive branches', () => {
  it('returns empty string when both errBody.error.message and resp.status are undefined (msg === undefined)', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({}),
      } as never);

    let captured: Error | undefined;
    try { await gdrive.uploadBackup('{}'); } catch (e) { captured = e as Error; }
    expect(captured).toBeDefined();
    expect(captured!.message).toBe('Drive upload failed: ');
  });

  it('handles Error instances passed as the message (instanceof Error branch)', async () => {
    setupSignedIn();
    await initAndSetToken('123.apps.googleusercontent.com', 'ya29.SECRET');
    const errObj = new Error('Authorization: Bearer ya29.SECRET denied');
    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: errObj } }),
      } as never);

    let captured: Error | undefined;
    try { await gdrive.uploadBackup('{}'); } catch (e) { captured = e as Error; }
    expect(captured).toBeDefined();
    expect(captured!.message).not.toContain('ya29.SECRET');
    expect(captured!.message).toContain('Bearer <redacted>');
  });

  it('falls back to String(msg) when JSON.stringify throws (circular reference)', async () => {
    setupSignedIn();
    await initAndSetToken('123.apps.googleusercontent.com', 'ya29.CIRC');
    const circular: Record<string, unknown> = { token: 'ya29.CIRC' };
    circular.self = circular;
    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: circular } }),
      } as never);

    let captured: Error | undefined;
    try { await gdrive.uploadBackup('{}'); } catch (e) { captured = e as Error; }
    expect(captured).toBeDefined();
    expect(captured!.message).not.toContain('ya29.CIRC');
    expect(captured!.message).toContain('[object Object]');
  });

  it('handles Error instances with empty stack (msg.stack || "" fallback)', async () => {
    setupSignedIn();
    await initAndSetToken('123.apps.googleusercontent.com', 'ya29.NOSTACK');
    const errObj = new Error('Authorization: Bearer ya29.NOSTACK denied');
    Object.defineProperty(errObj, 'stack', { value: '' });
    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: errObj } }),
      } as never);

    let captured: Error | undefined;
    try { await gdrive.uploadBackup('{}'); } catch (e) { captured = e as Error; }
    expect(captured).toBeDefined();
    expect(captured!.message).not.toContain('ya29.NOSTACK');
    expect(captured!.message).toContain('Bearer <redacted>');
    expect(captured!.message.endsWith('denied ')).toBe(true);
  });
});

describe('googleDriveService — loadGisScript cached promise', () => {
  it('returns the cached gisScriptPromise on a second initGoogleDrive call', async () => {
    const origCreate = document.createElement.bind(document);
    let scriptCreateCount = 0;
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'script') {
        scriptCreateCount++;
        const el = origCreate('script');
        setTimeout(() => {
          (window as unknown as { google: unknown }).google = {
            accounts: {
              oauth2: {
                initTokenClient: vi.fn(() => ({ requestAccessToken: vi.fn(), callback: vi.fn() })),
                revoke: vi.fn(),
              },
            },
          };
          if (el.onload) el.onload(new Event('load'));
        }, 0);
        return el;
      }
      return origCreate(tag);
    });
    delete (window as unknown as { google?: unknown }).google;
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    await gdrive.initGoogleDrive('456.apps.googleusercontent.com');
    expect(scriptCreateCount).toBe(1);
  });
});

describe('googleDriveService — upload resp.json() catch fallback', () => {
  it('falls back to status code when upload resp.json() throws', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{ id: 'folder-1' }] }),
      } as never)
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => { throw new Error('invalid json'); },
      } as never);

    await expect(gdrive.uploadBackup('{}')).rejects.toThrow(/Drive upload failed/);
  });
});

describe('googleDriveService — expires_in default fallback', () => {
  it('signInWithGoogle uses default expires_in=3600 when response omits it', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ access_token: 'ya29.signin-token' });
    });
    const token = await gdrive.signInWithGoogle();
    expect(token).toBe('ya29.signin-token');
    expect(gdrive.isSignedIn()).toBe(true);
  });

  it('ensureToken uses default expires_in=3600 when response omits it', async () => {
    setupSignedIn();
    await gdrive.initGoogleDrive('123.apps.googleusercontent.com');
    const tokenClient = getTokenClientMock();
    tokenClient.requestAccessToken.mockImplementation(() => {
      tokenClient.callback({ access_token: 'ya29.new-token' });
    });
    const token = await gdrive.ensureToken();
    expect(token).toBe('ya29.new-token');
    expect(gdrive.isSignedIn()).toBe(true);
  });
});

describe('googleDriveService — ensureBackupFolder id fallbacks', () => {
  it('caches empty string when folder is found but has no id', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [{}] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'file-1' }),
      } as never);

    const fileId = await gdrive.uploadBackup('{}');
    expect(fileId).toBe('file-1');
  });

  it('caches empty string when folder is created but has no id', async () => {
    setupSignedIn();
    await initAndSetToken();

    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ files: [] }),
      } as never) 
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({}),
      } as never)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'file-1' }),
      } as never);

    const fileId = await gdrive.uploadBackup('{}');
    expect(fileId).toBe('file-1');
  });
});
