import { describe, it, expect } from 'vitest';
import {
  FILING_KEY,
  MONTH_LABELS,
  PRIMARY_GST_TABS,
} from '@/components/smartbill/panels/gst/gstReportsConstants';

describe('gstReportsConstants — FILING_KEY', () => {
  it('equals "smartbill_filing_status"', () => {
    expect(FILING_KEY).toBe('smartbill_filing_status');
  });

  it('is a non-empty string', () => {
    expect(typeof FILING_KEY).toBe('string');
    expect(FILING_KEY.length).toBeGreaterThan(0);
  });
});

describe('gstReportsConstants — MONTH_LABELS', () => {
  it('has exactly 12 entries (one per Indian FY month)', () => {
    expect(MONTH_LABELS).toHaveLength(12);
  });

  it('starts with April (Apr)', () => {
    expect(MONTH_LABELS[0]).toBe('Apr');
  });

  it('ends with March (Mar)', () => {
    expect(MONTH_LABELS[11]).toBe('Mar');
  });

  it('orders months April → March (Indian FY sequence)', () => {
    const expected = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
    expect(MONTH_LABELS).toEqual(expected);
  });

  it('contains the middle month "Sep" at index 5', () => {
    expect(MONTH_LABELS[5]).toBe('Sep');
  });

  it('each label is a 3-character string', () => {
    MONTH_LABELS.forEach(label => {
      expect(label).toHaveLength(3);
      expect(typeof label).toBe('string');
    });
  });
});

describe('gstReportsConstants — PRIMARY_GST_TABS', () => {
  it('has exactly 17 tabs (flat list — no More dropdown)', () => {
    expect(PRIMARY_GST_TABS).toHaveLength(17);
  });

  it('first tab is "summary"', () => {
    expect(PRIMARY_GST_TABS[0].id).toBe('summary');
    expect(PRIMARY_GST_TABS[0].label).toBe('Summary');
  });

  it('last tab is "refund" (the former last More-menu item)', () => {
    expect(PRIMARY_GST_TABS[PRIMARY_GST_TABS.length - 1].id).toBe('refund');
  });

  it('includes gstr1, gstr3b, gstr2b, reconciliation, gstr9, gstr9c, filing tabs', () => {
    const ids = PRIMARY_GST_TABS.map(t => t.id);
    expect(ids).toContain('gstr1');
    expect(ids).toContain('gstr3b');
    expect(ids).toContain('gstr2b');
    expect(ids).toContain('reconciliation');
    expect(ids).toContain('gstr9');
    expect(ids).toContain('gstr9c');
    expect(ids).toContain('filing');
  });

  it('includes every former More-dropdown tab (gstr1a…refund)', () => {
    const ids = PRIMARY_GST_TABS.map(t => t.id);
    ['gstr1a', 'gstr4', 'gstr6', 'gstr7', 'gstr8', 'gstr10', 'hsn', 'itc', 'refund'].forEach(id => {
      expect(ids).toContain(id);
    });
  });

  it('every tab has the three required fields (id, label, icon)', () => {
    PRIMARY_GST_TABS.forEach(tab => {
      expect(tab).toHaveProperty('id');
      expect(tab).toHaveProperty('label');
      expect(tab).toHaveProperty('icon');
      expect(typeof tab.id).toBe('string');
      expect(typeof tab.label).toBe('string');
      expect(typeof tab.icon).toBe('string');
    });
  });

  it('tab IDs are unique', () => {
    const ids = PRIMARY_GST_TABS.map(t => t.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  it('tab labels are unique', () => {
    const labels = PRIMARY_GST_TABS.map(t => t.label);
    const uniqueLabels = new Set(labels);
    expect(uniqueLabels.size).toBe(labels.length);
  });

  it('the Summary tab uses the "table-columns" icon', () => {
    expect(PRIMARY_GST_TABS[0].icon).toBe('table-columns');
  });

  it('the gstr1 tab uses the "file-text" icon', () => {
    const gstr1 = PRIMARY_GST_TABS.find(t => t.id === 'gstr1');
    expect(gstr1?.icon).toBe('file-text');
  });

  it('the reconciliation tab uses the "arrows-rotate" icon', () => {
    const rec = PRIMARY_GST_TABS.find(t => t.id === 'reconciliation');
    expect(rec?.icon).toBe('arrows-rotate');
  });

  it('the filing tab uses the "list-check" icon', () => {
    const filing = PRIMARY_GST_TABS.find(t => t.id === 'filing');
    expect(filing?.icon).toBe('list-check');
  });
});
