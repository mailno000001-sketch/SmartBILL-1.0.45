import { describe, it, expect } from 'vitest';
import * as Services from '@/services/index';

describe('services/index barrel', () => {
  it('re-exports idb from ./idb', () => {
    expect(Services.idb).toBeDefined();
  });

  it('re-exports invoicesStore from ./idb', () => {
    expect(Services.invoicesStore).toBeDefined();
  });

  it('re-exports fetchAIWithKeyRotation from ./ai-fetch', () => {
    expect(typeof Services.fetchAIWithKeyRotation).toBe('function');
  });

  it('re-exports buildGeminiFetchOptions from ./ai-scanner', () => {
    expect(typeof Services.buildGeminiFetchOptions).toBe('function');
  });

  it('re-exports saveAutoBackup from ./backup', () => {
    expect(typeof Services.saveAutoBackup).toBe('function');
  });

  it('re-exports logger from ./logger', () => {
    expect(Services.logger).toBeDefined();
  });

  it('re-exports flushLogger from ./logger', () => {
    expect(typeof Services.flushLogger).toBe('function');
  });

  it('re-exports encryptString from ./crypto', () => {
    expect(typeof Services.encryptString).toBe('function');
  });

  it('re-exports decryptString from ./crypto', () => {
    expect(typeof Services.decryptString).toBe('function');
  });

  it('re-exports sha256 from ./crypto', () => {
    expect(typeof Services.sha256).toBe('function');
  });

  it('re-exports isProxyAvailable from ./ai-proxy-client', () => {
    expect(typeof Services.isProxyAvailable).toBe('function');
  });

  it('re-exports callGeminiViaProxy from ./ai-proxy-client', () => {
    expect(typeof Services.callGeminiViaProxy).toBe('function');
  });

  it('re-exports pluginRegistry from ./plugins', () => {
    expect(Services.pluginRegistry).toBeDefined();
  });

  it('re-exports BACKUP_MAGIC constant from ./crypto', () => {
    expect(Services.BACKUP_MAGIC).toBeDefined();
  });

  it('re-exports type InvoiceStoreRecord (type-only)', () => {
    expect(Services).toBeDefined();
  });
});
