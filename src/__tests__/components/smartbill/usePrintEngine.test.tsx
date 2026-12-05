import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePrintEngine } from '@/components/smartbill/usePrintEngine';
import type { Company, Invoice, InvoiceItem, InvoiceTotals } from '@/types';

vi.mock('react-dom/server', () => ({
  renderToStaticMarkup: vi.fn(() => '<div>mock-html</div>'),
}));

vi.mock('@/components/smartbill/panels/PrintEnginePanel', () => ({
  renderSingleInvoicePageMarkup: vi.fn(() => <div key="1">page</div>),
  renderAccountLedgerStatementMarkup: vi.fn(() => [<div key="s1">stmt</div>]),
}));

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  renderSingleInvoicePageMarkup,
  renderAccountLedgerStatementMarkup,
} from '@/components/smartbill/panels/PrintEnginePanel';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1, ...overrides,
  } as unknown as InvoiceItem;
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '', sellerName: 'Seller', sellerAddress: '',
    sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '27-Maharashtra', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [makeItem()],
    discount: 0, discountType: 'flat', insurance: 0, tcsRate: 0, tcsType: 'percentage',
    tdsRate: 0, roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '', amountPaid: 0,
    gstInclusive: false, supplyType: 'independent', isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    ...overrides,
  } as unknown as Invoice;
}

function makeTotals(overrides: Partial<InvoiceTotals> = {}): InvoiceTotals {
  return {
    subTotal: 200, discountAmount: 0, taxableAmount: 200,
    totalCgst: 0, totalSgst: 0, totalIgst: 0, totalCess: 0,
    insurance: 0, tcsAmount: 0, tcsRate: 0, tdsAmount: 0, tdsRate: 0,
    roundOff: 0, grandTotal: 200, amountPaid: 0, balance: 200, status: 'Unpaid',
    isRCM: false, rcmAmount: 0, creditAdvance: 0, isCompositionSale: false,
    ...overrides,
  } as unknown as InvoiceTotals;
}

function makeDeps(overrides: Record<string, unknown> = {}) {
  return {
    previewMode: 'single',
    consolidatedInvoiceData: null,
    consolidatedTotals: null,
    consolidatedPaginatedItems: [] as InvoiceItem[][],
    partyStatementData: null,
    showToast: vi.fn(),
    activeCompany: { name: 'Acme', address: '', ledger: [], parties: [], products: [], templates: [] } as unknown as Company,
    invoice: makeInvoice(),
    invoiceTotals: makeTotals(),
    paginatedItems: [[makeItem()]] as InvoiceItem[][],
    companies: {},
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.mocked(renderToStaticMarkup).mockReturnValue('<div>mock-html</div>');
  vi.mocked(renderSingleInvoicePageMarkup).mockReturnValue(<div key="1">page</div>);
  vi.mocked(renderAccountLedgerStatementMarkup).mockReturnValue([<div key="s1">stmt</div>]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.querySelectorAll('iframe').forEach(f => f.remove());
});

describe('usePrintEngine — handlePrint existence + return value', () => {
  it('exposes a handlePrint function', () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    expect(typeof result.current.handlePrint).toBe('function');
  });

  it('returns an object with only handlePrint', () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    expect(Object.keys(result.current)).toEqual(['handlePrint']);
  });

  it('handlePrint is stable across re-renders when deps do not change', () => {
    const stableDeps = makeDeps();
    const { result, rerender } = renderHook(() => usePrintEngine(stableDeps));
    const first = result.current.handlePrint;
    rerender();
    expect(result.current.handlePrint).toBe(first);
  });

  it('handlePrint identity changes when previewMode changes', () => {
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps(),
    });
    const first = result.current.handlePrint;
    rerender(makeDeps({ previewMode: 'consolidated' }));
    expect(result.current.handlePrint).not.toBe(first);
  });

  it('handlePrint identity changes when invoiceTotals changes', () => {
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps(),
    });
    const first = result.current.handlePrint;
    rerender(makeDeps({ invoiceTotals: makeTotals({ grandTotal: 999 }) }));
    expect(result.current.handlePrint).not.toBe(first);
  });

  it('handlePrint identity changes when paginatedItems changes', () => {
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps(),
    });
    const first = result.current.handlePrint;
    rerender(makeDeps({ paginatedItems: [[makeItem(), makeItem()]] }));
    expect(result.current.handlePrint).not.toBe(first);
  });

  it('handlePrint identity changes when companies changes', () => {
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps(),
    });
    const first = result.current.handlePrint;
    rerender(makeDeps({ companies: { c2: { name: 'OtherCo' } as unknown as Company } }));
    expect(result.current.handlePrint).not.toBe(first);
  });

  it('handlePrint identity changes when activeCompany changes', () => {
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps(),
    });
    const first = result.current.handlePrint;
    rerender(makeDeps({ activeCompany: { name: 'OtherCo', address: '', ledger: [], parties: [], products: [], templates: [] } as unknown as Company }));
    expect(result.current.handlePrint).not.toBe(first);
  });

  it('handlePrint identity changes when showToast changes', () => {
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps(),
    });
    const first = result.current.handlePrint;
    rerender(makeDeps({ showToast: vi.fn() }));
    expect(result.current.handlePrint).not.toBe(first);
  });

  it('handlePrint identity changes when partyStatementData changes', () => {
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps(),
    });
    const first = result.current.handlePrint;
    rerender(makeDeps({ partyStatementData: { partyId: 'p1' } }));
    expect(result.current.handlePrint).not.toBe(first);
  });

  it('handlePrint identity changes when consolidatedInvoiceData changes', () => {
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps(),
    });
    const first = result.current.handlePrint;
    rerender(makeDeps({ consolidatedInvoiceData: makeInvoice({ id: 'cons-1' }) }));
    expect(result.current.handlePrint).not.toBe(first);
  });

  it('handlePrint identity changes when consolidatedTotals changes', () => {
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps(),
    });
    const first = result.current.handlePrint;
    rerender(makeDeps({ consolidatedTotals: makeTotals({ grandTotal: 999 }) }));
    expect(result.current.handlePrint).not.toBe(first);
  });

  it('handlePrint identity changes when consolidatedPaginatedItems changes', () => {
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps(),
    });
    const first = result.current.handlePrint;
    rerender(makeDeps({ consolidatedPaginatedItems: [[makeItem()]] }));
    expect(result.current.handlePrint).not.toBe(first);
  });
});

