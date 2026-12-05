import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAiExtractors } from '@/components/smartbill/useAiExtractors';
import * as aiProxyClient from '@/services/ai-proxy-client';
import * as aiFetch from '@/services/ai-fetch';
import type { ApiKeys } from '@/types';

beforeEach(() => {
  vi.spyOn(aiProxyClient, 'callGeminiViaProxy').mockResolvedValue({ candidates: [{ content: { parts: [{ text: '{}' }] } }] } as never);
  vi.spyOn(aiProxyClient, 'callMistralViaProxy').mockResolvedValue({ pages: [{ markdown: 'text' }] } as never);
  vi.spyOn(aiFetch, 'fetchAIWithKeyRotation').mockResolvedValue({ candidates: [{ content: { parts: [{ text: '{}' }] } }] } as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useAiExtractors — getKeysQuiet (proxy-first path)', () => {
  it('returns keys without showing a toast when keys are present + online', () => {
    const toast = vi.fn();
    renderHook(() => useAiExtractors({ gemini: ['k1', '  ', 'k2'] } as unknown as ApiKeys, true, toast));
    expect(toast).not.toHaveBeenCalled();
  });

  it('returns [] when offline — extractWithGeminiDirect throws offline error when proxy also fails', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockRejectedValueOnce(new Error('proxy down'));
    const { result } = renderHook(() => useAiExtractors({ gemini: ['k1'] } as unknown as ApiKeys, false, vi.fn()));
    await expect(
      result.current.extractWithGeminiDirect('b64', 'image/png', new AbortController().signal),
    ).rejects.toThrow(/connect to the internet/);
  });

  it('returns [] when apiKeys[provider] is undefined', async () => {
    const { result } = renderHook(() => useAiExtractors({} as unknown as ApiKeys, true, vi.fn()));
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockRejectedValueOnce(new Error('proxy down'));
    await expect(
      result.current.extractWithGeminiDirect('b64', 'image/png', new AbortController().signal),
    ).rejects.toThrow(/AI scan failed/);
  });

  it('trims + filters keys for the quiet path too (used by extractWithGeminiDirect)', async () => {
    const { result } = renderHook(() => useAiExtractors({
      gemini: ['  k1  ', '', '  '],
    } as unknown as ApiKeys, true, vi.fn()));
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockRejectedValueOnce(new Error('proxy down'));
    const text = await result.current.extractWithGeminiDirect('b64', 'image/png', new AbortController().signal);
    expect(text).toBe('{}');
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalledWith(['k1'], expect.any(Function), expect.any(AbortSignal));
  });
});

