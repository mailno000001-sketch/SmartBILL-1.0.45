import { describe, it, expect } from 'vitest';
import {
  SETTINGS_TABS,
  SETTINGS_SEARCH_INDEX,
} from '@/components/smartbill/panels/settings/settingsConstants';

describe('settingsConstants — SETTINGS_TABS', () => {
  it('exposes 5 settings sub-nav tabs (security tab added in v1.0.24)', () => {
    expect(SETTINGS_TABS).toHaveLength(5);
  });

  it('first tab is preferences', () => {
    expect(SETTINGS_TABS[0]).toEqual({ id: 'preferences', label: 'Preferences', icon: 'sliders' });
  });

  it('last tab is data (security + custom fields tabs removed)', () => {
    expect(SETTINGS_TABS[SETTINGS_TABS.length - 1]).toEqual({ id: 'data', label: 'Data Management', icon: 'database' });
  });

  it('includes the Google Drive tab with the fa-brands icon prefix', () => {
    const gdrive = SETTINGS_TABS.find(t => t.id === 'gdrive');
    expect(gdrive).toBeDefined();
    expect(gdrive?.icon.startsWith('fa-brands')).toBe(true);
  });

  it('every tab has a non-empty id, label, and icon', () => {
    for (const tab of SETTINGS_TABS) {
      expect(typeof tab.id).toBe('string');
      expect(tab.id.length).toBeGreaterThan(0);
      expect(typeof tab.label).toBe('string');
      expect(tab.label.length).toBeGreaterThan(0);
      expect(typeof tab.icon).toBe('string');
      expect(tab.icon.length).toBeGreaterThan(0);
    }
  });

  it('ids are unique', () => {
    const ids = SETTINGS_TABS.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('labels are unique', () => {
    const labels = SETTINGS_TABS.map(t => t.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('preserves order (preferences, gdrive, api, security, data)', () => {
    const ids = SETTINGS_TABS.map(t => t.id);
    expect(ids).toEqual(['preferences', 'gdrive', 'api', 'security', 'data']);
  });

  it('includes the security tab (v1.0.24 — App Lock + password recovery) with the shield icon', () => {
    const security = SETTINGS_TABS.find(t => t.id === 'security');
    expect(security).toEqual({ id: 'security', label: 'Security', icon: 'shield' });
  });

  it('includes api tab labeled "API Keys" with icon "key"', () => {
    const api = SETTINGS_TABS.find(t => t.id === 'api');
    expect(api).toEqual({ id: 'api', label: 'API Keys', icon: 'key' });
  });

  it('includes data tab labeled "Data Management" with icon "database"', () => {
    const data = SETTINGS_TABS.find(t => t.id === 'data');
    expect(data).toEqual({ id: 'data', label: 'Data Management', icon: 'database' });
  });

  it('the custom_fields tab is retired (no such tab id remains)', () => {
    expect(SETTINGS_TABS.find(t => t.id === 'custom_fields')).toBeUndefined();
  });
});

describe('settingsConstants — SETTINGS_SEARCH_INDEX', () => {
  it('exposes 5 search-index entries (one per tab)', () => {
    expect(SETTINGS_SEARCH_INDEX).toHaveLength(5);
  });

  it('the security tab owns the lock/recovery keywords (v1.0.24)', () => {
    const security = SETTINGS_SEARCH_INDEX.find(e => e.tab === 'security');
    expect(security?.keywords).toContain('lock');
    expect(security?.keywords).toContain('password');
    expect(security?.keywords).toContain('recovery');
    expect(security?.keywords).toContain('otp');
  });

  it('every entry has a tab id and a non-empty keywords array', () => {
    for (const entry of SETTINGS_SEARCH_INDEX) {
      expect(typeof entry.tab).toBe('string');
      expect(entry.tab.length).toBeGreaterThan(0);
      expect(Array.isArray(entry.keywords)).toBe(true);
      expect(entry.keywords.length).toBeGreaterThan(0);
    }
  });

  it('the gdrive tab owns the backup keywords (v1.0.23 — the Auto-Backup System moved to Google Drive)', () => {
    const gdrive = SETTINGS_SEARCH_INDEX.find(e => e.tab === 'gdrive');
    expect(gdrive?.keywords).toContain('backup');
    expect(gdrive?.keywords).toContain('auto-backup');
    expect(gdrive?.keywords).toContain('folder');
    expect(gdrive?.keywords).toContain('passphrase');
    const data = SETTINGS_SEARCH_INDEX.find(e => e.tab === 'data');
    expect(data?.keywords).not.toContain('backup');
    expect(data?.keywords).not.toContain('auto-backup');
  });

  it('the gdrive tab is checked after data (unchanged relative order)', () => {
    const gdriveIdx = SETTINGS_SEARCH_INDEX.findIndex(e => e.tab === 'gdrive');
    const dataIdx = SETTINGS_SEARCH_INDEX.findIndex(e => e.tab === 'data');
    expect(gdriveIdx).toBeGreaterThan(dataIdx);
  });

  it('the data tab includes "csv" and "json" as keywords', () => {
    const data = SETTINGS_SEARCH_INDEX.find(e => e.tab === 'data');
    expect(data?.keywords).toContain('csv');
    expect(data?.keywords).toContain('json');
  });

  it('the api tab includes "gemini", "mistral", "openrouter" and "groq" as keywords', () => {
    const api = SETTINGS_SEARCH_INDEX.find(e => e.tab === 'api');
    expect(api?.keywords).toContain('gemini');
    expect(api?.keywords).toContain('mistral');
    expect(api?.keywords).toContain('openrouter');
    expect(api?.keywords).toContain('groq');
  });

  it('the preferences tab includes "theme" and "dark" as keywords', () => {
    const prefs = SETTINGS_SEARCH_INDEX.find(e => e.tab === 'preferences');
    expect(prefs?.keywords).toContain('theme');
    expect(prefs?.keywords).toContain('dark');
  });

  it('the custom_fields entry is retired (no orphan search mapping)', () => {
    expect(SETTINGS_SEARCH_INDEX.find(e => e.tab === 'custom_fields')).toBeUndefined();
  });

  it('every entry maps to a tab id that exists in SETTINGS_TABS', () => {
    const validIds = new Set(SETTINGS_TABS.map(t => t.id));
    for (const entry of SETTINGS_SEARCH_INDEX) {
      expect(validIds.has(entry.tab)).toBe(true);
    }
  });

  it('tab ids in the search index are unique (one entry per tab)', () => {
    const tabs = SETTINGS_SEARCH_INDEX.map(e => e.tab);
    expect(new Set(tabs).size).toBe(tabs.length);
  });

  it('the data tab includes "tally" keyword (for migration tools)', () => {
    const data = SETTINGS_SEARCH_INDEX.find(e => e.tab === 'data');
    expect(data?.keywords).toContain('tally');
  });

  it('the gdrive tab includes "oauth" keyword', () => {
    const gdrive = SETTINGS_SEARCH_INDEX.find(e => e.tab === 'gdrive');
    expect(gdrive?.keywords).toContain('oauth');
  });
});