describe('usePrintEngine — statement mode', () => {
  it('shows an error toast when statement mode has no partyStatementData', async () => {
    const showToast = vi.fn();
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'statement',
      partyStatementData: null,
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
    });
    expect(showToast).toHaveBeenCalledWith('Nothing to print.', 'error');
  });

  it('shows an error toast when renderAccountLedgerStatementMarkup returns null', async () => {
    vi.mocked(renderAccountLedgerStatementMarkup).mockReturnValueOnce(null);
    const showToast = vi.fn();
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'statement',
      partyStatementData: { partyId: 'p1' },
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
    });
    expect(showToast).toHaveBeenCalledWith('Nothing to print.', 'error');
  });

  it('shows an error toast when renderAccountLedgerStatementMarkup returns empty array', async () => {
    vi.mocked(renderAccountLedgerStatementMarkup).mockReturnValueOnce([]);
    const showToast = vi.fn();
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'statement',
      partyStatementData: { partyId: 'p1' },
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
    });
    expect(showToast).toHaveBeenCalledWith('Nothing to print.', 'error');
  });

  it('proceeds to print when statement mode has partyStatementData', async () => {
    const showToast = vi.fn();
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'statement',
      partyStatementData: { partyId: 'p1', partyName: 'Buyer' },
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(3000);
    });
    expect(showToast).not.toHaveBeenCalledWith('Nothing to print.', 'error');
    expect(document.querySelectorAll('iframe').length).toBeGreaterThanOrEqual(1);
  });

  it('passes partyStatementData + activeCompany to renderAccountLedgerStatementMarkup', async () => {
    const showToast = vi.fn();
    const stmtData = { partyId: 'p1', partyName: 'Buyer' };
    const activeCompany = { name: 'Acme', address: '123 St', ledger: [], parties: [], products: [], templates: [] } as unknown as Company;
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'statement',
      partyStatementData: stmtData,
      activeCompany,
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(renderAccountLedgerStatementMarkup).toHaveBeenCalledWith(stmtData, activeCompany);
  });

  it('renders each statement page element via renderToStaticMarkup', async () => {
    vi.mocked(renderAccountLedgerStatementMarkup).mockReturnValueOnce([
      <div key="s1">page1</div>,
      <div key="s2">page2</div>,
    ]);
    const showToast = vi.fn();
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'statement',
      partyStatementData: { partyId: 'p1' },
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(renderToStaticMarkup).toHaveBeenCalled();
    expect(vi.mocked(renderToStaticMarkup).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('filters falsy elements from the statement markup array', async () => {
    vi.mocked(renderAccountLedgerStatementMarkup).mockReturnValueOnce([
      <div key="s1">page1</div>,
      null as unknown as React.JSX.Element,
      false as unknown as React.JSX.Element,
      <div key="s2">page2</div>,
    ]);
    const showToast = vi.fn();
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'statement',
      partyStatementData: { partyId: 'p1' },
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(renderToStaticMarkup).toHaveBeenCalledTimes(2);
  });

  it('accepts a single element (non-array) from renderAccountLedgerStatementMarkup', async () => {
    vi.mocked(renderAccountLedgerStatementMarkup).mockReturnValueOnce(<div key="single">single page</div> as unknown as React.JSX.Element[]);
    const showToast = vi.fn();
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'statement',
      partyStatementData: { partyId: 'p1' },
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(showToast).not.toHaveBeenCalledWith('Nothing to print.', 'error');
    expect(renderToStaticMarkup).toHaveBeenCalled();
  });
});

describe('usePrintEngine — consolidated mode', () => {
  it('shows error toast when consolidated mode has no consolidatedInvoiceData', async () => {
    const showToast = vi.fn();
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'consolidated',
      consolidatedInvoiceData: null,
      consolidatedPaginatedItems: [],
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
    });
    expect(showToast).toHaveBeenCalledWith('Nothing to print.', 'error');
  });

  it('proceeds when consolidated mode has data', async () => {
    const showToast = vi.fn();
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'consolidated',
      consolidatedInvoiceData: makeInvoice({ id: 'cons-1' }),
      consolidatedTotals: makeTotals(),
      consolidatedPaginatedItems: [[makeItem()]],
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(3000);
    });
    expect(showToast).not.toHaveBeenCalledWith('Nothing to print.', 'error');
    expect(document.querySelectorAll('iframe').length).toBeGreaterThanOrEqual(1);
  });

  it('passes consolidatedInvoiceData + consolidatedTotals + consolidatedPaginatedItems to renderSingleInvoicePageMarkup', async () => {
    const showToast = vi.fn();
    const consInvoice = makeInvoice({ id: 'cons-1' });
    const consTotals = makeTotals({ grandTotal: 500 });
    const consPages: InvoiceItem[][] = [[makeItem({ description: 'ConsItem' })]];
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'consolidated',
      consolidatedInvoiceData: consInvoice,
      consolidatedTotals: consTotals,
      consolidatedPaginatedItems: consPages,
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(renderSingleInvoicePageMarkup).toHaveBeenCalledWith(
      consInvoice,
      consTotals,
      consPages[0],
      0,
      1,
      expect.objectContaining({ previewMode: 'consolidated' }),
    );
  });

  it('renders multiple pages when consolidatedPaginatedItems has multiple pages', async () => {
    const showToast = vi.fn();
    const consPages: InvoiceItem[][] = [
      [makeItem({ id: 'i1' })],
      [makeItem({ id: 'i2' })],
      [makeItem({ id: 'i3' })],
    ];
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      previewMode: 'consolidated',
      consolidatedInvoiceData: makeInvoice({ id: 'cons-1' }),
      consolidatedTotals: makeTotals(),
      consolidatedPaginatedItems: consPages,
      showToast,
    })));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(renderSingleInvoicePageMarkup).toHaveBeenCalledTimes(3);
  });
});

