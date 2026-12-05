import { describe, it, expect } from 'vitest';
import { createTrigramIndex } from '@/utils/search-index';

interface Rec { id: string; name: string; tags: string[] }

const records: Rec[] = [
  { id: '1', name: 'Alice Sharma', tags: ['admin', 'vip'] },
  { id: '2', name: 'Bob Verma', tags: ['customer'] },
  { id: '3', name: 'Charlie Sharma', tags: ['vendor'] },
];

const extractor = (r: Rec) => [r.name, ...r.tags];

describe('createTrigramIndex', () => {
  it('returns all records for empty query', () => {
    const idx = createTrigramIndex(records, extractor);
    expect(idx.search('')).toHaveLength(3);
  });

  it('matches by trigram overlap (3+ chars)', () => {
    const idx = createTrigramIndex(records, extractor);
    const r = idx.search('sharma');
    expect(r.length).toBe(2);
  });

  it('falls back to substring for queries < 3 chars', () => {
    const idx = createTrigramIndex(records, extractor);
    const r = idx.search('al');
    expect(r.length).toBe(1);
    expect(r[0].id).toBe('1');
  });

  it('returns empty when no trigram matches', () => {
    const idx = createTrigramIndex(records, extractor);
    expect(idx.search('zzzzzz')).toHaveLength(0);
  });

  it('matches across multiple fields (trigram)', () => {
    const idx = createTrigramIndex(records, extractor);
    expect(idx.search('admin').length).toBe(1);
  });

  it('rebuild updates the trigram index', () => {
    const idx = createTrigramIndex(records, extractor);
    idx.rebuild([{ id: '5', name: 'Eve', tags: [] }], extractor);
    expect(idx.search('eve').length).toBe(1);
    expect(idx.search('alice').length).toBe(0);
  });

  it('handles records with empty fields', () => {
    const idx = createTrigramIndex([{ id: '1', name: '', tags: [] }], extractor);
    expect(idx.search('test')).toHaveLength(0);
  });

  it('matches partial word', () => {
    const idx = createTrigramIndex(records, extractor);
    const r = idx.search('lice');
    expect(r.length).toBe(1);
    expect(r[0].id).toBe('1');
  });

  it('matches vendor tag', () => {
    const idx = createTrigramIndex(records, extractor);
    expect(idx.search('vendor').length).toBe(1);
  });

  it('skips null fields during short-query (sub-3-char) trigram fallback', () => {
    type RecWithNull = { id: string; name: string; tags: (string | null)[] };
    const recs: RecWithNull[] = [
      { id: '1', name: 'Alice', tags: [null, 'admin'] }, 
      { id: '2', name: 'Bob',   tags: [null] },           
    ];
    const ext = (r: RecWithNull) => [r.name, ...r.tags] as unknown as string[];
    const idx = createTrigramIndex<RecWithNull>(recs, ext);
    const r = idx.search('al');
    expect(r.map(x => x.id)).toEqual(['1']);
  });

  it('skips null fields during trigram-candidate-set verification', () => {
    type RecWithNull = { id: string; name: string; tags: (string | null)[] };
    const recs: RecWithNull[] = [
      { id: '1', name: 'Alice Sharma', tags: [null] },
      { id: '2', name: 'Bob Verma',    tags: [null] },
    ];
    const ext = (r: RecWithNull) => [null, r.name, ...r.tags] as unknown as string[];
    const idx = createTrigramIndex<RecWithNull>(recs, ext);
    const r = idx.search('sharma');
    expect(r.map(x => x.id)).toEqual(['1']);
  });

  it('handles extractor returning undefined/empty for all fields', () => {
    type RecEmpty = { id: string; name: string | null; tags: (string | undefined)[] };
    const recs: RecEmpty[] = [
      { id: 'x', name: null, tags: [undefined, ''] },
    ];
    const ext = (r: RecEmpty) => [r.name, ...r.tags] as unknown as string[];
    const idx = createTrigramIndex<RecEmpty>(recs, ext);
    expect(idx.search('ab')).toHaveLength(0);
    expect(idx.search('abcde')).toHaveLength(0);
  });

  it('REMEDIATION P2.6: "inv1001" finds "INV-1001" (punctuation stripped on both sides)', () => {
    type InvRec = { id: string; invoiceNumber: string };
    const recs: InvRec[] = [{ id: 'i1', invoiceNumber: 'INV-1001' }];
    const idx = createTrigramIndex<InvRec>(recs, r => [r.invoiceNumber]);
    const r = idx.search('inv1001');
    expect(r.map(x => x.id)).toEqual(['i1']);
  });

  it('AUDIT FIX (F4): a 3-char query whose NORMALIZED form is < 3 chars takes the substring fallback', () => {
    type InvRec = { id: string; invoiceNumber: string };
    const recs: InvRec[] = [
      { id: 'i1', invoiceNumber: 'AB-1001' },
      { id: 'i2', invoiceNumber: 'ZZ-9001' },
    ];
    const idx = createTrigramIndex<InvRec>(recs, r => [r.invoiceNumber]);
    expect(idx.search('ab-').map(x => x.id)).toEqual(['i1']);
    expect(idx.search('ab').map(x => x.id)).toEqual(['i1']);
  });

  it('REMEDIATION P2.6: "acme" finds "Acme & Co." (specials stripped)', () => {
    type PartyRec = { id: string; name: string };
    const recs: PartyRec[] = [{ id: 'p1', name: 'Acme & Co.' }, { id: 'p2', name: 'Beta LLC' }];
    const idx = createTrigramIndex<PartyRec>(recs, r => [r.name]);
    const r = idx.search('acme');
    expect(r.map(x => x.id)).toEqual(['p1']);
  });

  it('REMEDIATION P2.6: exact-match queries still work (no behavior regression)', () => {
    type PartyRec = { id: string; name: string };
    const recs: PartyRec[] = [
      { id: 'p1', name: 'Acme & Co.' },
      { id: 'p2', name: 'Alice Sharma' },
      { id: 'p3', name: 'Bob Verma' },
    ];
    const idx = createTrigramIndex<PartyRec>(recs, r => [r.name]);
    expect(idx.search('Alice Sharma').map(x => x.id)).toEqual(['p2']);
    expect(idx.search('Acme & Co.').map(x => x.id)).toEqual(['p1']);
    expect(idx.search('INV-1001')).toHaveLength(0);
    expect(idx.search('zzzzzz')).toHaveLength(0);
  });
});
