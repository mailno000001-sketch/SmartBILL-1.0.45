import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import AttachmentThumbnail from '@/components/smartbill/panels/editor/AttachmentThumbnail';
import type { EditorAttachment } from '@/components/smartbill/panels/editor/editorTypes';

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

function makeAttachment(overrides: Partial<EditorAttachment> = {}): EditorAttachment {
  return {
    id: 'att-1',
    name: 'invoice.png',
    type: 'image/png',
    size: 1024,
    data: '',
    uploadedAt: 1700000000000,
    ...overrides,
  } as EditorAttachment;
}

const { idbMock } = vi.hoisted(() => ({
  idbMock: {
    getBlob: vi.fn(),
  },
}));

vi.mock('@/services', () => ({
  idb: idbMock,
}));

beforeEach(() => {
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  globalThis.URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AttachmentThumbnail — dataUrl rendering', () => {
  it('renders an <img> with the dataUrl as src when att.isBlob is false', async () => {
    const att = makeAttachment({ isBlob: false, dataUrl: 'data:image/png;base64,AAAA' });
    render(<AttachmentThumbnail att={att} className="thumb" />);
    await waitFor(() => {
      const img = screen.getByRole('img');
      expect(img.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    });
  });

  it('uses att.name as the alt attribute', async () => {
    const att = makeAttachment({ isBlob: false, dataUrl: 'data:image/png;base64,AAAA', name: 'logo.png' });
    render(<AttachmentThumbnail att={att} />);
    await waitFor(() => {
      const img = screen.getByRole('img');
      expect(img.getAttribute('alt')).toBe('logo.png');
    });
  });

  it('applies the className prop to the <img>', async () => {
    const att = makeAttachment({ isBlob: false, dataUrl: 'data:image/png;base64,AAAA' });
    render(<AttachmentThumbnail att={att} className="w-16 h-16 rounded" />);
    await waitFor(() => {
      const img = screen.getByRole('img');
      expect(img.className).toContain('w-16');
      expect(img.className).toContain('h-16');
      expect(img.className).toContain('rounded');
    });
  });

  it('re-renders with a new dataUrl when the prop changes', async () => {
    const att = makeAttachment({ isBlob: false, dataUrl: 'data:image/png;base64,AAAA' });
    const { rerender } = render(<AttachmentThumbnail att={att} />);
    await waitFor(() => {
      expect(screen.getByRole('img').getAttribute('src')).toBe('data:image/png;base64,AAAA');
    });
    const att2 = makeAttachment({ isBlob: false, dataUrl: 'data:image/png;base64,BBBB' });
    rerender(<AttachmentThumbnail att={att2} />);
    await waitFor(() => {
      expect(screen.getByRole('img').getAttribute('src')).toBe('data:image/png;base64,BBBB');
    });
  });
});

describe('AttachmentThumbnail — Blob rendering (IDB)', () => {
  it('loads the Blob from IDB via getBlob(att.blobKey) and creates an object URL', async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    idbMock.getBlob.mockResolvedValue(blob);
    const att = makeAttachment({ isBlob: true, blobKey: 'smartbill_attachment_att-1', dataUrl: '' });
    render(<AttachmentThumbnail att={att} />);
    await waitFor(() => {
      expect(idbMock.getBlob).toHaveBeenCalledWith('smartbill_attachment_att-1');
    });
    await waitFor(() => {
      const img = screen.getByRole('img');
      expect(img.getAttribute('src')).toBe('blob:mock-url');
    });
  });

  it('does NOT call getBlob when att.isBlob is false', () => {
    const att = makeAttachment({ isBlob: false, dataUrl: 'data:image/png;base64,AAAA' });
    render(<AttachmentThumbnail att={att} />);
    expect(idbMock.getBlob).not.toHaveBeenCalled();
  });

  it('does NOT call getBlob when blobKey is missing (even if isBlob is true)', () => {
    const att = makeAttachment({ isBlob: true, blobKey: undefined, dataUrl: 'data:image/png;base64,AAAA' });
    render(<AttachmentThumbnail att={att} />);
    expect(idbMock.getBlob).not.toHaveBeenCalled();
  });

  it('revokes the object URL on unmount', async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    idbMock.getBlob.mockResolvedValue(blob);
    const att = makeAttachment({ isBlob: true, blobKey: 'smartbill_attachment_att-1', dataUrl: '' });
    const { unmount } = render(<AttachmentThumbnail att={att} />);
    await waitFor(() => {
      expect(screen.getByRole('img').getAttribute('src')).toBe('blob:mock-url');
    });
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
  });

  it('falls back to placeholder when getBlob returns null', async () => {
    idbMock.getBlob.mockResolvedValue(null);
    const att = makeAttachment({ isBlob: true, blobKey: 'smartbill_attachment_att-1', dataUrl: '' });
    const { container } = render(<AttachmentThumbnail att={att} className="thumb" />);
    await waitFor(() => {
      expect(idbMock.getBlob).toHaveBeenCalled();
    });
    expect(container.querySelector('img')).toBeNull();
    expect(container.firstChild).not.toBeNull();
  });

  it('falls back to placeholder when getBlob rejects', async () => {
    idbMock.getBlob.mockRejectedValue(new Error('IDB error'));
    const att = makeAttachment({ isBlob: true, blobKey: 'smartbill_attachment_att-1', dataUrl: '' });
    const { container } = render(<AttachmentThumbnail att={att} className="thumb" />);
    await waitFor(() => {
      expect(idbMock.getBlob).toHaveBeenCalled();
    });
    expect(container.querySelector('img')).toBeNull();
  });

  it('does NOT render an <img> when both isBlob=false and dataUrl is empty', () => {
    const att = makeAttachment({ isBlob: false, dataUrl: '' });
    const { container } = render(<AttachmentThumbnail att={att} className="thumb" />);
    expect(container.querySelector('img')).toBeNull();
    const placeholder = container.firstChild as HTMLElement;
    expect(placeholder).not.toBeNull();
    expect(placeholder.className).toContain('animate-pulse');
  });

  it('placeholder div includes the className + bg-secondary classes', () => {
    const att = makeAttachment({ isBlob: false, dataUrl: '' });
    const { container } = render(<AttachmentThumbnail att={att} className="w-12 h-12" />);
    const placeholder = container.firstChild as HTMLElement;
    expect(placeholder.className).toContain('w-12 h-12');
    expect(placeholder.className).toContain('bg-secondary');
    expect(placeholder.className).toContain('animate-pulse');
  });
});

