import { describe, it, expect, vi } from 'vitest';
import { saveAutoBackup, computeBackupRetentionKeep, type BackupDirHandle } from '@/services/backup';
import { sha256 } from '@/services/crypto';
import type { Company, Invoice } from '@/types';

interface FakeWorkerCtor {
  new (_url: URL): FakeWorker;
}
interface FakeWorker {
  onmessage: ((_e: MessageEvent) => void) | null;
  onerror: ((_e: ErrorEvent) => void) | null;
  postMessage: (_msg: unknown) => void;
  terminate: () => void;
  __emitMessage: (_data: unknown) => void;
  __emitError: (_err: Error) => void;
  __postedMessages: unknown[];
}

let fakeWorkerInstance: FakeWorker | null = null;

function installFakeWorker(): void {
  const FakeWorker: FakeWorkerCtor = class implements FakeWorker {
    onmessage: ((_e: MessageEvent) => void) | null = null;
    onerror: ((_e: ErrorEvent) => void) | null = null;
    __postedMessages: unknown[] = [];
    constructor(_url: URL) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      fakeWorkerInstance = this;
    }
    postMessage(msg: unknown): void {
      this.__postedMessages.push(msg);
    }
    terminate(): void {  }
    __emitMessage(data: unknown): void {
      if (this.onmessage) this.onmessage({ data } as MessageEvent);
    }
    __emitError(err: Error): void {
      if (this.onerror) this.onerror({ message: err.message, error: err } as unknown as ErrorEvent);
    }
  };
  Object.defineProperty(globalThis, 'Worker', { value: FakeWorker, configurable: true, writable: true });
}

function removeFakeWorker(): void {
  Object.defineProperty(globalThis, 'Worker', { value: undefined, configurable: true, writable: true });
  fakeWorkerInstance = null;
}

function makeFileHandleLike(overrides: {
  size?: number;
  headText?: string;
  writeImpl?: (_data: string) => void;
  createWritableThrow?: Error;
  getFileThrow?: Error;
} = {}) {
  let written = '';
  return {
    createWritable: vi.fn(async () => ({
      write: vi.fn(async (data: string) => {
        if (overrides.createWritableThrow) throw overrides.createWritableThrow;
        if (overrides.writeImpl) overrides.writeImpl(data);
        written = data;
      }),
      close: vi.fn(async () => {}),
    })),
    getFile: vi.fn(async () => {
      if (overrides.getFileThrow) throw overrides.getFileThrow;
      return {
        size: overrides.size ?? 100,
        text: async () => overrides.headText ?? '{"checksum":',
        slice: () => ({
          text: async () => overrides.headText ?? '{"checksum":',
        }),
      };
    }),
    _written: () => written,
  };
}

function makeHandle(overrides: Partial<BackupDirHandle> = {}): BackupDirHandle & {
  _entries: { kind: string; name: string; lastModified: number; getFile?: () => Promise<{ lastModified: number }> }[];
  _getFileHandleImpl: ReturnType<typeof vi.fn>;
} {
  const entries: { kind: string; name: string; lastModified: number; getFile?: () => Promise<{ lastModified: number }> }[] = [];
   
  const handle: any = {
    name: 'SmartBill_Auto_Backups',
    queryPermission: vi.fn(async () => 'granted'),
    requestPermission: vi.fn(async () => 'granted'),
    getDirectoryHandle: vi.fn(async () => makeHandle({ name: 'SmartBill_Auto_Backups' })),
    values: async function* () {
      for (const e of entries) yield e;
    },
    removeEntry: vi.fn(async () => {}),
    getFileHandle: vi.fn(async (_name: string, _opts?: { create?: boolean }) => makeFileHandleLike()),
    _entries: entries,
    _getFileHandleImpl: undefined,
    ...overrides,
  };
   
  handle.getFileHandle = vi.fn(async (name: string, _opts?: any) => {
     
    const impl = (handle as any)._getFileHandleImpl;
    if (impl) return impl(name);
    return makeFileHandleLike();
  });
  return handle as BackupDirHandle & { _entries: { kind: string; name: string; lastModified: number; getFile?: () => Promise<{ lastModified: number }> }[]; _getFileHandleImpl: ReturnType<typeof vi.fn> };
}

function pushExistingFile(
  handle: { _entries: { kind: string; name: string; lastModified: number; getFile?: () => Promise<{ lastModified: number }> }[] },
  name: string,
  lastModified: number,
): void {
  handle._entries.push({
    kind: 'file',
    name,
    lastModified,
    getFile: async () => ({ lastModified }),
  });
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1',
    name: 'Test Co',
    gstNo: '',
    panNo: '',
    udyogAadhaar: '',
    address: '',
    bankDetails: '',
    defaultNotes: '',
    terms: '',
    logo: null,
    ledger: [],
    parties: [],
    products: [],
    templates: [],
    ...overrides,
  };
}

describe('saveAutoBackup — suspicious-name guard', () => {
  it('no-ops when backupDirHandle is null', async () => {
    await expect(saveAutoBackup(null, {})).resolves.toBeUndefined();
  });

  it('throws for suspicious folder name (attacker)', async () => {
    const handle = makeHandle({ name: 'attacker-folder' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
  });

  it('throws for suspicious folder name (malicious)', async () => {
    const handle = makeHandle({ name: 'malicious-folder' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
  });

  it('throws for .cache folder name', async () => {
    const handle = makeHandle({ name: '.cache' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
  });

  it('throws for .tmp folder name', async () => {
    const handle = makeHandle({ name: '.tmp' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
  });

  it('throws for "temp" folder name', async () => {
    const handle = makeHandle({ name: 'temp' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
  });

  it('throws for folder name starting with .cache (regex test)', async () => {
    const handle = makeHandle({ name: '.cache-backup' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('suspicious');
  });

  it('throws for folder name starting with .tmp (regex test)', async () => {
    const handle = makeHandle({ name: '.tmp-files' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
  });

  it('throws for "Temp" (case-insensitive)', async () => {
    const handle = makeHandle({ name: 'Temp' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
  });

  it('allows folder name not in suspicious list (e.g. "Documents")', async () => {
    const handle = makeHandle({ name: 'Documents' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalled();
  });

  it('allows folder name "SmartBill Backups" (with space)', async () => {
    const handle = makeHandle({ name: 'SmartBill Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalled();
  });

  it('allows folder name "SmartBill_Backup"', async () => {
    const handle = makeHandle({ name: 'SmartBill_Backup' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalled();
  });
});

describe('saveAutoBackup — permission flows', () => {
  it('accepts SmartBill_Auto_Backups folder name', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, { c1: makeCompany() }); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalled();
  });

  it('requests permission when not granted (prompt → granted)', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'prompt'),
      requestPermission: vi.fn(async () => 'granted'),
    });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, { c1: makeCompany() }); } catch {  }
    expect(handle.requestPermission).toHaveBeenCalled();
  });

  it('requests permission when queryPermission returns "denied" (still requests)', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'denied'),
      requestPermission: vi.fn(async () => 'granted'),
    });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, { c1: makeCompany() }); } catch {  }
    expect(handle.requestPermission).toHaveBeenCalled();
  });

  it('no-ops when permission is denied after request', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'denied'),
      requestPermission: vi.fn(async () => 'denied'),
    });
    await saveAutoBackup(handle, {});
    expect(handle.getDirectoryHandle).not.toHaveBeenCalled();
  });

  it('no-ops when permission is denied after "prompt"', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'prompt'),
      requestPermission: vi.fn(async () => 'denied'),
    });
    await saveAutoBackup(handle, {});
    expect(handle.getDirectoryHandle).not.toHaveBeenCalled();
  });

  it('skips permission request when already granted', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'granted'),
      requestPermission: vi.fn(async () => 'granted'),
    });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalled();
    expect(handle.requestPermission).not.toHaveBeenCalled();
  });
});

