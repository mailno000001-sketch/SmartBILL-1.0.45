
import { EXTRACTION_PROMPT } from '@/constants';
import { PROMPT_INJECTION_GUARD_SYSTEM } from '@/constants/aiSecurity';
import { resolveMistralOcrModel, resolveMistralChatModel, resolveOpenRouterModel, resolveGroqModel } from './ai-models';

const wrapDoc = (markdownText: string): string =>
  `<DOC>\n${markdownText}\n</DOC>`;

export const buildGeminiFetchOptions = (
  key: string,
  modelName: string,
  aiMime: string,
  base64DataAI: string
): { url: string; options: RequestInit } => {
  if (!/^[a-zA-Z0-9.\-_]+$/.test(modelName)) {
    throw new Error(`Invalid Gemini model name (path-traversal suspect): "${modelName}"`);
  }
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
    options: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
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
      }),
    },
  };
};

export const buildMistralOcrFetchOptions = (
  key: string,
  aiMime: string,
  base64DataAI: string
): { url: string; options: RequestInit } => {
  const documentUrl = `data:${aiMime};base64,${base64DataAI}`;
  const docType = aiMime.startsWith('image/') ? 'image_url' : 'document_url';
  const docPayload =
    docType === 'image_url' ? { image_url: documentUrl } : { document_url: documentUrl };
  return {
    url: 'https://api.mistral.ai/v1/ocr',
    options: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: resolveMistralOcrModel(),
        document: { type: docType, ...docPayload },
      }),
    },
  };
};

export const buildMistralChatFetchOptions = (
  key: string,
  markdownText: string
): { url: string; options: RequestInit } => ({
  url: 'https://api.mistral.ai/v1/chat/completions',
  options: {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: resolveMistralChatModel(),
      messages: [
        {
          role: 'system',
          content:
            'You are a helpful assistant designed to output ONLY JSON. ' +
            PROMPT_INJECTION_GUARD_SYSTEM,
        },
        {
          role: 'user',
          content: `${EXTRACTION_PROMPT}\nDocument Content:\n${wrapDoc(markdownText)}`,
        },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.0,
      max_tokens: 50000,
    }),
  },
});

type OpenAiCompatibleProvider = 'openrouter' | 'groq';

const OPENAI_COMPATIBLE_BASE_URLS: Record<OpenAiCompatibleProvider, string> = {
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
};

export const buildOpenAiVisionFetchOptions = (
  provider: OpenAiCompatibleProvider,
  key: string,
  aiMime: string,
  base64DataAI: string
): { url: string; options: RequestInit } => {
  const model = provider === 'openrouter'
    ? resolveOpenRouterModel()
    : resolveGroqModel();
  return {
    url: OPENAI_COMPATIBLE_BASE_URLS[provider],
    options: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'system',
            content: 'You are a helpful assistant designed to output ONLY JSON. ' +
              PROMPT_INJECTION_GUARD_SYSTEM,
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: EXTRACTION_PROMPT },
              { type: 'image_url', image_url: { url: `data:${aiMime};base64,${base64DataAI}` } },
            ],
          },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.0,
        max_tokens: 50000,
      }),
    },
  };
};
