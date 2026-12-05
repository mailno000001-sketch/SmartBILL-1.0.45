import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import '@/services/image-compression-worker';

function dispatch(data: unknown): Promise<void> {
  const handler = self.onmessage as
    | ((_e: MessageEvent) => Promise<void> | void)
    | null;
  if (!handler) return Promise.resolve();
  return Promise.resolve(handler(new MessageEvent('message', { data })));
}

interface FakeBitmap {
  width: number;
  height: number;
  close: ReturnType<typeof vi.fn>;
}

interface FakeCtx {
  drawImage: ReturnType<typeof vi.fn>;
}

interface FakeCanvas {
  getContext: ReturnType<typeof vi.fn<(_type: string) => FakeCtx | null>>;
  convertToBlob: ReturnType<typeof vi.fn<(_opts: unknown) => Promise<Blob>>>;
}

function makeFakeBitmap(width: number, height: number): FakeBitmap {
  return { width, height, close: vi.fn() };
}

function makeFakeCanvas(ctx: FakeCtx): FakeCanvas {
  return {
    getContext: vi.fn<(_type: string) => FakeCtx | null>(() => ctx),
    convertToBlob: vi.fn<(_opts: unknown) => Promise<Blob>>(async () => new Blob(['mock-bytes'], { type: 'image/jpeg' })),
  };
}