describe('useAiExtractors — extractWithGeminiDirect (proxy-first fallback)', () => {
  it('tries the proxy first when no user keys are present', async () => {
    const { result } = renderHook(() => useAiExtractors({ gemini: [] } as unknown as ApiKeys, true, vi.fn()));
    const text = await result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal);
    expect(aiProxyClient.callGeminiViaProxy).toHaveBeenCalled();
    expect(text).toBe('{}');
  });

  it('passes the user key to the proxy when present', async () => {
    const { result } = renderHook(() => useAiExtractors({ gemini: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    await result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal);
    expect(aiProxyClient.callGeminiViaProxy).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      'user-key',
      expect.any(AbortSignal),
    );
  });

  it('forwards the AbortSignal into the proxy call', async () => {
    const { result } = renderHook(() => useAiExtractors({ gemini: [] } as unknown as ApiKeys, true, vi.fn()));
    const controller = new AbortController();
    await result.current.extractWithGeminiDirect('base64', 'image/png', controller.signal);
    expect(aiProxyClient.callGeminiViaProxy).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      undefined,
      controller.signal,
    );
  });

  it('passes the custom modelName to the proxy call', async () => {
    const { result } = renderHook(() => useAiExtractors({ gemini: [] } as unknown as ApiKeys, true, vi.fn()));
    await result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal, 'gemini-1.5-pro');
    expect(aiProxyClient.callGeminiViaProxy).toHaveBeenCalledWith(
      'gemini-1.5-pro',
      expect.any(Object),
      undefined,
      expect.any(AbortSignal),
    );
  });

  it('passes the inlineData mimeType + base64 in the gemini payload', async () => {
    const { result } = renderHook(() => useAiExtractors({ gemini: [] } as unknown as ApiKeys, true, vi.fn()));
    await result.current.extractWithGeminiDirect('b64-data', 'application/pdf', new AbortController().signal);
    const payload = vi.mocked(aiProxyClient.callGeminiViaProxy).mock.calls[0][1];
    expect(payload).toMatchObject({
      contents: [{
        role: 'user',
        parts: [
          { text: expect.any(String) },
          { inlineData: { mimeType: 'application/pdf', data: 'b64-data' } },
        ],
      }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.0 },
    });
  });

  it('falls back to direct mode (fetchAIWithKeyRotation) when proxy throws and user keys are present', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockRejectedValueOnce(new Error('proxy unavailable'));
    const { result } = renderHook(() => useAiExtractors({ gemini: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const text = await result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal);
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalled();
    expect(text).toBe('{}');
  });

  it('throws a "AI scan failed" error when proxy throws and no user keys are present', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockRejectedValueOnce(new Error('proxy unavailable'));
    const { result } = renderHook(() => useAiExtractors({ gemini: [] } as unknown as ApiKeys, true, vi.fn()));
    await expect(result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal)).rejects.toThrow(/AI scan failed/);
  });

  it('includes the proxy error message in the "AI scan failed" reason', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockRejectedValueOnce(new Error('503 service unavailable'));
    const { result } = renderHook(() => useAiExtractors({ gemini: [] } as unknown as ApiKeys, true, vi.fn()));
    await expect(result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal)).rejects.toThrow(/503 service unavailable/);
  });

  it('handles non-Error proxy rejections via String() coercion', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockRejectedValueOnce('string error');
    const { result } = renderHook(() => useAiExtractors({ gemini: [] } as unknown as ApiKeys, true, vi.fn()));
    await expect(result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal)).rejects.toThrow(/string error/);
  });

  it('re-throws AbortError without falling back to direct mode', async () => {
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockRejectedValueOnce(abortErr);
    const { result } = renderHook(() => useAiExtractors({ gemini: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    await expect(result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal)).rejects.toThrow(/Aborted/);
    expect(aiFetch.fetchAIWithKeyRotation).not.toHaveBeenCalled();
  });

  it('re-throws when signal.aborted is true even if the error is not an AbortError', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockRejectedValueOnce(new Error('proxy failed'));
    const { result } = renderHook(() => useAiExtractors({ gemini: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    await expect(
      result.current.extractWithGeminiDirect('base64', 'image/png', controller.signal),
    ).rejects.toThrow(/proxy failed/);
    expect(aiFetch.fetchAIWithKeyRotation).not.toHaveBeenCalled();
  });

  it('falls back to direct mode when proxy returns empty text + user keys present', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockResolvedValueOnce({ candidates: [{ content: { parts: [] } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ gemini: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const text = await result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal);
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalled();
    expect(text).toBe('{}');
  });

  it('falls back to direct mode when proxy returns undefined text + user keys present', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockResolvedValueOnce({ candidates: [{ content: { parts: [{ text: undefined }] } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ gemini: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const text = await result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal);
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalled();
    expect(text).toBe('{}');
  });

  it('falls back to direct mode when proxy returns no candidates + user keys present', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockResolvedValueOnce({ candidates: [] } as never);
    const { result } = renderHook(() => useAiExtractors({ gemini: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const text = await result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal);
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalled();
    expect(text).toBe('{}');
  });

  it('falls back to direct mode when proxy returns null + user keys present', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockResolvedValueOnce(null as never);
    const { result } = renderHook(() => useAiExtractors({ gemini: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const text = await result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal);
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalled();
    expect(text).toBe('{}');
  });

  it('throws "empty response" when both proxy and direct mode return no text', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockResolvedValueOnce({ candidates: [{ content: { parts: [] } }] } as never);
    vi.mocked(aiFetch.fetchAIWithKeyRotation).mockResolvedValueOnce({ candidates: [{ content: { parts: [] } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ gemini: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    await expect(result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal)).rejects.toThrow(/empty response/);
  });

  it('throws "empty response" when proxy returns no text + no user keys + direct mode also empty', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockResolvedValueOnce({ candidates: [{ content: { parts: [] } }] } as never);
    vi.mocked(aiFetch.fetchAIWithKeyRotation).mockResolvedValueOnce({ candidates: [{ content: { parts: [] } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ gemini: [] } as unknown as ApiKeys, true, vi.fn()));
    await expect(result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal)).rejects.toThrow(/empty response/);
  });

  it('throws an offline error when proxy fails + user is offline + no user keys', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockRejectedValueOnce(new Error('proxy unavailable'));
    const { result } = renderHook(() => useAiExtractors({ gemini: [] } as unknown as ApiKeys, false, vi.fn()));
    await expect(result.current.extractWithGeminiDirect('base64', 'image/png', new AbortController().signal)).rejects.toThrow(/connect to the internet/);
  });

  it('identity is stable across renders when deps are unchanged', () => {
    const apiKeys: ApiKeys = { gemini: ['k'] } as unknown as ApiKeys;
    const { result, rerender } = renderHook(() => useAiExtractors(apiKeys, true, vi.fn()));
    const first = result.current.extractWithGeminiDirect;
    rerender();
    expect(result.current.extractWithGeminiDirect).toBe(first);
  });

  it('identity changes when isOnline changes', () => {
    const apiKeys: ApiKeys = { gemini: ['k'] } as unknown as ApiKeys;
    const { result, rerender } = renderHook(({ online }) => useAiExtractors(apiKeys, online, vi.fn()), {
      initialProps: { online: true },
    });
    const first = result.current.extractWithGeminiDirect;
    rerender({ online: false });
    expect(result.current.extractWithGeminiDirect).not.toBe(first);
  });
});

describe('useAiExtractors — extractWithMistralOCR (proxy-first fallback)', () => {
  it('tries the proxy first when no user keys are present', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never) 
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never); 
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    const text = await result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal);
    expect(aiProxyClient.callMistralViaProxy).toHaveBeenCalledTimes(2);
    expect(text).toBe('{}');
  });

  it('uses image_url payload type for image MIME types', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await result.current.extractWithMistralOCR(file, 'b64', 'image/png', new AbortController().signal);
    const ocrCall = vi.mocked(aiProxyClient.callMistralViaProxy).mock.calls[0];
    expect(ocrCall[0]).toBe('ocr');
    expect(ocrCall[1]).toMatchObject({
      model: 'mistral-ocr-4-1',
      document: { type: 'image_url', image_url: 'data:image/png;base64,b64' },
    });
  });

  it('uses document_url payload type for non-image MIME types (e.g. PDF)', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'doc.pdf', { type: 'application/pdf' });
    await result.current.extractWithMistralOCR(file, 'b64', 'application/pdf', new AbortController().signal);
    const ocrCall = vi.mocked(aiProxyClient.callMistralViaProxy).mock.calls[0];
    expect(ocrCall[1]).toMatchObject({
      document: { type: 'document_url', document_url: 'data:application/pdf;base64,b64' },
    });
  });

  it('sends the chat payload with mistral-small-2603 + JSON-only system prompt', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy)
      .mockResolvedValueOnce({ pages: [{ markdown: 'markdown text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await result.current.extractWithMistralOCR(file, 'b64', 'image/png', new AbortController().signal);
    const chatCall = vi.mocked(aiProxyClient.callMistralViaProxy).mock.calls[1];
    expect(chatCall[0]).toBe('chat');
    expect(chatCall[1]).toMatchObject({
      model: 'mistral-small-2603',
      messages: [
        { role: 'system', content: expect.stringContaining('output ONLY JSON') },
        { role: 'user', content: expect.stringContaining('<DOC>') },
      ],
      response_format: { type: 'json_object' },
    });
  });

  it('joins ALL OCR pages with \\n\\n---\\n\\n into the chat payload (proxy leg, AI-AUDIT #2)', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy)
      .mockResolvedValueOnce({ pages: [{ markdown: 'PAGE1' }, { markdown: 'PAGE2' }, { markdown: '' }] } as never) 
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never); 
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'doc.pdf', { type: 'application/pdf' });
    const text = await result.current.extractWithMistralOCR(file, 'b64', 'application/pdf', new AbortController().signal);
    expect(text).toBe('{}');
    const chatCall = vi.mocked(aiProxyClient.callMistralViaProxy).mock.calls[1];
    expect(chatCall[0]).toBe('chat');
    const payload = chatCall[1] as { messages: Array<{ role: string; content: string }> };
    const userContent = payload.messages[1].content;
    expect(userContent).toContain('PAGE1\n\n---\n\nPAGE2');
    expect(userContent).not.toContain('PAGE2\n\n---\n\n');
  });

  it('joins ALL OCR pages with \\n\\n---\\n\\n into the chat payload (direct-mode leg, AI-AUDIT #2)', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(new Error('proxy unavailable'));
    let chatBody: { messages: Array<{ role: string; content: string }> } | null = null;
    vi.mocked(aiFetch.fetchAIWithKeyRotation)
      .mockResolvedValueOnce({ pages: [{ markdown: 'PAGE1' }, { markdown: 'PAGE2' }, { markdown: '' }] } as never) 
      .mockImplementationOnce(async (keys, cb, _signal) => {
        const built = cb(keys[0]);
        chatBody = JSON.parse(String(built.options.body)) as { messages: Array<{ role: string; content: string }> };
        return { choices: [{ message: { content: '{}' } }] } as never;
      });
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'doc.pdf', { type: 'application/pdf' });
    const text = await result.current.extractWithMistralOCR(file, 'b64', 'application/pdf', new AbortController().signal);
    expect(text).toBe('{}');
    expect(chatBody).not.toBeNull();
    const userContent = chatBody!.messages[1].content;
    expect(userContent).toContain('PAGE1\n\n---\n\nPAGE2');
    expect(userContent).not.toContain('PAGE2\n\n---\n\n');
  });

  it('throws "AI scan failed" when proxy fails + no user keys + online', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(new Error('proxy unavailable'));
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal)).rejects.toThrow(/AI scan failed/);
  });

  it('includes the proxy error in the "AI scan failed" reason', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(new Error('connection refused'));
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal)).rejects.toThrow(/connection refused/);
  });

  it('handles non-Error proxy rejections via String() coercion', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(42);
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal)).rejects.toThrow(/42/);
  });

  it('throws "connect to the internet" when offline + no user keys', async () => {
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, false, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal)).rejects.toThrow(/connect to the internet/);
  });

  it('re-throws AbortError from proxy without falling back', async () => {
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(abortErr);
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal)).rejects.toThrow(/Aborted/);
    expect(aiFetch.fetchAIWithKeyRotation).not.toHaveBeenCalled();
  });

  it('throws AbortError when signal.aborted is true before the Mistral call (raceWithAbortSignal upfront check)', async () => {
    const controller = new AbortController();
    controller.abort();
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(
      result.current.extractWithMistralOCR(file, 'base64', 'image/png', controller.signal),
    ).rejects.toThrow(/Aborted/);
    expect(aiFetch.fetchAIWithKeyRotation).not.toHaveBeenCalled();
  });

  it('falls back to direct mode when proxy OCR fails and user keys are present', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(new Error('proxy unavailable'));
    vi.mocked(aiFetch.fetchAIWithKeyRotation)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never) 
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never); 
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    const text = await result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal);
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalled();
    expect(text).toBe('{}');
  });

  it('falls through to direct mode when proxy OCR returns empty markdown + user keys present', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockResolvedValueOnce({ pages: [{ markdown: '' }] } as never);
    vi.mocked(aiFetch.fetchAIWithKeyRotation)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    const text = await result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal);
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalled();
    expect(text).toBe('{}');
  });

  it('falls through to direct mode when proxy OCR returns no pages + user keys present', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockResolvedValueOnce({ pages: [] } as never);
    vi.mocked(aiFetch.fetchAIWithKeyRotation)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    const text = await result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal);
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalled();
    expect(text).toBe('{}');
  });

  it('falls through to direct mode when proxy chat returns empty text + user keys present', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '' } }] } as never);
    vi.mocked(aiFetch.fetchAIWithKeyRotation)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    const text = await result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal);
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalled();
    expect(text).toBe('{}');
  });

  it('throws "Mistral OCR returned empty text" when direct mode OCR returns no markdown', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(new Error('proxy down'));
    vi.mocked(aiFetch.fetchAIWithKeyRotation).mockResolvedValueOnce({ pages: [{ markdown: '' }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal)).rejects.toThrow(/Mistral OCR returned empty text/);
  });

  it('throws "Mistral OCR returned empty text" when direct mode returns no pages', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(new Error('proxy down'));
    vi.mocked(aiFetch.fetchAIWithKeyRotation).mockResolvedValueOnce({ pages: [] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal)).rejects.toThrow(/Mistral OCR returned empty text/);
  });

  it('throws "Mistral Chat returned empty response" when direct mode chat returns no text', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(new Error('proxy down'));
    vi.mocked(aiFetch.fetchAIWithKeyRotation)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '' } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal)).rejects.toThrow(/Mistral Chat returned empty response/);
  });

  it('throws "Missing Mistral API Key" when direct mode is reached with no valid keys', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockResolvedValueOnce({ pages: [{ markdown: '' }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(result.current.extractWithMistralOCR(file, 'base64', 'image/png', new AbortController().signal)).rejects.toThrow(/Missing Mistral API Key/);
  });

  it('identity is stable across renders when deps are unchanged', () => {
    const apiKeys: ApiKeys = { mistral: ['k'] } as unknown as ApiKeys;
    const { result, rerender } = renderHook(() => useAiExtractors(apiKeys, true, vi.fn()));
    const first = result.current.extractWithMistralOCR;
    rerender();
    expect(result.current.extractWithMistralOCR).toBe(first);
  });

  it('identity changes when isOnline changes', () => {
    const apiKeys: ApiKeys = { mistral: ['k'] } as unknown as ApiKeys;
    const { result, rerender } = renderHook(({ online }) => useAiExtractors(apiKeys, online, vi.fn()), {
      initialProps: { online: true },
    });
    const first = result.current.extractWithMistralOCR;
    rerender({ online: false });
    expect(result.current.extractWithMistralOCR).not.toBe(first);
  });
});