describe('saveAutoBackup — filename generation + writes', () => {
  it('writes file with .json extension when no passphrase', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike();
    });
    await saveAutoBackup(handle, { c1: makeCompany() });
    expect(capturedFilename).toMatch(/^backup_\d{4}-\d{2}-\d{2}T[\w-]+\.json$/);
  });

  it('writes file with .enc extension when passphrase is provided', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike();
    });
    await saveAutoBackup(handle, { c1: makeCompany() }, 'password123');
    expect(capturedFilename).toMatch(/^backup_\d{4}-\d{2}-\d{2}T[\w-]+\.enc$/);
  });

  it('filename includes ISO timestamp with : and . replaced by -', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike();
    });
    await saveAutoBackup(handle, {});
    const ts = capturedFilename.slice('backup_'.length).split('-').slice(0, 6).join('-');
    expect(ts).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}/);
  });

  it('filename includes random suffix (6 chars after timestamp)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    const filenames: string[] = [];
    handle.getFileHandle = vi.fn(async (name: string) => {
      filenames.push(name);
      return makeFileHandleLike();
    });
    await saveAutoBackup(handle, {});
    await saveAutoBackup(handle, {});
    const unique = new Set(filenames);
    expect(unique.size).toBe(2);
  });

  it('writes backup data via createWritable + write + close', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    const fileHandle = makeFileHandleLike();
    handle.getFileHandle = vi.fn(async () => fileHandle);
    await saveAutoBackup(handle, { c1: makeCompany() });
    expect(fileHandle.createWritable).toHaveBeenCalled();
  });

  it('writes encrypted data when passphrase is provided', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    const fileHandle = makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
      headText: 'SMBL2', 
    });
    handle.getFileHandle = vi.fn(async () => fileHandle);
    await saveAutoBackup(handle, { c1: makeCompany() }, 'password12345');
    expect(writtenData.startsWith('{"checksum":')).toBe(false);
    expect(writtenData.length).toBeGreaterThan(0);
  });

  it('writes unencrypted data starting with `{"checksum":`', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    const fileHandle = makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
    });
    handle.getFileHandle = vi.fn(async () => fileHandle);
    await saveAutoBackup(handle, { c1: makeCompany() });
    expect(writtenData.startsWith('{"checksum":')).toBe(true);
  });
});

describe('saveAutoBackup — old-backup cleanup', () => {
  it('removes old backups beyond the newest 10 (v1.0.42 item 4.3: keep-newest-10 + daily anchors)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    const baseTime = 1000000;
    for (let i = 0; i < 12; i++) {
      pushExistingFile(handle, `backup-old-${i}.json`, baseTime + i * 1000);
    }
    await saveAutoBackup(handle, {});
    expect(handle.removeEntry).toHaveBeenCalled();
    const removedNames = (handle.removeEntry as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c: unknown[]) => c[0]);
    expect(removedNames).toContain('backup-old-0.json');
    expect(removedNames).toContain('backup-old-1.json');
    expect(removedNames).not.toContain('backup-old-2.json');
  });

  it('does NOT remove old backups when count < 10', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    for (let i = 0; i < 5; i++) {
      pushExistingFile(handle, `backup-old-${i}.json`, 1000000 + i);
    }
    await saveAutoBackup(handle, {});
    expect(handle.removeEntry).not.toHaveBeenCalled();
  });

  it('removes oldest backups by lastModified ascending', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    pushExistingFile(handle, 'backup-D.json', 4000);
    pushExistingFile(handle, 'backup-B.json', 2000);
    pushExistingFile(handle, 'backup-C.json', 3000);
    pushExistingFile(handle, 'backup-A.json', 1000);
    for (let i = 0; i < 7; i++) {
      pushExistingFile(handle, `backup-X${i}.json`, 5000 + i);
    }
    await saveAutoBackup(handle, {});
    const removedNames = (handle.removeEntry as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c: unknown[]) => c[0]);
    expect(removedNames[0]).toBe('backup-A.json');
  });

  it('skips directory entries during enumeration', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    handle._entries.push({ kind: 'directory', name: 'subdir', lastModified: 1000 });
    pushExistingFile(handle, 'backup.json', 2000);
    await saveAutoBackup(handle, {});
    expect(handle.removeEntry).not.toHaveBeenCalled();
  });

  it('catches removeEntry failures (does not throw)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    handle.removeEntry = vi.fn(async (name: string) => {
      if (name === 'backup-old-0.json') throw new Error('Permission denied');
    });
    for (let i = 0; i < 12; i++) {
      pushExistingFile(handle, `backup-old-${i}.json`, 1000000 + i * 1000);
    }
    await expect(saveAutoBackup(handle, {})).resolves.toBeUndefined();
  });
});

describe('saveAutoBackup — deletion queue advances only on success [REMEDIATION P2.9]', () => {
  function makeStatefulHandle(locked: string[]) {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let clock = 5000;
    handle.getFileHandle = vi.fn(async (name: string) => {
      if (!handle._entries.some(e => e.name === name)) {
        clock += 1;
        handle._entries.push({ kind: 'file', name, lastModified: clock, getFile: async () => ({ lastModified: clock }) });
      }
      return makeFileHandleLike();
    });
    handle.removeEntry = vi.fn(async (name: string) => {
      if (locked.includes(name)) throw new Error('Permission denied');
      const idx = handle._entries.findIndex(e => e.name === name);
      if (idx >= 0) handle._entries.splice(idx, 1);
    });
    return handle;
  }
  const removeCalls = (handle: ReturnType<typeof makeStatefulHandle>) =>
    (handle.removeEntry as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c: unknown[]) => c[0] as string);

  it('failing deletion leaves the file in the queue: the next backup attempt retries the same file', async () => {
    const handle = makeStatefulHandle(['backup-locked.json']);
    pushExistingFile(handle, 'backup-locked.json', 1000);
    for (let i = 1; i < 12; i++) pushExistingFile(handle, `backup-old-${i}.json`, 1000 + i);

    await saveAutoBackup(handle, {});
    const run1Calls = removeCalls(handle);
    expect(run1Calls).toContain('backup-locked.json');
    expect(run1Calls).toContain('backup-old-1.json');
    expect(run1Calls).not.toContain('backup-old-2.json'); 

    await saveAutoBackup(handle, {});
    const run2Calls = removeCalls(handle).slice(run1Calls.length);
    expect(run2Calls[0]).toBe('backup-locked.json'); 
    expect(run2Calls).toContain('backup-old-2.json');
  });

  it('successful deletion shifts the file out of the queue (each file attempted exactly once)', async () => {
    const handle = makeStatefulHandle([]);
    for (let i = 0; i < 12; i++) pushExistingFile(handle, `backup-old-${i}.json`, 1000000 + i * 1000);
    await saveAutoBackup(handle, {});
    const calls = removeCalls(handle);
    expect(calls).toEqual(['backup-old-0.json', 'backup-old-1.json']);
    expect(handle._entries.filter(e => e.name.startsWith('backup-old-')).length).toBe(10);
  });
});

