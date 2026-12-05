'use client';
import { useCallback } from 'react';
import { fetchAIWithKeyRotation, buildGeminiFetchOptions, buildMistralOcrFetchOptions, buildMistralChatFetchOptions, buildOpenAiVisionFetchOptions } from '@/services';
import { resolveGeminiDefaultModel, resolveMistralOcrModel, resolveMistralChatModel, resolveOpenRouterModel, resolveGroqModel } from '@/services/ai-models';
import { callGeminiViaProxy, callMistralViaProxy, callOpenAiCompatibleViaProxy } from '@/services/ai-proxy-client';
import { EXTRACTION_PROMPT } from '@/constants';
import { PROMPT_INJECTION_GUARD_SYSTEM } from '@/constants/aiSecurity';
import type { ApiKeys } from '@/types';

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
}
interface MistralOcrResponse {
  pages?: Array<{ markdown?: string }>;
}
interface MistralChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

async function raceWithAbortSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    const err = new Error('Aborted');
    err.name = 'AbortError';
    throw err;
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (v) => { signal.removeEventListener('abort', onAbort); resolve(v); },
      (e) => { signal.removeEventListener('abort', onAbort); reject(e); }
    );
  });
}

export function useAiExtractors(apiKeys: ApiKeys, isOnline: boolean, _showToast: (_msg: string, _type?: string) => void) {

  const getKeysQuiet = useCallback((provider: keyof ApiKeys): string[] => {
    if (!isOnline) return [];
    return (apiKeys[provider] || []).map((k: string) => k.trim()).filter((k: string) => k);
  }, [isOnline, apiKeys]);

  const extractWithGeminiDirect = useCallback(async (base64DataAI: string, aiMime: string, signal: AbortSignal, modelName?: string) => {
  const model = modelName ?? resolveGeminiDefaultModel();
  const geminiPayload = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: EXTRACTION_PROMPT },
          { inlineData: { mimeType: aiMime, data: base64DataAI } },
        ],
      },
    ],
    systemInstruction: {
      parts: [
        { text: PROMPT_INJECTION_GUARD_SYSTEM },
      ],
    },
    generationConfig: {
      temperature: 0.0,
      responseMimeType: 'application/json',
      maxOutputTokens: 50000,
    },
  };
  const userKeys = getKeysQuiet('gemini');
  try {
    const result = (await callGeminiViaProxy(model, geminiPayload, userKeys[0], signal)) as GeminiResponse;
    const text = result?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (text) return text;
    if (userKeys.length === 0) {
      throw new Error('AI returned an empty response. Ensure the ai-proxy companion service is running and configured with GEMINI_API_KEYS, or add a personal API key in Settings.');
    }
  } catch (proxyErr) {
    if (proxyErr instanceof Error && (proxyErr.name === 'AbortError' || signal?.aborted === true)) throw proxyErr;
    if (userKeys.length === 0) {
      if (!isOnline) throw new Error('To use the AI Smart Scanner, connect to the internet.');
      const reason = proxyErr instanceof Error ? proxyErr.message : String(proxyErr);
      throw new Error(`AI scan failed: ${reason}. Ensure the ai-proxy service is running with GEMINI_API_KEYS set, or add a key in Settings.`);
    }
  }
  const fetchOptionsBuilder = (key: string) => buildGeminiFetchOptions(key, model, aiMime, base64DataAI);
  const result = await fetchAIWithKeyRotation(userKeys, fetchOptionsBuilder, signal) as GeminiResponse;
  const text = result?.candidates?.[0]?.content?.parts?.[0]?.text; if (!text) throw new Error("Gemini returned empty response"); return text;
  }, [getKeysQuiet, isOnline]);

  const extractWithMistralOCR = useCallback(async (file: File, base64DataAI: string, aiMime: string, signal: AbortSignal) => {
  const userKeys = getKeysQuiet('mistral');
  if (userKeys.length === 0 && !isOnline) {
    throw new Error('To use the AI Smart Scanner, connect to the internet.');
  }
  const documentUrl = `data:${aiMime};base64,${base64DataAI}`;
  const docType = aiMime.startsWith('image/') ? 'image_url' : 'document_url';
  const docPayload = docType === 'image_url' ? { image_url: documentUrl } : { document_url: documentUrl };
  const ocrPayload = {
    model: resolveMistralOcrModel(),
    document: { type: docType, ...docPayload },
  };
  try {
    const ocrResult = (await raceWithAbortSignal(callMistralViaProxy('ocr', ocrPayload, userKeys[0], signal), signal)) as MistralOcrResponse;
    const markdownText = (ocrResult?.pages || []).map(p => p.markdown).filter(Boolean).join('\n\n---\n\n');
    if (markdownText) {
      const chatPayload = {
        model: resolveMistralChatModel(),
        messages: [
          { role: 'system', content: 'You are a helpful assistant designed to output ONLY JSON. ' + PROMPT_INJECTION_GUARD_SYSTEM },
          { role: 'user', content: `${EXTRACTION_PROMPT}\nDocument Content:\n<DOC>\n${markdownText}\n</DOC>` },
        ],
        temperature: 0.0,
        response_format: { type: 'json_object' },
        max_tokens: 50000,
      };
      const chatResult = (await raceWithAbortSignal(callMistralViaProxy('chat', chatPayload, userKeys[0], signal), signal)) as MistralChatResponse;
      const text = chatResult?.choices?.[0]?.message?.content;
      if (text) return text;
      if (userKeys.length === 0) {
        throw new Error('AI returned an empty response. Ensure the ai-proxy companion service is running and configured with MISTRAL_API_KEYS, or add a personal API key in Settings.');
      }
    }
  } catch (proxyErr) {
    if (proxyErr instanceof Error && (proxyErr.name === 'AbortError' || signal?.aborted === true)) throw proxyErr;
    if (userKeys.length === 0) {
      const reason = proxyErr instanceof Error ? proxyErr.message : String(proxyErr);
      throw new Error(`AI scan failed: ${reason}. Ensure the ai-proxy service is running with MISTRAL_API_KEYS set, or add a key in Settings.`);
    }
  }
  const validKeys = userKeys;
  if (validKeys.length === 0) throw new Error("Missing Mistral API Key");
  const ocrFetchOptions = (key: string) => buildMistralOcrFetchOptions(key, aiMime, base64DataAI);
  const ocrResult = await fetchAIWithKeyRotation(validKeys, ocrFetchOptions, signal) as MistralOcrResponse;
  const markdownText = (ocrResult?.pages || []).map(p => p.markdown).filter(Boolean).join('\n\n---\n\n');
  if (!markdownText) throw new Error("Mistral OCR returned empty text");
  const chatFetchOpts = (key: string) => buildMistralChatFetchOptions(key, markdownText);
  const chatResult = await fetchAIWithKeyRotation(validKeys, chatFetchOpts, signal) as MistralChatResponse;
  const text = chatResult?.choices?.[0]?.message?.content;
  if (!text) throw new Error("Mistral Chat returned empty response");
  return text;
  }, [getKeysQuiet, isOnline]);

  const extractWithOpenAiVision = useCallback(async (
    provider: 'openrouter' | 'groq',
    base64DataAI: string,
    aiMime: string,
    signal: AbortSignal
  ): Promise<string> => {
    const model = provider === 'openrouter' ? resolveOpenRouterModel() : resolveGroqModel();
    const userKeys = getKeysQuiet(provider);
    if (userKeys.length === 0 && !isOnline) {
      throw new Error('To use the AI Smart Scanner, connect to the internet.');
    }
    const payload = {
      model,
      messages: [
        { role: 'system', content: 'You are a helpful assistant designed to output ONLY JSON. ' + PROMPT_INJECTION_GUARD_SYSTEM },
        {
          role: 'user',
          content: [
            { type: 'text', text: EXTRACTION_PROMPT },
            { type: 'image_url', image_url: { url: `data:${aiMime};base64,${base64DataAI}` } },
          ] as Array<Record<string, unknown>>,
        },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.0,
      max_tokens: 50000,
    };
    try {
      const result = (await raceWithAbortSignal(
        callOpenAiCompatibleViaProxy(provider, model, payload, userKeys[0], signal),
        signal
      )) as MistralChatResponse;
      const text = result?.choices?.[0]?.message?.content;
      if (text) return text;
      if (userKeys.length === 0) {
        const label = provider === 'openrouter' ? 'OpenRouter' : 'Groq';
        throw new Error(`AI returned an empty response. Ensure the ai-proxy companion service is running and configured with ${provider === 'openrouter' ? 'OPENROUTER_API_KEYS' : 'GROQ_API_KEYS'}, or add a personal ${label} API key in Settings.`);
      }
    } catch (proxyErr) {
      if (proxyErr instanceof Error && (proxyErr.name === 'AbortError' || signal?.aborted === true)) throw proxyErr;
      if (userKeys.length === 0) {
        if (!isOnline) throw new Error('To use the AI Smart Scanner, connect to the internet.');
        const reason = proxyErr instanceof Error ? proxyErr.message : String(proxyErr);
        throw new Error(`AI scan failed: ${reason}. Ensure the ai-proxy service is running with ${provider === 'openrouter' ? 'OPENROUTER_API_KEYS' : 'GROQ_API_KEYS'} set, or add a key in Settings.`);
      }
    }
    const fetchOptionsBuilder = (key: string) => buildOpenAiVisionFetchOptions(provider, key, aiMime, base64DataAI);
    const result = await fetchAIWithKeyRotation(userKeys, fetchOptionsBuilder, signal) as MistralChatResponse;
    const text = result?.choices?.[0]?.message?.content;
    if (!text) {
      const label = provider === 'openrouter' ? 'OpenRouter' : 'Groq';
      throw new Error(`${label} returned empty response`);
    }
    return text;
  }, [getKeysQuiet, isOnline]);

  return { extractWithGeminiDirect, extractWithMistralOCR, extractWithOpenAiVision };
}
