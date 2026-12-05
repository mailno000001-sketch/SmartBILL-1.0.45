import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useInterStateAutoRebalance } from '@/components/smartbill/panels/editor/useInterStateAutoRebalance';
import type { InvoiceItem } from '@/types';
import type { EditorInvoice } from '@/components/smartbill/panels/editor/editorTypes';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0,
    ...overrides,
  } as unknown as InvoiceItem;
}

function makeInvoice(overrides: Partial<EditorInvoice> = {}): EditorInvoice {
  return {
    id: 'inv-1',
    transactionType: 'sale',
    invoiceNumber: 'INV-001',
    sellerGst: '27AAACA1234A1Z2',  
    placeOfSupply: '27-Maharashtra',
    items: [makeItem()],
    fields: {
      placeOfSupply: true, modeOfTransport: false, insurance: true,
      tcs: true, discount: true, pan: true, udyam: false, tds: true,
    } as never,
    ...overrides,
  } as unknown as EditorInvoice;
}

describe('useInterStateAutoRebalance — guards / no-op cases', () => {
  it('does not call setInvoice when interState is null (GSTIN incomplete)', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({ sellerGst: 'INVALID', placeOfSupply: '' });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(600); });
    expect(setInvoice).not.toHaveBeenCalled();
  });

  it('does not call setInvoice when sellerGst is between 1 and 15 chars', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA', placeOfSupply: '29-Karnataka',
      items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })],
    });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(600); });
    expect(setInvoice).not.toHaveBeenCalled();
  });

  it('does not change items when intra-state combo is already correct (no flip)', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '27-Maharashtra',
      items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })],
    });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(600); });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    const updater = setInvoice.mock.calls[0][0];
    const prev = invoice;
    const next = updater(prev);
    expect(next).toBe(prev); 
  });

  it('returns prev unchanged when items are empty', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '29-Karnataka',
      items: [],
    });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(600); });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    const updater = setInvoice.mock.calls[0][0];
    const prev = invoice;
    expect(updater(prev)).toBe(prev);
  });

  it('does not rebalance mixed-tax items (cgst+sgst+igst all > 0)', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '29-Karnataka',
      items: [makeItem({ cgst: 5, sgst: 5, igst: 12 })],
    });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(600); });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    const updater = setInvoice.mock.calls[0][0];
    const prev = invoice;
    expect(updater(prev)).toBe(prev);
  });

  it('debounces 500ms before applying the rebalance', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '29-Karnataka',
      items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })],
    });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(499); });
    expect(setInvoice).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2); });
    expect(setInvoice).toHaveBeenCalled();
  });
});

describe('useInterStateAutoRebalance — inter-state → IGST', () => {
  it('flips CGST+SGST to IGST when inter-state becomes true', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '29-Karnataka',
      items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })],
    });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(600); });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    const prevArg = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '29-Karnataka',
      items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })],
    });
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(prevArg);
    expect(next.items[0].cgst).toBe(0);
    expect(next.items[0].sgst).toBe(0);
    expect(next.items[0].igst).toBe(18); 
  });

  it('flips CGST+SGST to IGST on the second item too', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'i1', cgst: 5, sgst: 5, igst: 0 }),
        makeItem({ id: 'i2', cgst: 18, sgst: 18, igst: 0 }),
      ],
    });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(600); });
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(invoice);
    expect(next.items[0].igst).toBe(10);
    expect(next.items[1].igst).toBe(36);
  });

  it('preserves the prev invoice object identity when items already match inter-state', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '29-Karnataka',
      items: [makeItem({ cgst: 0, sgst: 0, igst: 18 })],
    });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(600); });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    const updater = setInvoice.mock.calls[0][0];
    expect(updater(invoice)).toBe(invoice);
  });

  it('only flips items with cgst+sgst and igst===0 (leaves others alone)', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'i1', cgst: 9, sgst: 9, igst: 0 }),
        makeItem({ id: 'i2', cgst: 0, sgst: 0, igst: 18 }),
        makeItem({ id: 'i3', cgst: 0, sgst: 0, igst: 0 }),
      ],
    });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(600); });
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(invoice);
    expect(next.items[0].igst).toBe(18);
    expect(next.items[0].cgst).toBe(0);
    expect(next.items[1].igst).toBe(18); 
    expect(next.items[2].igst).toBe(0); 
  });
});

describe('useInterStateAutoRebalance — intra-state → CGST+SGST', () => {
  it('splits IGST into CGST+SGST when inter-state becomes false', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '27-Maharashtra',
      items: [makeItem({ cgst: 0, sgst: 0, igst: 18 })],
    });
    const { rerender } = renderHook(
      ({ inv }) => useInterStateAutoRebalance(inv, setInvoice),
      {
        initialProps: {
          inv: {
            ...invoice,
            placeOfSupply: '29-Karnataka',
            items: [makeItem({ cgst: 0, sgst: 0, igst: 18 })],
          } as EditorInvoice,
        },
      },
    );
    act(() => { vi.advanceTimersByTime(600); });
    setInvoice.mockClear();
    rerender({ inv: invoice });
    act(() => { vi.advanceTimersByTime(600); });
    const prev = {
      ...invoice,
      items: [makeItem({ cgst: 0, sgst: 0, igst: 18 })],
    } as EditorInvoice;
    const next = setInvoice.mock.calls[0][0](prev);
    expect(next.items[0].cgst).toBe(9);
    expect(next.items[0].sgst).toBe(9);
    expect(next.items[0].igst).toBe(0);
  });

  it('does not split when only CGST is set without SGST (no match for the split branch)', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '27-Maharashtra',
      items: [makeItem({ cgst: 18, sgst: 0, igst: 0 })],
    });
    renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    act(() => { vi.advanceTimersByTime(600); });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    const updater = setInvoice.mock.calls[0][0];
    expect(updater(invoice)).toBe(invoice); 
  });
});

describe('useInterStateAutoRebalance — cleanup', () => {
  it('clears the debounce timer on unmount', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '29-Karnataka',
      items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })],
    });
    const { unmount } = renderHook(() => useInterStateAutoRebalance(invoice, setInvoice));
    unmount();
    act(() => { vi.advanceTimersByTime(600); });
    expect(setInvoice).not.toHaveBeenCalled();
  });

  it('cancels the in-flight timer when the GST combo changes again before fire', () => {
    const setInvoice = vi.fn();
    const { rerender } = renderHook(
      ({ inv }) => useInterStateAutoRebalance(inv, setInvoice),
      {
        initialProps: {
          inv: makeInvoice({
            sellerGst: '27AAACA1234A1Z2', placeOfSupply: '29-Karnataka',
            items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })],
          }),
        },
      },
    );
    act(() => { vi.advanceTimersByTime(200); });
    rerender({
      inv: makeInvoice({
        sellerGst: '27AAACA1234A1Z2', placeOfSupply: '27-Maharashtra',
        items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })],
      }),
    });
    act(() => { vi.advanceTimersByTime(600); });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    const updater = setInvoice.mock.calls[0][0];
    const prev = makeInvoice({
      sellerGst: '27AAACA1234A1Z2', placeOfSupply: '27-Maharashtra',
      items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })],
    });
    expect(updater(prev)).toBe(prev);
  });
});