describe('saveAutoBackup — verification', () => {
  it('deletes backup when verification shows file is empty (size 0)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      if (!capturedFilename.endsWith('.json') && !capturedFilename.endsWith('.enc')) {
      }
      return makeFileHandleLike({ size: 0 });
    });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('empty');
    expect(handle.removeEntry).toHaveBeenCalledWith(capturedFilename);
  });

  it('deletes backup when verification shows malformed prefix (unencrypted)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike({ size: 100, headText: 'NOT-A-VALID-PREFIX' });
    });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('malformed');
    expect(handle.removeEntry).toHaveBeenCalledWith(capturedFilename);
  });

  it('accepts verification with valid checksum prefix (unencrypted)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({ size: 500, headText: '{"checksum":' }));
    await expect(saveAutoBackup(handle, { c1: makeCompany() })).resolves.toBeUndefined();
  });

  it('skips prefix verification when passphrase is provided (encrypted)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({ size: 500, headText: 'SMBL2-encrypted-magic' }));
    await expect(saveAutoBackup(handle, { c1: makeCompany() }, 'password12345')).resolves.toBeUndefined();
  });

  it('verification error path: getFile throws → backup removed + error re-thrown', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike({ getFileThrow: new Error('Disk read failure') });
    });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
    expect(handle.removeEntry).toHaveBeenCalledWith(capturedFilename);
  });

  it('verify removeEntry failure during cleanup is swallowed (re-throws original verify error)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({ size: 0 }));
    handle.removeEntry = vi.fn(async () => { throw new Error('Cannot remove'); });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('empty');
  });
});

describe('saveAutoBackup — company filtering + batching', () => {
  it('streams multiple companies to the worker (one postMessage per company + per invoice batch)', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const companies = {
        c1: makeCompany({
          id: 'c1', name: 'Co A',
          ledger: [
            { id: 'inv-1', invoiceNumber: 'A-1' } as never,
            { id: 'inv-2', invoiceNumber: 'A-2' } as never,
          ],
        }),
        c2: makeCompany({ id: 'c2', name: 'Co B', ledger: [] }),
      };
      const promise = saveAutoBackup(handle, companies);
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      expect(worker).not.toBeNull();
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.1","companies":{},"timestamp":"x"}' });
      await expect(promise).resolves.toBeUndefined();
      const posted = worker!.__postedMessages;
      expect(posted.length).toBeGreaterThanOrEqual(8);
      expect((posted[0] as { type: string }).type).toBe('start');
      expect((posted[1] as { type: string }).type).toBe('companyStart');
      expect((posted[2] as { type: string }).type).toBe('invoice');
      expect((posted[3] as { type: string }).type).toBe('invoice');
      expect((posted[4] as { type: string }).type).toBe('companyEnd');
      expect((posted[5] as { type: string }).type).toBe('companyStart');
      expect((posted[6] as { type: string }).type).toBe('companyEnd');
      expect((posted[7] as { type: string }).type).toBe('extras');
      const extrasMsg = posted[7] as { type: string; data: { kv: unknown; warnings: unknown } };
      expect(extrasMsg.data.kv).toEqual({});
      expect(extrasMsg.data.warnings).toEqual([]);
      expect((posted[8] as { type: string }).type).toBe('end');
    } finally {
      removeFakeWorker();
    }
  });

  it('rejects when worker emits an error', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, { c1: makeCompany() });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      worker!.__emitMessage({ error: 'Worker serialization failed' });
      await expect(promise).rejects.toThrow('Worker serialization failed');
    } finally {
      removeFakeWorker();
    }
  });

  it('rejects when worker crashes (onerror)', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, { c1: makeCompany() });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      worker!.__emitError(new Error('Worker crashed'));
      await expect(promise).rejects.toThrow();
    } finally {
      removeFakeWorker();
    }
  });

  it('times out after 120 seconds of worker inactivity (BAK-9: 30s→120s)', async () => {
    installFakeWorker();
    vi.useFakeTimers();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, { c1: makeCompany() });
      await Promise.resolve();
      await Promise.resolve();
      vi.advanceTimersByTime(121000);
      await expect(promise).rejects.toThrow('timed out');
    } finally {
      vi.useRealTimers();
      removeFakeWorker();
    }
  });

  it('handles empty companies object (still produces a backup)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    await expect(saveAutoBackup(handle, {})).resolves.toBeUndefined();
  });

  it('handles companies with empty ledger', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    await expect(saveAutoBackup(handle, { c1: makeCompany({ ledger: [] }) })).resolves.toBeUndefined();
  });

  it('handles company with no ledger property (defaults to [])', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
     
    const company: any = { id: 'c1', name: 'No Ledger' };
    await expect(saveAutoBackup(handle, { c1: company })).resolves.toBeUndefined();
  });
});

describe('saveAutoBackup — worker fallback (no Worker available)', () => {
  it('uses sync fallback when Worker is undefined (computes sha256 checksum)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
    }));
    await saveAutoBackup(handle, { c1: makeCompany() });
    expect(writtenData.startsWith('{"checksum":')).toBe(true);
    const parsed = JSON.parse(writtenData);
    expect(parsed.version).toBe('2.1');
    expect(parsed.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.companies).toBeDefined();
    expect(parsed.timestamp).toBeDefined();
  });

  it('sync fallback includes all companies in the backup', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
    }));
    await saveAutoBackup(handle, {
      c1: makeCompany({ id: 'c1', name: 'Co A' }),
      c2: makeCompany({ id: 'c2', name: 'Co B' }),
    });
    const parsed = JSON.parse(writtenData);
    expect(Object.keys(parsed.companies).length).toBe(2);
    expect(parsed.companies.c1.name).toBe('Co A');
    expect(parsed.companies.c2.name).toBe('Co B');
  });
});

describe('saveAutoBackup — error propagation', () => {
  it('re-throws errors from getDirectoryHandle', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => { throw new Error('FS access denied'); });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('FS access denied');
  });

  it('re-throws errors from getFileHandle', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => { throw new Error('Cannot create file'); });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('Cannot create file');
  });

  it('re-throws errors from createWritable', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      createWritableThrow: new Error('Disk full'),
    }));
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('Disk full');
  });
});

describe('saveAutoBackup — directory handle resolution', () => {
  it('calls getDirectoryHandle with "SmartBill_Auto_Backups" + { create: true }', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    await saveAutoBackup(handle, {});
    expect(handle.getDirectoryHandle).toHaveBeenCalledWith('SmartBill_Auto_Backups', { create: true });
  });

  it('writes to the resolved subdirectory (not the root handle)', async () => {
    const rootHandle = makeHandle({ name: 'Documents' });
    const subHandle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    rootHandle.getDirectoryHandle = vi.fn(async () => subHandle);
    subHandle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    await saveAutoBackup(rootHandle, {});
    expect(subHandle.getFileHandle).toHaveBeenCalled();
    expect(rootHandle.getFileHandle).not.toHaveBeenCalled();
  });
});