describe('image-compression-worker', () => {
  let postMessageSpy: ReturnType<typeof vi.fn>;
  let fakeBitmap: FakeBitmap;
  let fakeCtx: FakeCtx;
  let fakeCanvas: FakeCanvas;
  let createImageBitmapSpy: ReturnType<typeof vi.fn>;
  let offscreenCanvasSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fakeBitmap = makeFakeBitmap(3000, 2000);
    fakeCtx = { drawImage: vi.fn() };
    fakeCanvas = makeFakeCanvas(fakeCtx);
    createImageBitmapSpy = vi.fn(async () => fakeBitmap);
    offscreenCanvasSpy = vi.fn(function () { return fakeCanvas; });
    postMessageSpy = vi.fn();
    vi.stubGlobal('createImageBitmap', createImageBitmapSpy);
    vi.stubGlobal('OffscreenCanvas', offscreenCanvasSpy);
    vi.stubGlobal('postMessage', postMessageSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('echoes reqId, returns base64 + dimensions + jpeg mime on success', async () => {
    await dispatch({ file: new Blob(['x']), isForThumbnail: false, maxDim: 100, quality: 0.8, reqId: 99 });
    expect(postMessageSpy).toHaveBeenCalledTimes(1);
    const call = postMessageSpy.mock.calls[0][0] as { reqId: number; base64: string; mime: string; width: number; height: number };
    expect(call.reqId).toBe(99);
    expect(call.mime).toBe('image/jpeg');
    expect(call.width).toBe(100);
    expect(call.height).toBe(67);
    expect(call.base64).toBe('bW9jay1ieXRlcw==');
  });

  it('uses thumbnail default maxDim=400 when isForThumbnail=true and maxDim omitted', async () => {
    await dispatch({ file: new Blob(['x']), isForThumbnail: true, reqId: 1 });
    expect(offscreenCanvasSpy).toHaveBeenCalledWith(400, 267);
  });

  it('uses non-thumbnail default maxDim=2200 when isForThumbnail=false and maxDim omitted', async () => {
    await dispatch({ file: new Blob(['x']), isForThumbnail: false, reqId: 2 });
    expect(offscreenCanvasSpy).toHaveBeenCalledWith(2200, 1467);
  });

  it('resizes correctly when only width exceeds targetMax', async () => {
    fakeBitmap.width = 3000;
    fakeBitmap.height = 1000;
    await dispatch({ file: new Blob(['x']), isForThumbnail: false, reqId: 3 });
    expect(offscreenCanvasSpy).toHaveBeenCalledWith(2200, 733);
  });

  it('does NOT resize when image is already smaller than targetMax', async () => {
    fakeBitmap.width = 500;
    fakeBitmap.height = 400;
    await dispatch({ file: new Blob(['x']), isForThumbnail: false, reqId: 4 });
    expect(offscreenCanvasSpy).toHaveBeenCalledWith(500, 400);
  });

  it('calls bitmap.close() after drawImage', async () => {
    await dispatch({ file: new Blob(['x']), isForThumbnail: true, maxDim: 100, reqId: 5 });
    expect(fakeBitmap.close).toHaveBeenCalledTimes(1);
  });

  it('passes default quality 0.7 to convertToBlob for thumbnails', async () => {
    await dispatch({ file: new Blob(['x']), isForThumbnail: true, reqId: 6 });
    expect(fakeCanvas.convertToBlob).toHaveBeenCalledWith({ type: 'image/jpeg', quality: 0.7 });
  });

  it('passes default quality 0.9 to convertToBlob for non-thumbnails', async () => {
    await dispatch({ file: new Blob(['x']), isForThumbnail: false, reqId: 7 });
    expect(fakeCanvas.convertToBlob).toHaveBeenCalledWith({ type: 'image/jpeg', quality: 0.9 });
  });

  it('passes custom quality through to convertToBlob', async () => {
    await dispatch({ file: new Blob(['x']), isForThumbnail: false, quality: 0.5, reqId: 8 });
    expect(fakeCanvas.convertToBlob).toHaveBeenCalledWith({ type: 'image/jpeg', quality: 0.5 });
  });

  it('calls ctx.drawImage with the bitmap and target dimensions', async () => {
    await dispatch({ file: new Blob(['x']), isForThumbnail: true, maxDim: 100, reqId: 9 });
    expect(fakeCanvas.getContext).toHaveBeenCalledWith('2d');
    expect(fakeCtx.drawImage).toHaveBeenCalledTimes(1);
    const drawArgs = fakeCtx.drawImage.mock.calls[0];
    expect(drawArgs[0]).toBe(fakeBitmap);
    expect(drawArgs[1]).toBe(0);
    expect(drawArgs[2]).toBe(0);
    expect(drawArgs[3]).toBe(100); 
    expect(drawArgs[4]).toBe(67);  
  });

  it('posts { reqId, error } when createImageBitmap throws', async () => {
    createImageBitmapSpy.mockRejectedValueOnce(new Error('decode failed'));
    await dispatch({ file: new Blob(['x']), isForThumbnail: true, reqId: 10 });
    expect(postMessageSpy).toHaveBeenCalledWith({ reqId: 10, error: 'decode failed' });
  });

  it('posts { reqId, error } when OffscreenCanvas 2D context is unavailable', async () => {
    fakeCanvas.getContext = vi.fn<(_type: string) => FakeCtx | null>(() => null);
    await dispatch({ file: new Blob(['x']), isForThumbnail: true, reqId: 11 });
    expect(postMessageSpy).toHaveBeenCalledWith({ reqId: 11, error: 'OffscreenCanvas 2D context not available' });
  });

  it('line 38: resolves to "" when FileReader.result has no comma', async () => {
    class NoCommaFileReader {
      result: string | ArrayBuffer | null = null;
      error: unknown = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL(_blob: Blob): void {
        this.result = 'noCommaHere'; 
        setTimeout(() => this.onload?.(), 0);
      }
      addEventListener = vi.fn();
      removeEventListener = vi.fn();
      abort = vi.fn();
      readAsArrayBuffer = vi.fn();
      readAsText = vi.fn();
      readAsBinaryString = vi.fn();
      EMPTY = 0; LOADING = 1; DONE = 2;
      readyState = 0;
    }
    vi.stubGlobal('FileReader', NoCommaFileReader);
    await dispatch({ file: new Blob(['x']), isForThumbnail: false, reqId: 12 });
    expect(postMessageSpy).toHaveBeenCalledTimes(1);
    const call = postMessageSpy.mock.calls[0][0] as { reqId: number; base64: string };
    expect(call.reqId).toBe(12);
    expect(call.base64).toBe('');
  });

  it('line 40: onerror handler fires when FileReader errors', async () => {
    class ErroringFileReader {
      result: string | ArrayBuffer | null = null;
      error: unknown = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL(_blob: Blob): void {
        this.error = new Error('FileReader IO error');
        setTimeout(() => this.onerror?.(), 0);
      }
      addEventListener = vi.fn();
      removeEventListener = vi.fn();
      abort = vi.fn();
      readAsArrayBuffer = vi.fn();
      readAsText = vi.fn();
      readAsBinaryString = vi.fn();
      EMPTY = 0; LOADING = 1; DONE = 2;
      readyState = 0;
    }
    vi.stubGlobal('FileReader', ErroringFileReader);
    await dispatch({ file: new Blob(['x']), isForThumbnail: false, reqId: 13 });
    expect(postMessageSpy).toHaveBeenCalledTimes(1);
    const call = postMessageSpy.mock.calls[0][0] as { reqId: number; error?: string };
    expect(call.reqId).toBe(13);
    expect(call.error).toBe('FileReader IO error');
  });

  it('line 40: falls back to "FileReader failed" when reader.error is null', async () => {
    class ErrorNoDetailFileReader {
      result: string | ArrayBuffer | null = null;
      error: unknown = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL(_blob: Blob): void {
        setTimeout(() => this.onerror?.(), 0);
      }
      addEventListener = vi.fn();
      removeEventListener = vi.fn();
      abort = vi.fn();
      readAsArrayBuffer = vi.fn();
      readAsText = vi.fn();
      readAsBinaryString = vi.fn();
      EMPTY = 0; LOADING = 1; DONE = 2;
      readyState = 0;
    }
    vi.stubGlobal('FileReader', ErrorNoDetailFileReader);
    await dispatch({ file: new Blob(['x']), isForThumbnail: false, reqId: 14 });
    expect(postMessageSpy).toHaveBeenCalledTimes(1);
    const call = postMessageSpy.mock.calls[0][0] as { reqId: number; error?: string };
    expect(call.reqId).toBe(14);
    expect(call.error).toBe('FileReader failed');
  });
});