describe('useAiExtractors — raceWithAbortSignal (abort propagation)', () => {
  it('returns the promise directly when no signal is provided', async () => {
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    vi.mocked(aiProxyClient.callMistralViaProxy)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never);
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    const text = await result.current.extractWithMistralOCR(file, 'b64', 'image/png', new AbortController().signal);
    expect(text).toBe('{}');
  });

  it('throws an AbortError when the signal is already aborted before the call', async () => {
    const controller = new AbortController();
    controller.abort();
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(
      result.current.extractWithMistralOCR(file, 'b64', 'image/png', controller.signal),
    ).rejects.toThrow(/Aborted/);
    expect(aiFetch.fetchAIWithKeyRotation).not.toHaveBeenCalled();
  });

  it('rejects with AbortError when the signal aborts AFTER the proxy call starts', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockImplementationOnce(() => new Promise(() => undefined));
    const controller = new AbortController();
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    const promise = result.current.extractWithMistralOCR(file, 'b64', 'image/png', controller.signal);
    await act(async () => {
      controller.abort();
      try { await promise; } catch {  }
    });
    await expect(promise).rejects.toThrow(/Aborted/);
  });

  it('removes the abort listener after the promise resolves (no leak)', async () => {
    const removeSpy = vi.spyOn(AbortSignal.prototype, 'removeEventListener');
    vi.mocked(aiProxyClient.callMistralViaProxy)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never);
    const controller = new AbortController();
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await result.current.extractWithMistralOCR(file, 'b64', 'image/png', controller.signal);
    const abortRemoves = removeSpy.mock.calls.filter(c => c[0] === 'abort');
    expect(abortRemoves.length).toBeGreaterThanOrEqual(1);
  });

  it('removes the abort listener after the promise rejects (no leak)', async () => {
    const removeSpy = vi.spyOn(AbortSignal.prototype, 'removeEventListener');
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(new Error('proxy boom'));
    const controller = new AbortController();
    const { result } = renderHook(() => useAiExtractors({ mistral: ['k'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    vi.mocked(aiFetch.fetchAIWithKeyRotation)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never);
    await result.current.extractWithMistralOCR(file, 'b64', 'image/png', controller.signal);
    const abortRemoves = removeSpy.mock.calls.filter(c => c[0] === 'abort');
    expect(abortRemoves.length).toBeGreaterThanOrEqual(1);
  });

  it('propagates the underlying rejection (not an AbortError) when the promise rejects', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(new Error('upstream 500'));
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(
      result.current.extractWithMistralOCR(file, 'b64', 'image/png', new AbortController().signal),
    ).rejects.toThrow(/AI scan failed: upstream 500/);
  });
});