describe('saveAutoBackup — suspicious-name guard (additional)', () => {
  it('allows SmartBILL_Backups (capital BILL variant)', async () => {
    const handle = makeHandle({ name: 'SmartBILL_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalled();
  });

  it('throws for folder name starting with "MALICIOUS" (case-insensitive)', async () => {
    const handle = makeHandle({ name: 'MALICIOUS-folder' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('suspicious');
  });

  it('throws for folder name ".TMP" (uppercase)', async () => {
    const handle = makeHandle({ name: '.TMP' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
  });

  it('throws for folder name ".CACHE" (uppercase)', async () => {
    const handle = makeHandle({ name: '.CACHE' });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
  });

  it('allows folder name that is an empty string (skips suspicious check)', async () => {
    const handle = makeHandle({ name: '' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalled();
  });

  it('allows folder name with whitespace only (trims to empty, skips check)', async () => {
    const handle = makeHandle({ name: '   ' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalled();
  });

  it('allows folder name containing "temp" as substring (not exact match)', async () => {
    const handle = makeHandle({ name: 'my-temp-backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalled();
  });

  it('allows folder name "MyBackups" (not in any deny list)', async () => {
    const handle = makeHandle({ name: 'MyBackups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalled();
  });
});

describe('saveAutoBackup — permission flows (additional)', () => {
  it('calls requestPermission with { mode: "readwrite" }', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'prompt'),
      requestPermission: vi.fn(async () => 'granted'),
    });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
  });

  it('calls queryPermission with { mode: "readwrite" }', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'granted'),
      requestPermission: vi.fn(async () => 'granted'),
    });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    try { await saveAutoBackup(handle, {}); } catch {  }
    expect(handle.queryPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
  });

  it('continues to backup when queryPermission returns "granted"', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'granted'),
    });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    await expect(saveAutoBackup(handle, {})).resolves.toBeUndefined();
    expect(handle.getDirectoryHandle).toHaveBeenCalled();
  });

  it('does not call getDirectoryHandle when permission denied', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'denied'),
      requestPermission: vi.fn(async () => 'denied'),
    });
    await saveAutoBackup(handle, {});
    expect(handle.getDirectoryHandle).not.toHaveBeenCalled();
  });

  it('handles queryPermission returning "granted" without calling requestPermission', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'granted'),
      requestPermission: vi.fn(async () => { throw new Error('should not be called'); }),
    });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    await expect(saveAutoBackup(handle, {})).resolves.toBeUndefined();
    expect(handle.requestPermission).not.toHaveBeenCalled();
  });
});

describe('saveAutoBackup — filename generation (additional)', () => {
  it('filename starts with "backup_"', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike();
    });
    await saveAutoBackup(handle, {});
    expect(capturedFilename.startsWith('backup_')).toBe(true);
  });

  it('filename for encrypted backup has .enc extension', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike({ headText: 'SMBL2' });
    });
    await saveAutoBackup(handle, { c1: makeCompany() }, 'my-passphrase');
    expect(capturedFilename.endsWith('.enc')).toBe(true);
  });

  it('filename for unencrypted backup has .json extension', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike();
    });
    await saveAutoBackup(handle, { c1: makeCompany() });
    expect(capturedFilename.endsWith('.json')).toBe(true);
  });

  it('two consecutive saves produce different filenames (random suffix)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    const filenames: string[] = [];
    handle.getFileHandle = vi.fn(async (name: string) => {
      filenames.push(name);
      return makeFileHandleLike();
    });
    await saveAutoBackup(handle, {});
    await saveAutoBackup(handle, {});
    const unique = new Set(filenames);
    expect(unique.size).toBe(2);
  });

  it('filename contains ISO timestamp with T separator', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike();
    });
    await saveAutoBackup(handle, {});
    const tsPart = capturedFilename.slice('backup_'.length).split('-').slice(0, 6).join('-');
    expect(tsPart).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}/);
  });
});

describe('saveAutoBackup — old-backup cleanup (additional)', () => {
  it('removes exactly (count - 10) backups when count > 10 (keep-newest-10 + anchors)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    for (let i = 0; i < 15; i++) {
      pushExistingFile(handle, `backup-${i}.json`, 1000000 + i * 1000);
    }
    await saveAutoBackup(handle, {});
    const removedNames = (handle.removeEntry as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c: unknown[]) => c[0]);
    expect(removedNames.length).toBe(5);
    for (let i = 0; i < 5; i++) {
      expect(removedNames).toContain(`backup-${i}.json`);
    }
    expect(removedNames).not.toContain('backup-5.json');
  });

  it('does not remove any backups when count is exactly 9', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    for (let i = 0; i < 9; i++) {
      pushExistingFile(handle, `backup-${i}.json`, 1000000 + i * 1000);
    }
    await saveAutoBackup(handle, {});
    expect(handle.removeEntry).not.toHaveBeenCalled();
  });

  it('removes nothing when count is exactly 10 (the new backup makes 11; the next run trims 1)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    for (let i = 0; i < 10; i++) {
      pushExistingFile(handle, `backup-${i}.json`, 1000000 + i * 1000);
    }
    await saveAutoBackup(handle, {});
    const removedNames = (handle.removeEntry as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c: unknown[]) => c[0]);
    expect(removedNames.length).toBe(0);
  });

  it('sorts existing files by lastModified ascending before removing', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    pushExistingFile(handle, 'backup-newest.json', 9000);
    pushExistingFile(handle, 'backup-oldest.json', 1000);
    pushExistingFile(handle, 'backup-middle.json', 5000);
    for (let i = 0; i < 8; i++) {
      pushExistingFile(handle, `backup-extra-${i}.json`, 10000 + i);
    }
    await saveAutoBackup(handle, {});
    const removedNames = (handle.removeEntry as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c: unknown[]) => c[0]);
    expect(removedNames[0]).toBe('backup-oldest.json');
  });

  it('skips directory entries during cleanup count', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    handle._entries.push({ kind: 'directory', name: 'subdir1', lastModified: 1000 });
    handle._entries.push({ kind: 'directory', name: 'subdir2', lastModified: 2000 });
    for (let i = 0; i < 5; i++) {
      pushExistingFile(handle, `backup-${i}.json`, 3000 + i * 1000);
    }
    await saveAutoBackup(handle, {});
    expect(handle.removeEntry).not.toHaveBeenCalled();
  });

  it('handles entries where getFile returns a lastModified of 0', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    handle._entries.push({
      kind: 'file',
      name: 'backup-epoch.json',
      lastModified: 0,
      getFile: async () => ({ lastModified: 0 }),
    });
    for (let i = 0; i < 10; i++) {
      pushExistingFile(handle, `backup-${i}.json`, 1000 + i);
    }
    await saveAutoBackup(handle, {});
    const removedNames = (handle.removeEntry as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c: unknown[]) => c[0]);
    expect(removedNames[0]).toBe('backup-epoch.json');
  });
});