describe('AttachmentThumbnail — effect cancellation', () => {
  it('does not call setSrc with a stale blob URL when the component unmounts before getBlob resolves', async () => {
    let resolveGetBlob: (_b: Blob | null) => void = () => {};
    idbMock.getBlob.mockImplementation(() => new Promise<Blob | null>(resolve => { resolveGetBlob = resolve; }));
    const att = makeAttachment({ isBlob: true, blobKey: 'smartbill_attachment_att-1', dataUrl: '' });
    const { container, unmount } = render(<AttachmentThumbnail att={att} className="thumb" />);
    unmount();
    resolveGetBlob(new Blob(['x'], { type: 'image/png' }));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(container.querySelector('img')).toBeNull();
  });

  it('re-runs the effect when blobKey changes (loads the new blob)', async () => {
    const blob1 = new Blob(['x'], { type: 'image/png' });
    const blob2 = new Blob(['y'], { type: 'image/png' });
    idbMock.getBlob.mockResolvedValueOnce(blob1).mockResolvedValueOnce(blob2);
    const att = makeAttachment({ isBlob: true, blobKey: 'smartbill_attachment_att-1', dataUrl: '' });
    const { rerender } = render(<AttachmentThumbnail att={att} />);
    await waitFor(() => {
      expect(idbMock.getBlob).toHaveBeenCalledWith('smartbill_attachment_att-1');
    });
    const att2 = makeAttachment({ isBlob: true, blobKey: 'smartbill_attachment_att-2', dataUrl: '' });
    rerender(<AttachmentThumbnail att={att2} />);
    await waitFor(() => {
      expect(idbMock.getBlob).toHaveBeenCalledWith('smartbill_attachment_att-2');
    });
  });

  it('does not revoke a null URL on unmount when getBlob never resolved (no leak)', async () => {
    idbMock.getBlob.mockResolvedValue(null);
    const att = makeAttachment({ isBlob: true, blobKey: 'smartbill_attachment_att-1', dataUrl: '' });
    const { unmount } = render(<AttachmentThumbnail att={att} />);
    await waitFor(() => expect(idbMock.getBlob).toHaveBeenCalled());
    unmount();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });
});