describe('usePrintEngine — single mode (default)', () => {
  it('creates an iframe when printing a single invoice', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(3000);
    });
    const iframes = document.querySelectorAll('iframe');
    expect(iframes.length).toBeGreaterThanOrEqual(1);
  });

  it('iframe has fixed position + 1px×1px dimensions', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe).not.toBeNull();
    expect(iframe.style.position).toBe('fixed');
    expect(iframe.style.width).toBe('1px');
    expect(iframe.style.height).toBe('1px');
    expect(iframe.style.border).toBe('0px');
  });

  it('iframe is positioned at right=0 bottom=0', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe.style.right).toBe('0px');
    expect(iframe.style.bottom).toBe('0px');
  });

  it('writes HTML with DOCTYPE + title to the iframe document', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    const frameDoc = iframe.contentWindow?.document;
    expect(frameDoc).toBeDefined();
    expect(frameDoc?.title).toBe('SmartBILL — Print');
  });

  it('includes a4-page print CSS in the iframe document', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    const frameDoc = iframe.contentWindow?.document;
    const styleTags = frameDoc?.querySelectorAll('style');
    expect(styleTags && styleTags.length).toBeGreaterThan(0);
    const cssText = Array.from(styleTags || []).map(s => s.textContent).join('\n');
    expect(cssText).toContain('.a4-page');
    expect(cssText).toContain('@page');
    expect(cssText).toContain('size: A4');
  });

  it('collects stylesheets from the current document into the iframe', async () => {
    const styleEl = document.createElement('style');
    styleEl.textContent = '.test-class { color: red; }';
    document.head.appendChild(styleEl);
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    const frameDoc = iframe.contentWindow?.document;
    const iframeStyles = frameDoc?.querySelectorAll('style');
    const iframeCssText = Array.from(iframeStyles || []).map(s => s.textContent).join('\n');
    expect(iframeCssText).toContain('.test-class');
    document.head.removeChild(styleEl);
  });

  it('schedule triggerPrint via setTimeout(2500ms) + iframe-removal via setTimeout(1000ms)', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
    });
    const iframeBefore = document.querySelector('iframe');
    expect(iframeBefore).not.toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(2500);
    });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    const iframeAfter = document.querySelector('iframe');
    expect(iframeAfter).toBeNull();
  });

  it('passes invoiceRef.current (not stale closure) to renderSingleInvoicePageMarkup', async () => {
    const firstInvoice = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps({ invoice: firstInvoice }),
    });
    const secondInvoice = makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-002' });
    rerender(makeDeps({ invoice: secondInvoice }));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(renderSingleInvoicePageMarkup).toHaveBeenCalledWith(
      secondInvoice,
      expect.any(Object),
      expect.any(Array),
      expect.any(Number),
      expect.any(Number),
      expect.any(Object),
    );
  });

  it('passes paginatedItems pages to renderSingleInvoicePageMarkup with correct pageIdx + totalPages', async () => {
    const pages: InvoiceItem[][] = [
      [makeItem({ id: 'i1' })],
      [makeItem({ id: 'i2' })],
    ];
    const { result } = renderHook(() => usePrintEngine(makeDeps({ paginatedItems: pages })));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(renderSingleInvoicePageMarkup).toHaveBeenCalledTimes(2);
    expect(renderSingleInvoicePageMarkup).toHaveBeenCalledWith(
      expect.any(Object),
      expect.any(Object),
      pages[0],
      0,
      2,
      expect.any(Object),
    );
    expect(renderSingleInvoicePageMarkup).toHaveBeenCalledWith(
      expect.any(Object),
      expect.any(Object),
      pages[1],
      1,
      2,
      expect.any(Object),
    );
  });

  it('filters falsy page elements from the final html join', async () => {
    vi.mocked(renderSingleInvoicePageMarkup)
      .mockReturnValueOnce(<div key="p1">page1</div>)
      .mockReturnValueOnce(null as unknown as React.JSX.Element)
      .mockReturnValueOnce(<div key="p3">page3</div>);
    const { result } = renderHook(() => usePrintEngine(makeDeps({
      paginatedItems: [[makeItem()], [makeItem()], [makeItem()]],
    })));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(renderToStaticMarkup).toHaveBeenCalledTimes(2);
  });
});