describe('saveAutoBackup — verification (additional)', () => {
  it('calls getFileHandle twice (create + verify)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    await saveAutoBackup(handle, { c1: makeCompany() });
    expect(handle.getFileHandle).toHaveBeenCalledTimes(2);
  });

  it('reads only first 12 bytes for verification (unencrypted)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let sliceCalled = false;
    const fileHandle = {
      createWritable: vi.fn(async () => ({
        write: vi.fn(async () => {}),
        close: vi.fn(async () => {}),
      })),
      getFile: vi.fn(async () => ({
        size: 500,
        text: async () => '{"checksum":',
        slice: (start: number, end?: number) => {
          sliceCalled = true;
          expect(start).toBe(0);
          expect(end).toBe(12);
          return { text: async () => '{"checksum":' };
        },
      })),
    };
    handle.getFileHandle = vi.fn(async () => fileHandle);
    await saveAutoBackup(handle, { c1: makeCompany() });
    expect(sliceCalled).toBe(true);
  });

  it('does NOT call slice for encrypted backups (skips prefix check)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let sliceCalled = false;
    const fileHandle = {
      createWritable: vi.fn(async () => ({
        write: vi.fn(async () => {}),
        close: vi.fn(async () => {}),
      })),
      getFile: vi.fn(async () => ({
        size: 500,
        text: async () => 'SMBL2-encrypted',
        slice: () => {
          sliceCalled = true;
          return { text: async () => 'SMBL2' };
        },
      })),
    };
    handle.getFileHandle = vi.fn(async () => fileHandle);
    await saveAutoBackup(handle, { c1: makeCompany() }, 'password123');
    expect(sliceCalled).toBe(false);
  });

  it('accepts verification when size > 0 and prefix matches (unencrypted)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      size: 1024,
      headText: '{"checksum":',
    }));
    await expect(saveAutoBackup(handle, { c1: makeCompany() })).resolves.toBeUndefined();
  });

  it('accepts verification when encrypted (size > 0, no prefix check)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      size: 2048,
      headText: 'SMBL2-encrypted-magic',
    }));
    await expect(saveAutoBackup(handle, { c1: makeCompany() }, 'secret-pass')).resolves.toBeUndefined();
  });

  it('deletes backup and re-throws when verification file is null', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    const fileHandle = {
      createWritable: vi.fn(async () => ({
        write: vi.fn(async () => {}),
        close: vi.fn(async () => {}),
      })),
      getFile: vi.fn(async () => null),
    };
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return fileHandle;
    });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow();
    expect(handle.removeEntry).toHaveBeenCalledWith(capturedFilename);
  });
});

describe('saveAutoBackup — worker dispatch (additional)', () => {
  it('posts "start" message first with timestamp', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, { c1: makeCompany() });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      expect(worker).not.toBeNull();
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const firstMsg = worker!.__postedMessages[0] as { type: string; data: { timestamp: string } };
      expect(firstMsg.type).toBe('start');
      expect(firstMsg.data.timestamp).toBeDefined();
      expect(() => new Date(firstMsg.data.timestamp)).not.toThrow();
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });

  it('posts "companyStart" with company metadata (excluding ledger)', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const company = makeCompany({
        id: 'c-filter',
        name: 'Filter Co',
        gstNo: '29ABCDE1234F1Z5',
        ledger: [
          { id: 'inv-f-1', invoiceNumber: 'F-1' } as never,
        ],
      });
      const promise = saveAutoBackup(handle, { 'c-filter': company });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const companyStart = worker!.__postedMessages.find(
        m => (m as { type: string }).type === 'companyStart',
      ) as { type: string; data: { id: string; company: { name: string; gstNo: string; ledger?: unknown[] } } };
      expect(companyStart).toBeDefined();
      expect(companyStart.data.id).toBe('c-filter');
      expect(companyStart.data.company.name).toBe('Filter Co');
      expect(companyStart.data.company.gstNo).toBe('29ABCDE1234F1Z5');
      expect(companyStart.data.company.ledger).toBeUndefined();
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });

  it('posts "invoice" messages for each invoice in the ledger', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const company = makeCompany({
        id: 'c-inv',
        ledger: [
          { id: 'inv-a', invoiceNumber: 'A' } as never,
          { id: 'inv-b', invoiceNumber: 'B' } as never,
          { id: 'inv-c', invoiceNumber: 'C' } as never,
        ],
      });
      const promise = saveAutoBackup(handle, { 'c-inv': company });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const invoiceMsgs = worker!.__postedMessages.filter(
        m => (m as { type: string }).type === 'invoice',
      ) as { type: string; data: { invoice: { id: string } } }[];
      expect(invoiceMsgs.length).toBe(3);
      expect(invoiceMsgs[0].data.invoice.id).toBe('inv-a');
      expect(invoiceMsgs[1].data.invoice.id).toBe('inv-b');
      expect(invoiceMsgs[2].data.invoice.id).toBe('inv-c');
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });

  it('posts "companyEnd" after each company', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, {
        c1: makeCompany({ id: 'c1', ledger: [] }),
        c2: makeCompany({ id: 'c2', ledger: [] }),
      });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const companyEndMsgs = worker!.__postedMessages.filter(
        m => (m as { type: string }).type === 'companyEnd',
      );
      expect(companyEndMsgs.length).toBe(2);
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });

  it('posts "end" message last', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, { c1: makeCompany() });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const lastMsg = worker!.__postedMessages[worker!.__postedMessages.length - 1] as { type: string };
      expect(lastMsg.type).toBe('end');
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });

  it('handles company without ledger property (defaults to [])', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
       
      const company: any = { id: 'c-no-ledger', name: 'No Ledger Co' };
      const promise = saveAutoBackup(handle, { 'c-no-ledger': company });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const types = worker!.__postedMessages.map(m => (m as { type: string }).type);
      expect(types).toContain('companyStart');
      expect(types).toContain('companyEnd');
      expect(types.filter(t => t === 'invoice').length).toBe(0);
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });

  it('terminates worker after receiving backupData', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, { c1: makeCompany() });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const terminateSpy = vi.spyOn(worker!, 'terminate');
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
      expect(terminateSpy).toHaveBeenCalled();
    } finally {
      removeFakeWorker();
    }
  });

  it('posts invoices in batches of 100 (yields between batches)', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const ledger: Invoice[] = [];
      for (let i = 0; i < 150; i++) {
        ledger.push({ id: `inv-batch-${i}`, invoiceNumber: `B-${i}` } as never);
      }
      const company = makeCompany({ id: 'c-batch', ledger });
      const promise = saveAutoBackup(handle, { 'c-batch': company });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 100; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const invoiceMsgs = worker!.__postedMessages.filter(
        m => (m as { type: string }).type === 'invoice',
      );
      expect(invoiceMsgs.length).toBe(150);
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });
});