describe('useAiExtractors — return value shape', () => {
  it('returns an object with exactly 3 callbacks', () => {
    const { result } = renderHook(() => useAiExtractors({} as unknown as ApiKeys, true, vi.fn()));
    expect(Object.keys(result.current).sort()).toEqual(['extractWithGeminiDirect', 'extractWithMistralOCR', 'extractWithOpenAiVision']);
  });
});

describe('useAiExtractors — empty proxy response with no user keys', () => {
  it('Gemini: throws the explicit empty-response error (no key-rotation noise)', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockResolvedValueOnce({ candidates: [{ content: { parts: [{ text: '' }] } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ gemini: [] } as unknown as ApiKeys, true, vi.fn()));
    await expect(
      result.current.extractWithGeminiDirect('b64', 'image/png', new AbortController().signal),
    ).rejects.toThrow(/AI returned an empty response[\s\S]*ai-proxy/);
    expect(aiFetch.fetchAIWithKeyRotation).not.toHaveBeenCalled();
  });

  it('Mistral: OCR text present but empty chat response throws the explicit error', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy)
      .mockResolvedValueOnce({ pages: [{ markdown: 'doc' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '' } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    await expect(
      result.current.extractWithMistralOCR(file, 'b64', 'image/png', new AbortController().signal),
    ).rejects.toThrow(/AI returned an empty response[\s\S]*ai-proxy/);
    expect(aiFetch.fetchAIWithKeyRotation).not.toHaveBeenCalled();
  });
});

describe('useAiExtractors — direct-mode callback invocation', () => {
  it('Gemini direct mode: invokes fetchOptionsBuilder callback (covers L145 arrow body)', async () => {
    vi.mocked(aiProxyClient.callGeminiViaProxy).mockResolvedValueOnce({ candidates: [{ content: { parts: [{ text: '' }] } }] } as never);
    vi.mocked(aiFetch.fetchAIWithKeyRotation).mockImplementationOnce(async (keys, cb, _signal) => {
      if (typeof cb === 'function') (cb as (_key: string) => unknown)(keys[0]);
      return { candidates: [{ content: { parts: [{ text: '{}' }] } }] } as never;
    });
    const { result } = renderHook(() => useAiExtractors({ gemini: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const text = await result.current.extractWithGeminiDirect('b64', 'image/png', new AbortController().signal);
    expect(text).toBe('{}');
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalled();
  });

  it('Mistral direct mode: invokes ocrFetchOptions + chatFetchOpts callbacks (covers L217 + L220 arrow bodies)', async () => {
    vi.mocked(aiProxyClient.callMistralViaProxy).mockRejectedValueOnce(new Error('proxy fail'));
    vi.mocked(aiFetch.fetchAIWithKeyRotation)
      .mockImplementationOnce(async (keys, cb, _signal) => {
        if (typeof cb === 'function') (cb as (_key: string) => unknown)(keys[0]);
        return { pages: [{ markdown: 'text' }] } as never;
      })
      .mockImplementationOnce(async (keys, cb, _signal) => {
        if (typeof cb === 'function') (cb as (_key: string) => unknown)(keys[0]);
        return { choices: [{ message: { content: '{}' } }] } as never;
      });
    const { result } = renderHook(() => useAiExtractors({ mistral: ['user-key'] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    const text = await result.current.extractWithMistralOCR(file, 'b64', 'image/png', new AbortController().signal);
    expect(text).toBe('{}');
    expect(aiFetch.fetchAIWithKeyRotation).toHaveBeenCalledTimes(2);
  });
});

describe('useAiExtractors — raceWithAbortSignal no-signal branch (L52)', () => {
  it('returns the promise directly when signal is undefined (no listener installed)', async () => {
    const removeSpy = vi.spyOn(AbortSignal.prototype, 'removeEventListener');
    vi.mocked(aiProxyClient.callMistralViaProxy)
      .mockResolvedValueOnce({ pages: [{ markdown: 'text' }] } as never)
      .mockResolvedValueOnce({ choices: [{ message: { content: '{}' } }] } as never);
    const { result } = renderHook(() => useAiExtractors({ mistral: [] } as unknown as ApiKeys, true, vi.fn()));
    const file = new File(['data'], 'img.png', { type: 'image/png' });
    const text = await result.current.extractWithMistralOCR(file, 'b64', 'image/png', undefined as unknown as AbortSignal);
    expect(text).toBe('{}');
    const abortRemoves = removeSpy.mock.calls.filter(c => c[0] === 'abort');
    expect(abortRemoves.length).toBe(0);
  });
});