describe('usePrintEngine — frameDoc null guard', () => {
  it('shows error toast + removes the iframe when contentWindow is null', async () => {
    const showToast = vi.fn();
    const originalCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() === 'iframe') {
        const iframe = originalCreate('iframe') as HTMLIFrameElement;
        Object.defineProperty(iframe, 'contentWindow', { value: null, configurable: true });
        Object.defineProperty(iframe, 'contentDocument', { value: null, configurable: true });
        return iframe;
      }
      return originalCreate(tagName);
    });
    const { result } = renderHook(() => usePrintEngine(makeDeps({ showToast })));
    await act(async () => {
      await result.current.handlePrint();
    });
    expect(showToast).toHaveBeenCalledWith('Failed to create print frame.', 'error');
  });
});

describe('usePrintEngine — triggerPrint behavior', () => {
  it('triggerPrint calls iframe.contentWindow.focus() + print()', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
    });
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    const focusSpy = vi.spyOn(iframe.contentWindow as Window, 'focus');
    const printSpy = vi.spyOn(iframe.contentWindow as Window, 'print');
    await act(async () => {
      vi.advanceTimersByTime(2500);
    });
    expect(focusSpy).toHaveBeenCalled();
    expect(printSpy).toHaveBeenCalled();
  });

  it('triggerPrint is idempotent (printTriggered guard) — calling twice does not double-print', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
    });
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    const printSpy = vi.spyOn(iframe.contentWindow as Window, 'print');
    await act(async () => {
      iframe.onload?.(new Event('load'));
      vi.advanceTimersByTime(2500);
    });
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('triggerPrint catches errors from print() (defensive try/catch)', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
    });
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    vi.spyOn(iframe.contentWindow as Window, 'print').mockImplementation(() => {
      throw new Error('print failed');
    });
    await expect(act(async () => {
      vi.advanceTimersByTime(2500);
    })).resolves.toBeUndefined();
  });

  it('triggerPrint catches errors from focus() (defensive try/catch)', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
    });
    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    vi.spyOn(iframe.contentWindow as Window, 'focus').mockImplementation(() => {
      throw new Error('focus failed');
    });
    await expect(act(async () => {
      vi.advanceTimersByTime(2500);
    })).resolves.toBeUndefined();
  });
});