describe('saveAutoBackup — sync fallback (additional)', () => {
  it('includes version "2.1" in the backup payload (HIGH-1, Task 5-a)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
    }));
    await saveAutoBackup(handle, { c1: makeCompany() });
    const parsed = JSON.parse(writtenData);
    expect(parsed.version).toBe('2.1');
  });

  it('includes ISO timestamp in the backup payload', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
    }));
    await saveAutoBackup(handle, {});
    const parsed = JSON.parse(writtenData);
    expect(parsed.timestamp).toBeDefined();
    expect(() => new Date(parsed.timestamp)).not.toThrow();
  });

  it('includes 64-char sha256 checksum', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
    }));
    await saveAutoBackup(handle, { c1: makeCompany({ name: 'Test Co' }) });
    const parsed = JSON.parse(writtenData);
    expect(parsed.checksum).toMatch(/^[0-9a-f]{64}$/);
  });

  it('checksum is computed over the full payload (version + companies + timestamp)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
    }));
    await saveAutoBackup(handle, { c1: makeCompany({ id: 'c1', name: 'Co A' }) });
    const parsed = JSON.parse(writtenData);
    const { checksum, ...payload } = parsed;
    const expectedChecksum = await sha256(JSON.stringify(payload));
    expect(checksum).toBe(expectedChecksum);
  });

  it('includes all companies in the sync fallback payload', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
    }));
    await saveAutoBackup(handle, {
      c1: makeCompany({ id: 'c1', name: 'Company One' }),
      c2: makeCompany({ id: 'c2', name: 'Company Two' }),
      c3: makeCompany({ id: 'c3', name: 'Company Three' }),
    });
    const parsed = JSON.parse(writtenData);
    expect(Object.keys(parsed.companies).length).toBe(3);
    expect(parsed.companies.c1.name).toBe('Company One');
    expect(parsed.companies.c2.name).toBe('Company Two');
    expect(parsed.companies.c3.name).toBe('Company Three');
  });
});

describe('saveAutoBackup — encryption (additional)', () => {
  it('encrypts backup data when passphrase is provided', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
      headText: 'SMBL2-encrypted-magic',
    }));
    await saveAutoBackup(handle, { c1: makeCompany() }, 'my-secret-passphrase');
    expect(writtenData.startsWith('{"checksum":')).toBe(false);
    expect(writtenData.length).toBeGreaterThan(0);
  });

  it('uses .enc extension for encrypted backups', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike({ headText: 'SMBL2-encrypted-magic' });
    });
    await saveAutoBackup(handle, { c1: makeCompany() }, 'secret-pass');
    expect(capturedFilename.endsWith('.enc')).toBe(true);
    expect(capturedFilename.endsWith('.json')).toBe(false);
  });

  it('does not verify checksum prefix for encrypted backups', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let sliceCalled = false;
    const fileHandle = {
      createWritable: vi.fn(async () => ({
        write: vi.fn(async () => {}),
        close: vi.fn(async () => {}),
      })),
      getFile: vi.fn(async () => ({
        size: 500,
        text: async () => 'SMBL2-encrypted',
        slice: () => {
          sliceCalled = true;
          return { text: async () => 'SMBL2' };
        },
      })),
    };
    handle.getFileHandle = vi.fn(async () => fileHandle);
    await saveAutoBackup(handle, { c1: makeCompany() }, 'passphrase');
    expect(sliceCalled).toBe(false);
  });

  it('encrypts with empty passphrase string (treated as falsy → unencrypted)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let capturedFilename = '';
    let writtenData = '';
    handle.getFileHandle = vi.fn(async (name: string) => {
      capturedFilename = name;
      return makeFileHandleLike({
        writeImpl: (data: string) => { writtenData = data; },
        headText: '{"checksum":',
      });
    });
    await saveAutoBackup(handle, { c1: makeCompany() }, '');
    expect(capturedFilename.endsWith('.json')).toBe(true);
    expect(writtenData.startsWith('{"checksum":')).toBe(true);
  });
});

describe('saveAutoBackup — error propagation (additional)', () => {
  it('re-throws errors from writable.write', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    const fileHandle = {
      createWritable: vi.fn(async () => ({
        write: vi.fn(async () => { throw new Error('Write failed'); }),
        close: vi.fn(async () => {}),
      })),
      getFile: vi.fn(async () => ({ size: 100, text: async () => '{"checksum":', slice: () => ({ text: async () => '{"checksum":' }) })),
    };
    handle.getFileHandle = vi.fn(async () => fileHandle);
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('Write failed');
  });

  it('re-throws errors from writable.close', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    const fileHandle = {
      createWritable: vi.fn(async () => ({
        write: vi.fn(async () => {}),
        close: vi.fn(async () => { throw new Error('Close failed'); }),
      })),
      getFile: vi.fn(async () => ({ size: 100, text: async () => '{"checksum":', slice: () => ({ text: async () => '{"checksum":' }) })),
    };
    handle.getFileHandle = vi.fn(async () => fileHandle);
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('Close failed');
  });

  it('re-throws errors from queryPermission', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => { throw new Error('Permission query failed'); }),
    });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('Permission query failed');
  });

  it('re-throws errors from requestPermission', async () => {
    const handle = makeHandle({
      queryPermission: vi.fn(async () => 'prompt'),
      requestPermission: vi.fn(async () => { throw new Error('Permission request failed'); }),
    });
    await expect(saveAutoBackup(handle, {})).rejects.toThrow('Permission request failed');
  });

  it('re-throws errors from encryptString (when passphrase provided)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    const originalSubtle = crypto.subtle;
    Object.defineProperty(crypto, 'subtle', {
      value: {
        ...originalSubtle,
        importKey: async () => { throw new Error('Key import failed'); },
      },
      configurable: true,
      writable: true,
    });
    try {
      await expect(saveAutoBackup(handle, { c1: makeCompany() }, 'pass')).rejects.toThrow();
    } finally {
      Object.defineProperty(crypto, 'subtle', { value: originalSubtle, configurable: true, writable: true });
    }
  });

  it('logs error to console.error on failure', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => { throw new Error('Test error for logging'); });
    try {
      await expect(saveAutoBackup(handle, {})).rejects.toThrow('Test error for logging');
    } finally {
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    }
  });
});

describe('saveAutoBackup — directory handle resolution (additional)', () => {
  it('calls getDirectoryHandle with create: true option', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    await saveAutoBackup(handle, {});
    expect(handle.getDirectoryHandle).toHaveBeenCalledWith('SmartBill_Auto_Backups', { create: true });
  });

  it('writes to the subdirectory returned by getDirectoryHandle', async () => {
    const rootHandle = makeHandle({ name: 'Documents' });
    const subHandle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    rootHandle.getDirectoryHandle = vi.fn(async () => subHandle);
    subHandle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    await saveAutoBackup(rootHandle, {});
    expect(subHandle.values).toBeDefined();
    expect(rootHandle.removeEntry).not.toHaveBeenCalled();
  });

  it('handles getDirectoryHandle returning a handle with different name', async () => {
    const rootHandle = makeHandle({ name: 'Documents' });
    const subHandle = makeHandle({ name: 'SomeOtherName' });
    rootHandle.getDirectoryHandle = vi.fn(async () => subHandle);
    subHandle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    await expect(saveAutoBackup(rootHandle, {})).resolves.toBeUndefined();
    expect(subHandle.getFileHandle).toHaveBeenCalled();
  });
});

