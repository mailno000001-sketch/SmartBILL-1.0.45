import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import React from 'react';
import DesktopLinkBridge from '@/components/smartbill/DesktopLinkBridge';
import { isDesktop, tryOpenViaShell } from '@/lib/tauri';

vi.mock('@/lib/tauri', () => ({
  isDesktop: vi.fn(() => false),
  tryOpenViaShell: vi.fn(() => Promise.resolve(true)),
}));

const mockIsDesktop = vi.mocked(isDesktop);
const mockTryOpenViaShell = vi.mocked(tryOpenViaShell);

const realWindowOpen = window.open;

beforeEach(() => {
  mockIsDesktop.mockReset().mockReturnValue(false);
  mockTryOpenViaShell.mockReset().mockResolvedValue(true);
  document.body.innerHTML = '';
});

afterEach(() => {
  window.open = realWindowOpen;
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function addAnchor(href: string, text = 'link'): HTMLAnchorElement {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = text;
  document.body.appendChild(a);
  return a;
}

describe('DesktopLinkBridge — render + browser no-op', () => {
  it('renders null (mount-once bridge, no DOM footprint)', () => {
    const { container } = render(<DesktopLinkBridge />);
    expect(container.firstChild).toBeNull();
  });

  it('in a plain browser (isDesktop=false) clicking an external anchor is NOT intercepted', () => {
    mockIsDesktop.mockReturnValue(false);
    render(<DesktopLinkBridge />);
    const a = addAnchor('https://example.com/keys');
    fireEvent.click(a);
    expect(mockTryOpenViaShell).not.toHaveBeenCalled();
    expect(document.querySelector('a')).toBe(a);
  });

  it('in a plain browser window.open is NOT patched (blank URLs stay native)', () => {
    mockIsDesktop.mockReturnValue(false);
    const spy = vi.fn();
    window.open = spy as unknown as typeof window.open;
    render(<DesktopLinkBridge />);
    expect(window.open).toBe(spy); 
    window.open = realWindowOpen;
  });
});

describe('DesktopLinkBridge — external anchor click interception (desktop)', () => {
  beforeEach(() => {
    mockIsDesktop.mockReturnValue(true);
  });

  it('prevents default + hands the URL to the system browser', () => {
    render(<DesktopLinkBridge />);
    const a = addAnchor('https://aiproxy.google.dev/gemini-api');
    const returns = fireEvent.click(a); 
    expect(returns).toBe(false);
    expect(mockTryOpenViaShell).toHaveBeenCalledTimes(1);
    expect(mockTryOpenViaShell).toHaveBeenCalledWith('https://aiproxy.google.dev/gemini-api');
  });

  it('intercepts clicks on a CHILD element of the anchor (closest("a[href]") resolution)', () => {
    render(<DesktopLinkBridge />);
    const a = addAnchor('https://gst.gov.in', 'gst portal');
    const span = document.createElement('span');
    span.textContent = 'inner text';
    a.appendChild(span);
    const returns = fireEvent.click(span);
    expect(returns).toBe(false);
    expect(mockTryOpenViaShell).toHaveBeenCalledWith('https://gst.gov.in');
  });

  it('intercepts anchors WITHOUT target=_blank too (WebView2 cancels those as well)', () => {
    render(<DesktopLinkBridge />);
    const a = addAnchor('https://example.com/no-target');
    expect(a.getAttribute('target')).toBeNull();
    const returns = fireEvent.click(a);
    expect(returns).toBe(false);
    expect(mockTryOpenViaShell).toHaveBeenCalledWith('https://example.com/no-target');
  });

  it('intercepts http:// URLs (not just https)', () => {
    render(<DesktopLinkBridge />);
    const returns = fireEvent.click(addAnchor('http://insecure.example.com'));
    expect(returns).toBe(false);
    expect(mockTryOpenViaShell).toHaveBeenCalledWith('http://insecure.example.com');
  });

  it('does NOT intercept app-internal hash links', () => {
    render(<DesktopLinkBridge />);
    const returns = fireEvent.click(addAnchor('#main-content'));
    expect(returns).toBe(true); 
    expect(mockTryOpenViaShell).not.toHaveBeenCalled();
  });

  it('does NOT intercept relative path links', () => {
    render(<DesktopLinkBridge />);
    const returns = fireEvent.click(addAnchor('/download'));
    expect(returns).toBe(true);
    expect(mockTryOpenViaShell).not.toHaveBeenCalled();
  });

  it('does NOT intercept non-http schemes (mailto:)', () => {
    render(<DesktopLinkBridge />);
    const returns = fireEvent.click(addAnchor('mailto:support@smartbill.app'));
    expect(returns).toBe(true);
    expect(mockTryOpenViaShell).not.toHaveBeenCalled();
  });

  it('does NOT intercept blob: / data: links (download flows keep native behaviour)', () => {
    render(<DesktopLinkBridge />);
    expect(fireEvent.click(addAnchor('blob:https://example.com/uuid'))).toBe(true);
    expect(fireEvent.click(addAnchor('data:text/plain,hello'))).toBe(true);
    expect(mockTryOpenViaShell).not.toHaveBeenCalled();
  });

  it('does NOT intercept clicks on elements that are not inside an anchor', () => {
    render(<DesktopLinkBridge />);
    const div = document.createElement('div');
    div.textContent = 'plain div';
    document.body.appendChild(div);
    expect(fireEvent.click(div)).toBe(true);
    expect(mockTryOpenViaShell).not.toHaveBeenCalled();
  });

  it('skips clicks that are ALREADY defaultPrevented (respects earlier handlers)', () => {
    render(<DesktopLinkBridge />);
    const a = addAnchor('https://example.com/pre-prevented');
    const e = new MouseEvent('click', { bubbles: true, cancelable: true });
    e.preventDefault(); 
    a.dispatchEvent(e);
    expect(mockTryOpenViaShell).not.toHaveBeenCalled();
  });

  it('removes the click interceptor on unmount', () => {
    const { unmount } = render(<DesktopLinkBridge />);
    unmount();
    const returns = fireEvent.click(addAnchor('https://example.com/after-unmount'));
    expect(returns).toBe(true);
    expect(mockTryOpenViaShell).not.toHaveBeenCalled();
  });
});

describe('DesktopLinkBridge — window.open patch (desktop)', () => {
  beforeEach(() => {
    mockIsDesktop.mockReturnValue(true);
  });

  it('window.open(http-url) delegates to the system browser + returns null', () => {
    render(<DesktopLinkBridge />);
    const result = window.open('https://example.com/docs');
    expect(result).toBeNull();
    expect(mockTryOpenViaShell).toHaveBeenCalledWith('https://example.com/docs');
  });

  it('window.open(URL object) resolves the href before deciding', () => {
    render(<DesktopLinkBridge />);
    const result = window.open(new URL('https://example.com/url-object'));
    expect(result).toBeNull();
    expect(mockTryOpenViaShell).toHaveBeenCalledWith('https://example.com/url-object');
  });

  it('window.open("") returns the hidden-iframe print shim (not null)', () => {
    const { container } = render(<DesktopLinkBridge />);
    expect(container.firstChild).toBeNull();
    const w = window.open('');
    expect(w).not.toBeNull();
    const iframe = document.body.querySelector(
      'iframe[title="SmartBILL print preview"]',
    ) as HTMLIFrameElement | null;
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute('aria-hidden')).toBe('true');
    expect(iframe?.style.width).toBe('1px');
    expect(iframe?.style.height).toBe('1px');
  });

  it('window.open("about:blank") also returns the print shim', () => {
    render(<DesktopLinkBridge />);
    expect(window.open('about:blank')).not.toBeNull();
  });

  it('the shim implements the print-flow API surface (write/close/focus/print/close + onload)', () => {
    render(<DesktopLinkBridge />);
    const w = window.open('') as unknown as {
      document: { write: (_s: string) => void; close: () => void };
      focus: () => void;
      print: () => void;
      close: () => void;
      onload: ((..._args: unknown[]) => unknown) | null;
    };
    expect(typeof w.document.write).toBe('function');
    expect(typeof w.document.close).toBe('function');
    expect(typeof w.focus).toBe('function');
    expect(typeof w.print).toBe('function');
    expect(typeof w.close).toBe('function');
    expect(() => { w.onload = () => {}; }).not.toThrow();
    expect(() => { w.document.write('<html><body>Report</body></html>'); }).not.toThrow();
    expect(() => { w.document.close(); }).not.toThrow();
    expect(() => { w.focus(); }).not.toThrow();
    expect(() => { w.print(); }).not.toThrow();
    expect(() => { w.close(); }).not.toThrow();
  });

  it('the shim fires onload ~200ms after document.close()', () => {
    vi.useFakeTimers();
    try {
      render(<DesktopLinkBridge />);
      const w = window.open('') as unknown as {
        document: { close: () => void };
        onload: ((..._args: unknown[]) => unknown) | null;
      };
      const onload = vi.fn();
      w.onload = onload;
      w.document.close();
      expect(onload).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(199); });
      expect(onload).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(2); });
      expect(onload).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the shim schedules iframe removal 90s after print() (dialog stays alive)', () => {
    vi.useFakeTimers();
    try {
      render(<DesktopLinkBridge />);
      const w = window.open('') as unknown as { print: () => void };
      expect(
        document.body.querySelector('iframe[title="SmartBILL print preview"]'),
      ).not.toBeNull();
      w.print();
      act(() => { vi.advanceTimersByTime(89_000); });
      expect(
        document.body.querySelector('iframe[title="SmartBILL print preview"]'),
      ).not.toBeNull();
      act(() => { vi.advanceTimersByTime(2_000); });
      expect(
        document.body.querySelector('iframe[title="SmartBILL print preview"]'),
      ).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('the shim schedules the same removal after close()', () => {
    vi.useFakeTimers();
    try {
      render(<DesktopLinkBridge />);
      const w = window.open('') as unknown as { close: () => void };
      w.close();
      act(() => { vi.advanceTimersByTime(91_000); });
      expect(
        document.body.querySelector('iframe[title="SmartBILL print preview"]'),
      ).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('non-http, non-blank URLs fall through to the ORIGINAL window.open', () => {
    const originalSpy = vi.fn(() => null);
    window.open = originalSpy as unknown as typeof window.open;
    try {
      render(<DesktopLinkBridge />);
      const result = window.open('blob:https://example.com/report.pdf', '_blank');
      expect(result).toBeNull();
      expect(originalSpy).toHaveBeenCalledTimes(1);
      expect(originalSpy).toHaveBeenCalledWith('blob:https://example.com/report.pdf', '_blank', undefined);
      expect(mockTryOpenViaShell).not.toHaveBeenCalled();
    } finally {
      window.open = realWindowOpen;
    }
  });

  it('restores the pre-mount window.open behaviour on unmount', () => {
    const fakeOpen = vi.fn(() => null);
    window.open = fakeOpen as unknown as typeof window.open;
    try {
      const { unmount } = render(<DesktopLinkBridge />);
      window.open('https://example.com/x');
      expect(mockTryOpenViaShell).toHaveBeenCalledTimes(1);
      expect(fakeOpen).not.toHaveBeenCalled();
      unmount();
      mockTryOpenViaShell.mockClear();
      const result = window.open('https://example.com/y');
      expect(result).toBeNull();
      expect(fakeOpen).toHaveBeenCalledTimes(1);
      expect(mockTryOpenViaShell).not.toHaveBeenCalled();
    } finally {
      window.open = realWindowOpen;
    }
  });

  it('window.open(undefined) resolves to the blank-popup shim path', () => {
    render(<DesktopLinkBridge />);
    const w = window.open();
    expect(w).not.toBeNull();
    expect(mockTryOpenViaShell).not.toHaveBeenCalled();
  });
});