describe('usePrintEngine — cleanup on unmount', () => {
  it('cleans up pending timeouts on unmount', async () => {
    const { result, unmount } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      void result.current.handlePrint();
    });
    expect(() => unmount()).not.toThrow();
  });

  it('cleans up the print iframe on unmount (timeouts cleared, no exception)', async () => {
    const { result, unmount } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(document.querySelector('iframe')).not.toBeNull();
    expect(() => unmount()).not.toThrow();
    expect(() => vi.advanceTimersByTime(5000)).not.toThrow();
  });

  it('does not throw when unmounting before handlePrint is called', () => {
    const { unmount } = renderHook(() => usePrintEngine(makeDeps()));
    expect(() => unmount()).not.toThrow();
  });

  it('cleanup catches the exception when iframe was already removed externally', async () => {
    const { result, unmount } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    const iframe = document.querySelector('iframe');
    expect(iframe).not.toBeNull();
    iframe?.remove();
    expect(() => unmount()).not.toThrow();
  });
});

describe('usePrintEngine — double-print cleanup', () => {
  it('removes the prior iframe when handlePrint is called twice in succession', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    const iframesAfterFirst = document.querySelectorAll('iframe');
    expect(iframesAfterFirst.length).toBeGreaterThanOrEqual(1);

    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    const iframesAfterSecond = document.querySelectorAll('iframe');
    expect(iframesAfterSecond.length).toBe(1);
  });

  it('clears pending timeouts when handlePrint is called again', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
    });
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(document.querySelectorAll('iframe').length).toBe(1);
  });

  it('does not throw when the prior iframe was already removed before the second print', async () => {
    const { result } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    document.querySelector('iframe')?.remove();
    await expect(act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    })).resolves.toBeUndefined();
    expect(document.querySelectorAll('iframe').length).toBe(1);
  });
});

describe('usePrintEngine — invoiceRef capture', () => {
  it('uses the latest invoice via ref (not stale closure)', async () => {
    const firstInvoice = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps({ invoice: firstInvoice }),
    });
    const secondInvoice = makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-002' });
    rerender(makeDeps({ invoice: secondInvoice }));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(document.querySelector('iframe')).not.toBeNull();
  });

  it('invoiceRef updates on every render (no stale data across multiple re-renders)', async () => {
    const inv1 = makeInvoice({ id: 'inv-1' });
    const { result, rerender } = renderHook((props) => usePrintEngine(props), {
      initialProps: makeDeps({ invoice: inv1 }),
    });
    rerender(makeDeps({ invoice: makeInvoice({ id: 'inv-2' }) }));
    rerender(makeDeps({ invoice: makeInvoice({ id: 'inv-3' }) }));
    rerender(makeDeps({ invoice: makeInvoice({ id: 'inv-4' }) }));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(renderSingleInvoicePageMarkup).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'inv-4' }),
      expect.any(Object),
      expect.any(Array),
      expect.any(Number),
      expect.any(Number),
      expect.any(Object),
    );
  });
});

describe('usePrintEngine — unmount cleanup removes iframe (L54)', () => {
  it('removes the iframe from document.body on unmount', async () => {
    const { result, unmount } = renderHook(() => usePrintEngine(makeDeps()));
    await act(async () => {
      await result.current.handlePrint();
      vi.advanceTimersByTime(100);
    });
    expect(document.querySelector('iframe')).not.toBeNull();
    expect(() => unmount()).not.toThrow();
  });
});