describe('saveAutoBackup — company filtering + batching (additional)', () => {
  it('handles a single company with a single invoice', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const company = makeCompany({
        id: 'c-single',
        ledger: [{ id: 'inv-single', invoiceNumber: 'S-1' } as never],
      });
      const promise = saveAutoBackup(handle, { 'c-single': company });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const types = worker!.__postedMessages.map(m => (m as { type: string }).type);
      expect(types).toEqual(['start', 'companyStart', 'invoice', 'companyEnd', 'extras', 'end']);
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });

  it('handles multiple companies with mixed ledger sizes', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, {
        c1: makeCompany({ id: 'c1', ledger: [{ id: 'inv-1', invoiceNumber: '1' } as never] }),
        c2: makeCompany({ id: 'c2', ledger: [] }),
        c3: makeCompany({ id: 'c3', ledger: [
          { id: 'inv-2', invoiceNumber: '2' } as never,
          { id: 'inv-3', invoiceNumber: '3' } as never,
        ] }),
      });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const invoiceCount = worker!.__postedMessages.filter(m => (m as { type: string }).type === 'invoice').length;
      expect(invoiceCount).toBe(3); 
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });

  it('handles company with empty ledger array', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, {
        c1: makeCompany({ id: 'c1', ledger: [] }),
      });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const types = worker!.__postedMessages.map(m => (m as { type: string }).type);
      expect(types).toEqual(['start', 'companyStart', 'companyEnd', 'extras', 'end']);
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });

  it('handles 100+ invoices (batches yield between groups of 100)', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const ledger: Invoice[] = [];
      for (let i = 0; i < 250; i++) {
        ledger.push({ id: `inv-${i}`, invoiceNumber: `N-${i}` } as never);
      }
      const company = makeCompany({ id: 'c-big', ledger });
      const promise = saveAutoBackup(handle, { 'c-big': company });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      for (let i = 0; i < 200; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const invoiceCount = worker!.__postedMessages.filter(m => (m as { type: string }).type === 'invoice').length;
      expect(invoiceCount).toBe(250);
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.0","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
    }
  });
});

describe('saveAutoBackup — worker streaming IIFE catch handler (line 147)', () => {
  it('rejects when the streaming IIFE throws (null company → TypeError on company.ledger)', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, { 'c-null': null as unknown as Record<string, unknown> });
      await expect(promise).rejects.toThrow(TypeError);
      expect(fakeWorkerInstance).not.toBeNull();
    } finally {
      removeFakeWorker();
    }
  });

  it('rejects with the original error message when the IIFE throws', async () => {
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, { 'c-null': null as unknown as Record<string, unknown> });
      await expect(promise).rejects.toThrow(/null|undefined|ledger|Cannot read/i);
    } finally {
      removeFakeWorker();
    }
  });
});

describe('saveAutoBackup — kv extras collection (HIGH-1, Task 5-a)', () => {
  it('no-Worker fallback includes the LIGHT kv keys in the v2.1 payload with a valid checksum', async () => {
    const { idb } = await import('@/services/idb');
    await idb.set('smartbill_expenses', [{ id: 'e1' }]);
    await idb.set('smartbill_vouchers_c1', [{ id: 'v1' }]);
    await idb.set('smartbill_2b_recon_state', { done: true });
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      let writtenData = '';
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
        writeImpl: (data: string) => { writtenData = data; },
      }));
      await saveAutoBackup(handle, { c1: makeCompany() });
      const parsed = JSON.parse(writtenData);
      expect(parsed.version).toBe('2.1');
      expect(parsed.kv).toEqual({
        smartbill_expenses: [{ id: 'e1' }],
        smartbill_vouchers_c1: [{ id: 'v1' }],
        smartbill_2b_recon_state: { done: true },
      });
      const { checksum, ...payload } = parsed;
      expect(checksum).toBe(await sha256(JSON.stringify(payload)));
    } finally {
      await idb.delete('smartbill_expenses');
      await idb.delete('smartbill_vouchers_c1');
      await idb.delete('smartbill_2b_recon_state');
    }
  });

  it('LIGHT variant only — heavy keys (FY archives, scanned drafts) are NOT collected', async () => {
    const { idb } = await import('@/services/idb');
    await idb.set('smartbill_expenses', [{ id: 'e3' }]);
    await idb.set('smartbill_scanned_drafts', [{ id: 'heavy-draft' }]);
    await idb.set('smartbill_fy_archive_2023-24_meta', { year: '2023-24' });
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      let writtenData = '';
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
        writeImpl: (data: string) => { writtenData = data; },
      }));
      await saveAutoBackup(handle, { c1: makeCompany() });
      const parsed = JSON.parse(writtenData);
      expect(parsed.kv).toEqual({ smartbill_expenses: [{ id: 'e3' }] });
    } finally {
      await idb.delete('smartbill_expenses');
      await idb.delete('smartbill_scanned_drafts');
      await idb.delete('smartbill_fy_archive_2023-24_meta');
    }
  });

  it('empty kv store → payload omits the kv section entirely (v2.0-compatible shape)', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let writtenData = '';
    handle.getFileHandle = vi.fn(async () => makeFileHandleLike({
      writeImpl: (data: string) => { writtenData = data; },
    }));
    await saveAutoBackup(handle, { c1: makeCompany() });
    const parsed = JSON.parse(writtenData);
    expect(parsed.kv).toBeUndefined();
    expect(parsed.warnings).toBeUndefined();
  });

  it('worker path streams the collected kv extras to the worker right before "end"', async () => {
    const { idb } = await import('@/services/idb');
    await idb.set('smartbill_expenses', [{ id: 'e2' }]);
    installFakeWorker();
    try {
      const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
      handle.getDirectoryHandle = vi.fn(async () => handle);
      handle.getFileHandle = vi.fn(async () => makeFileHandleLike());
      const promise = saveAutoBackup(handle, { c1: makeCompany() });
      await Promise.resolve();
      await Promise.resolve();
      const worker = fakeWorkerInstance;
      expect(worker).not.toBeNull();
      for (let i = 0; i < 50; i++) {
        if (worker!.__postedMessages.some(m => (m as { type: string }).type === 'end')) break;
        await new Promise(r => setTimeout(r, 0));
      }
      const types = worker!.__postedMessages.map(m => (m as { type: string }).type);
      const extrasIdx = types.indexOf('extras');
      expect(extrasIdx).toBeGreaterThan(-1);
      expect(types.indexOf('end')).toBe(extrasIdx + 1);
      const extrasMsg = worker!.__postedMessages[extrasIdx] as { type: string; data: { kv: Record<string, unknown>; warnings: string[] } };
      expect(extrasMsg.data.kv['smartbill_expenses']).toEqual([{ id: 'e2' }]);
      expect(Array.isArray(extrasMsg.data.warnings)).toBe(true);
      worker!.__emitMessage({ backupData: '{"checksum":"abc","version":"2.1","companies":{},"timestamp":"x"}' });
      await promise;
    } finally {
      removeFakeWorker();
      await idb.delete('smartbill_expenses');
    }
  });
});

describe('saveAutoBackup — serialization mutex (LOW-3, Task 5-a)', () => {
  async function waitUntil(pred: () => boolean, ms = 2000): Promise<void> {
    const deadline = Date.now() + ms;
    while (!pred() && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 5));
    }
  }

  it('a second run starts only after the in-flight run settles', async () => {
    const handle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    handle.getDirectoryHandle = vi.fn(async () => handle);
    let releaseFirst!: () => void;
    const gate = new Promise<void>(r => { releaseFirst = r; });
    let createCalls = 0;
    handle.getFileHandle = vi.fn(async (_name: string, opts?: { create?: boolean }) => {
      if (opts?.create) {
        createCalls++;
        if (createCalls === 1) await gate; 
      }
      return makeFileHandleLike();
    });
    const p1 = saveAutoBackup(handle, {});
    await waitUntil(() => createCalls === 1);
    const p2 = saveAutoBackup(handle, {});
    await new Promise(r => setTimeout(r, 30));
    expect(createCalls).toBe(1); 
    releaseFirst();
    await Promise.all([p1, p2]);
    expect(createCalls).toBe(2); 
  });

  it('a rejected first run still releases the slot (a queued second run proceeds)', async () => {
    const badHandle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    badHandle.getDirectoryHandle = vi.fn(async () => { throw new Error('fs down'); });
    const goodHandle = makeHandle({ name: 'SmartBill_Auto_Backups' });
    goodHandle.getDirectoryHandle = vi.fn(async () => goodHandle);
    goodHandle.getFileHandle = vi.fn(async () => makeFileHandleLike());
    const p1 = saveAutoBackup(badHandle, {});
    const p2 = saveAutoBackup(goodHandle, {});
    await expect(p1).rejects.toThrow('fs down');
    await expect(p2).resolves.toBeUndefined();
  });
});

describe('collectBackupKv — forSync section (v1.0.42 item 1.5)', () => {
  it('forSync: true includes ITC / advance receipts / IRN / e-way / FY archive contents', async () => {
    const { idb } = await import('@/services/idb');
    const { collectBackupKv } = await import('@/services/backup');
    await idb.set('smartbill_itc_rule42_c1', { exemptTurnover: 100 });
    await idb.set('smartbill_advance_receipts_c1', [{ id: 'ar1' }]);
    await idb.set('smartbill_irn_overrides_c1', { inv1: { irn: 'x'.repeat(64) } });
    await idb.set('smartbill_eway_overrides_c1', { inv1: { validUpto: '2026-01-01' } });
    await idb.set('smartbill_fy_archive_25-26_company_c1', { year: '25-26' });
    try {
      const { kv } = await collectBackupKv({ forSync: true });
      expect(kv['smartbill_itc_rule42_c1']).toEqual({ exemptTurnover: 100 });
      expect(kv['smartbill_advance_receipts_c1']).toEqual([{ id: 'ar1' }]);
      expect(kv['smartbill_irn_overrides_c1']).toEqual({ inv1: { irn: 'x'.repeat(64) } });
      expect(kv['smartbill_eway_overrides_c1']).toEqual({ inv1: { validUpto: '2026-01-01' } });
      expect(kv['smartbill_fy_archive_25-26_company_c1']).toEqual({ year: '25-26' });
    } finally {
      await idb.delete('smartbill_itc_rule42_c1');
      await idb.delete('smartbill_advance_receipts_c1');
      await idb.delete('smartbill_irn_overrides_c1');
      await idb.delete('smartbill_eway_overrides_c1');
      await idb.delete('smartbill_fy_archive_25-26_company_c1');
    }
  });

  it('default (auto-backup) profile still EXCLUDES the sync-only section', async () => {
    const { idb } = await import('@/services/idb');
    const { collectBackupKv } = await import('@/services/backup');
    await idb.set('smartbill_itc_rule42_c1', { exemptTurnover: 100 });
    await idb.set('smartbill_irn_overrides_c1', { inv1: { irn: 'x'.repeat(64) } });
    try {
      const { kv } = await collectBackupKv();
      expect(kv['smartbill_itc_rule42_c1']).toBeUndefined();
      expect(kv['smartbill_irn_overrides_c1']).toBeUndefined();
    } finally {
      await idb.delete('smartbill_itc_rule42_c1');
      await idb.delete('smartbill_irn_overrides_c1');
    }
  });
});

describe('computeBackupRetentionKeep — newest N + 7 daily anchors (v1.0.42 item 4.3)', () => {
  const NOW = new Date(2026, 11, 4, 12, 0, 0).getTime(); 
  const at = (daysAgo: number, hour = 10, minute = 0) =>
    new Date(2026, 11, 4 - daysAgo, hour, minute).getTime();

  it('keeps the newest N plus the newest backup of each of the last 7 days', () => {
    const files = Array.from({ length: 20 }, (_, i) => ({
      name: `smartbill_backup_${String(i).padStart(3, '0')}.json`,
      lastModified: at(Math.floor(i / 3), 9 + (i % 3)),
    }));
    const keep = computeBackupRetentionKeep(files, 10, NOW);
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 11]) {
      expect(keep.has(files[i]!.name)).toBe(true);
    }
    expect(keep.has(files[17]!.name)).toBe(true);
    expect(keep.has(files[19]!.name)).toBe(true);
    for (const i of [9, 10, 12, 13, 15, 16, 18]) {
      expect(keep.has(files[i]!.name)).toBe(false);
    }
  });

  it('a busy single day cannot rotate out the other days\' backups', () => {
    const files = [
      ...Array.from({ length: 15 }, (_, i) => ({
        name: `today_${i}.json`,
        lastModified: at(0, 8, i),
      })),
      { name: 'three_days_ago.json', lastModified: at(3, 15) },
    ];
    const keep = computeBackupRetentionKeep(files, 10, NOW);
    expect(keep.has('three_days_ago.json')).toBe(true);
    expect(keep.has('today_0.json')).toBe(false);
  });

  it('day boundaries are LOCAL calendar dates (23:59 belongs to its own day)', () => {
    const files = [
      { name: 'yesterday_night.json', lastModified: at(1, 23, 55) },
      { name: 'yesterday_morning.json', lastModified: at(1, 9, 0) },
      { name: 'today.json', lastModified: at(0, 8, 0) },
    ];
    const keep = computeBackupRetentionKeep(files, 1, NOW);
    expect(keep.has('today.json')).toBe(true);
    expect(keep.has('yesterday_night.json')).toBe(true);
    expect(keep.has('yesterday_morning.json')).toBe(false);
  });

  it('backups older than 7 days get no anchor (only the newest N protect them)', () => {
    const files = [
      ...Array.from({ length: 3 }, (_, i) => ({ name: `old_${i}.json`, lastModified: at(10 - i) })), 
      { name: 'recent.json', lastModified: at(1) },
    ];
    const keep = computeBackupRetentionKeep(files, 1, NOW);
    expect(keep.has('recent.json')).toBe(true);
    expect(keep.has('old_0.json')).toBe(false); 
    expect(keep.has('old_1.json')).toBe(false);
    expect(keep.has('old_2.json')).toBe(false);
  });

  it('handles the empty list and keepNewest=0', () => {
    expect(computeBackupRetentionKeep([], 10, NOW).size).toBe(0);
    const files = [
      { name: 'a.json', lastModified: at(0, 8) },
      { name: 'b.json', lastModified: at(0, 9) },
    ];
    const keep = computeBackupRetentionKeep(files, 0, NOW);
    expect(keep.has('b.json')).toBe(true); 
    expect(keep.has('a.json')).toBe(false);
  });

  it('the same rule drives the Drive prune policy (keep 15 + anchors)', () => {
    const files = Array.from({ length: 20 }, (_, i) => ({
      name: `smartbill_backup_${i}.json`,
      lastModified: at(Math.floor(i / 2), 9 + (i % 2)),
    }));
    const keep = computeBackupRetentionKeep(files, 15, NOW);
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15]) {
      expect(keep.has(files[i]!.name)).toBe(true);
    }
    for (const i of [14, 16, 17, 18, 19]) {
      expect(keep.has(files[i]!.name)).toBe(false);
    }
  });
});
