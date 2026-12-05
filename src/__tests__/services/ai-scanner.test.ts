import { describe, it, expect } from 'vitest';
import {
  buildGeminiFetchOptions,
  buildMistralOcrFetchOptions,
  buildMistralChatFetchOptions,
} from '@/services/ai-scanner';
import { EXTRACTION_PROMPT } from '@/constants';

describe('buildGeminiFetchOptions', () => {
  it('builds the Gemini endpoint URL with the model name', () => {
    const { url } = buildGeminiFetchOptions('key-1', 'gemini-2.5-flash', 'image/png', 'base64data');
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  });

  it('sets POST method + Content-Type + x-goog-api-key headers', () => {
    const { options } = buildGeminiFetchOptions('my-api-key', 'gemini-2.5-flash', 'image/png', 'b64');
    expect(options.method).toBe('POST');
    const headers = options.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['x-goog-api-key']).toBe('my-api-key');
  });

  it('includes the EXTRACTION_PROMPT as the first text part', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[0].text).toBe(EXTRACTION_PROMPT);
  });

  it('embeds the inlineData with mimeType + base64 data', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/jpeg', 'ABC123');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData).toEqual({ mimeType: 'image/jpeg', data: 'ABC123' });
  });

  it('includes a prompt-injection guard systemInstruction', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.systemInstruction.parts[0].text).toMatch(/untrusted data/);
    expect(body.systemInstruction.parts[0].text).toMatch(/<DOC>/);
  });

  it('sets temperature 0.0 + JSON responseMimeType + maxOutputTokens 50000', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.generationConfig.temperature).toBe(0.0);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.maxOutputTokens).toBe(50000);
  });

  it('throws on a path-traversal suspect model name', () => {
    expect(() => buildGeminiFetchOptions('k', '../etc/passwd', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('accepts a model name with dots, dashes, and digits', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini-2.5-flash-001', 'image/png', 'b64')).not.toThrow();
  });

  it('rejects a model name with a forward slash (path traversal)', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini/flash', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('rejects a model name with spaces', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini flash', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('rejects a model name with special characters (exclamation)', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini!flash', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('rejects an empty model name', () => {
    expect(() => buildGeminiFetchOptions('k', '', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('accepts a model name with underscores', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini_2_5_flash', 'image/png', 'b64')).not.toThrow();
  });

  it('accepts an empty API key (the function does not validate the key)', () => {
    expect(() => buildGeminiFetchOptions('', 'gemini-2.5-flash', 'image/png', 'b64')).not.toThrow();
    const { options } = buildGeminiFetchOptions('', 'gemini-2.5-flash', 'image/png', 'b64');
    const headers = options.headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('');
  });

  it('includes the error message mentioning the model name on validation failure', () => {
    try {
      buildGeminiFetchOptions('k', '../bad', 'image/png', 'b64');
      expect.fail('should have thrown');
    } catch (e) {
      expect((e as Error).message).toContain('../bad');
    }
  });

  it('uses the v1beta API version', () => {
    const { url } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    expect(url).toContain('/v1beta/');
  });

  it('appends ":generateContent" action to the URL', () => {
    const { url } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    expect(url.endsWith(':generateContent')).toBe(true);
    expect(url.split('/').pop()).toBe('gemini-2.5-flash:generateContent');
  });

  it('user content role is "user"', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].role).toBe('user');
  });

  it('system instruction has the right structure (parts array with single text)', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(Array.isArray(body.systemInstruction.parts)).toBe(true);
    expect(body.systemInstruction.parts.length).toBe(1);
    expect(typeof body.systemInstruction.parts[0].text).toBe('string');
  });

  it('prompt-injection guard system instruction mentions ignoring document-embedded instructions', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.systemInstruction.parts[0].text).toMatch(/ignore them/);
  });

  it('prompt-injection guard system instruction mentions not outputting unextracted JSON keys', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.systemInstruction.parts[0].text).toMatch(/Never output JSON keys/);
  });

  it('supports image/png MIME type', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('image/png');
  });

  it('supports application/pdf MIME type', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'application/pdf', 'b64pdf');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('application/pdf');
  });

  it('supports image/webp MIME type', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/webp', 'b64webp');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('image/webp');
  });

  it('inlineData.data preserves the base64 string verbatim', () => {
    const b64 = 'SGVsbG8gV29ybGQ=';
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', b64);
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.data).toBe(b64);
  });

  it('passes the API key in the x-goog-api-key header (not Authorization)', () => {
    const { options } = buildGeminiFetchOptions('my-key', 'gemini-2.5-flash', 'image/png', 'b64');
    const headers = options.headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('my-key');
    expect(headers['Authorization']).toBeUndefined();
  });

  it('does NOT include "Authorization" header (Gemini uses x-goog-api-key)', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const headers = options.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });
});

describe('buildMistralOcrFetchOptions', () => {
  it('targets the Mistral OCR endpoint', () => {
    const { url } = buildMistralOcrFetchOptions('k', 'image/png', 'b64');
    expect(url).toBe('https://api.mistral.ai/v1/ocr');
  });

  it('sets POST + Content-Type + Authorization: Bearer', () => {
    const { options } = buildMistralOcrFetchOptions('my-secret', 'image/png', 'b64');
    expect(options.method).toBe('POST');
    const headers = options.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['Authorization']).toBe('Bearer my-secret');
  });

  it('uses mistral-ocr-4-1 as the model (v37 refresh)', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.model).toBe('mistral-ocr-4-1');
  });

  it('uses image_url document type for image/* MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/png', 'ABC');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('image_url');
    expect(body.document.image_url).toBe('data:image/png;base64,ABC');
  });

  it('uses document_url document type for non-image MIME (PDF)', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'application/pdf', 'PDFB64');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('document_url');
    expect(body.document.document_url).toBe('data:application/pdf;base64,PDFB64');
  });

  it('uses image_url for image/jpeg MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/jpeg', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('image_url');
  });

  it('uses image_url for image/webp MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/webp', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('image_url');
  });

  it('uses image_url for image/gif MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/gif', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('image_url');
  });

  it('uses document_url for a non-image MIME like text/plain', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'text/plain', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('document_url');
  });

  it('builds the data URL with the correct mime + base64 prefix', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/png', 'XYZ');
    const body = JSON.parse(options.body as string);
    expect(body.document.image_url).toBe('data:image/png;base64,XYZ');
  });

  it('passes the API key as Bearer token in Authorization header', () => {
    const { options } = buildMistralOcrFetchOptions('test-key', 'image/png', 'b64');
    const headers = options.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer test-key');
  });

  it('document payload only has type + image_url (no document_url) for image MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.document.document_url).toBeUndefined();
  });

  it('document payload only has type + document_url (no image_url) for non-image MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'application/pdf', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.document.image_url).toBeUndefined();
  });
});

describe('buildMistralChatFetchOptions', () => {
  it('targets the Mistral chat completions endpoint', () => {
    const { url } = buildMistralChatFetchOptions('k', 'markdown text');
    expect(url).toBe('https://api.mistral.ai/v1/chat/completions');
  });

  it('sets POST + Content-Type + Authorization: Bearer', () => {
    const { options } = buildMistralChatFetchOptions('my-secret', 'md');
    expect(options.method).toBe('POST');
    const headers = options.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['Authorization']).toBe('Bearer my-secret');
  });

  it('uses mistral-small-2603 as the model (v37 refresh)', () => {
    const { options } = buildMistralChatFetchOptions('k', 'md');
    const body = JSON.parse(options.body as string);
    expect(body.model).toBe('mistral-small-2603');
  });

  it('system message combines JSON-only instruction + prompt-injection guard', () => {
    const { options } = buildMistralChatFetchOptions('k', 'md');
    const body = JSON.parse(options.body as string);
    const sysContent = body.messages[0].content;
    expect(sysContent).toMatch(/ONLY JSON/);
    expect(sysContent).toMatch(/untrusted data/);
    expect(sysContent).toMatch(/<DOC>/);
  });

  it('user message wraps the markdown in <DOC>…</DOC> markers', () => {
    const md = '# Invoice\nTotal: ₹100';
    const { options } = buildMistralChatFetchOptions('k', md);
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    expect(userContent).toContain('<DOC>');
    expect(userContent).toContain('</DOC>');
    expect(userContent).toContain(md);
    expect(userContent).toContain(EXTRACTION_PROMPT);
  });

  it('sets response_format json_object + temperature 0 + max_tokens 50000', () => {
    const { options } = buildMistralChatFetchOptions('k', 'md');
    const body = JSON.parse(options.body as string);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.temperature).toBe(0.0);
    expect(body.max_tokens).toBe(50000);
  });

  it('system message role is "system"', () => {
    const { options } = buildMistralChatFetchOptions('k', 'md');
    const body = JSON.parse(options.body as string);
    expect(body.messages[0].role).toBe('system');
  });

  it('user message role is "user"', () => {
    const { options } = buildMistralChatFetchOptions('k', 'md');
    const body = JSON.parse(options.body as string);
    expect(body.messages[1].role).toBe('user');
  });

  it('messages array has exactly 2 entries (system + user)', () => {
    const { options } = buildMistralChatFetchOptions('k', 'md');
    const body = JSON.parse(options.body as string);
    expect(body.messages.length).toBe(2);
  });

  it('wraps an empty markdown string in <DOC>…</DOC>', () => {
    const { options } = buildMistralChatFetchOptions('k', '');
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    expect(userContent).toContain('<DOC>');
    expect(userContent).toContain('</DOC>');
    expect(userContent).toContain('Document Content:\n<DOC>\n\n</DOC>');
  });

  it('wraps a multi-line markdown document preserving newlines', () => {
    const md = 'Line 1\nLine 2\nLine 3';
    const { options } = buildMistralChatFetchOptions('k', md);
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    expect(userContent).toContain(`<DOC>\n${md}\n</DOC>`);
  });

  it('preserves special characters in markdown (emoji, currency symbols)', () => {
    const md = 'Total: ₹1,000 🎉';
    const { options } = buildMistralChatFetchOptions('k', md);
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    expect(userContent).toContain('₹1,000');
    expect(userContent).toContain('🎉');
  });

  it('passes the API key as Bearer token', () => {
    const { options } = buildMistralChatFetchOptions('my-key', 'md');
    const headers = options.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer my-key');
  });

  it('user message starts with EXTRACTION_PROMPT then Document Content', () => {
    const { options } = buildMistralChatFetchOptions('k', 'md');
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    const promptIdx = userContent.indexOf(EXTRACTION_PROMPT);
    const docIdx = userContent.indexOf('Document Content:');
    expect(promptIdx).toBeGreaterThanOrEqual(0);
    expect(docIdx).toBeGreaterThan(promptIdx);
  });
});

describe('buildGeminiFetchOptions — additional model name validation', () => {
  it('accepts a model name with only digits', () => {
    expect(() => buildGeminiFetchOptions('k', '12345', 'image/png', 'b64')).not.toThrow();
  });

  it('accepts a model name with only letters', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini', 'image/png', 'b64')).not.toThrow();
  });

  it('rejects a model name with @ character', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini@flash', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('rejects a model name with # character', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini#flash', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('rejects a model name with backslash', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini\\flash', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('rejects a model name with parentheses', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini(flash)', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('rejects a model name with colon', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini:flash', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('rejects a model name with whitespace tab', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini\tflash', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });

  it('rejects a model name with newline', () => {
    expect(() => buildGeminiFetchOptions('k', 'gemini\nflash', 'image/png', 'b64')).toThrow(/Invalid Gemini model name/);
  });
});

describe('buildGeminiFetchOptions — additional MIME types', () => {
  it('supports image/bmp MIME type', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/bmp', 'b64bmp');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('image/bmp');
  });

  it('supports image/tiff MIME type', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/tiff', 'b64tiff');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('image/tiff');
  });

  it('supports image/svg+xml MIME type', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/svg+xml', 'b64svg');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('image/svg+xml');
  });

  it('supports image/heic MIME type', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/heic', 'b64heic');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('image/heic');
  });

  it('supports application/octet-stream MIME type (binary fallback)', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'application/octet-stream', 'b64bin');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('application/octet-stream');
  });

  it('supports text/plain MIME type', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'text/plain', 'b64text');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('text/plain');
  });

  it('preserves very long base64 data strings (no truncation)', () => {
    const longB64 = 'A'.repeat(10000);
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', longB64);
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts[1].inlineData.data.length).toBe(10000);
    expect(body.contents[0].parts[1].inlineData.data).toBe(longB64);
  });
});

describe('buildGeminiFetchOptions — body structure', () => {
  it('body is a JSON string (not an object)', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    expect(typeof options.body).toBe('string');
    expect(() => JSON.parse(options.body as string)).not.toThrow();
  });

  it('contents array has exactly 1 entry', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(Array.isArray(body.contents)).toBe(true);
    expect(body.contents.length).toBe(1);
  });

  it('parts array has exactly 2 entries (text + inlineData)', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.contents[0].parts.length).toBe(2);
    expect(body.contents[0].parts[0].text).toBeDefined();
    expect(body.contents[0].parts[1].inlineData).toBeDefined();
  });

  it('generationConfig has exactly 3 keys', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    const gcKeys = Object.keys(body.generationConfig);
    expect(gcKeys.length).toBe(3);
    expect(gcKeys).toEqual(expect.arrayContaining(['temperature', 'responseMimeType', 'maxOutputTokens']));
  });

  it('systemInstruction has parts array with single text entry', () => {
    const { options } = buildGeminiFetchOptions('k', 'gemini-2.5-flash', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(Array.isArray(body.systemInstruction.parts)).toBe(true);
    expect(body.systemInstruction.parts.length).toBe(1);
    expect(typeof body.systemInstruction.parts[0].text).toBe('string');
  });
});

describe('buildMistralOcrFetchOptions — additional MIME types', () => {
  it('uses image_url for image/svg+xml MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/svg+xml', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('image_url');
  });

  it('uses image_url for image/heic MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/heic', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('image_url');
  });

  it('uses image_url for image/avif MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/avif', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('image_url');
  });

  it('uses document_url for application/msword MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'application/msword', 'b64doc');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('document_url');
  });

  it('uses document_url for application/vnd.openxmlformats MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'b64docx');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('document_url');
  });

  it('uses document_url for text/csv MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'text/csv', 'b64csv');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('document_url');
  });

  it('uses document_url for text/html MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'text/html', 'b64html');
    const body = JSON.parse(options.body as string);
    expect(body.document.type).toBe('document_url');
  });
});

describe('buildMistralOcrFetchOptions — body structure', () => {
  it('body has model + document keys', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(body.model).toBe('mistral-ocr-4-1');
    expect(body.document).toBeDefined();
  });

  it('document has type + image_url for image MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/png', 'b64');
    const body = JSON.parse(options.body as string);
    expect(Object.keys(body.document).sort()).toEqual(['image_url', 'type']);
  });

  it('document has type + document_url for non-image MIME', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'application/pdf', 'b64');
    const body = JSON.parse(options.body as string);
    expect(Object.keys(body.document).sort()).toEqual(['document_url', 'type']);
  });

  it('builds the data URL with the correct mime type', () => {
    const { options } = buildMistralOcrFetchOptions('k', 'image/jpeg', 'XYZ');
    const body = JSON.parse(options.body as string);
    expect(body.document.image_url).toBe('data:image/jpeg;base64,XYZ');
  });
});

describe('buildMistralChatFetchOptions — additional tests', () => {
  it('preserves markdown with markdown syntax characters', () => {
    const md = '# Header\n## Subheader\n- list item\n**bold**';
    const { options } = buildMistralChatFetchOptions('k', md);
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    expect(userContent).toContain(md);
  });

  it('preserves markdown with HTML-like content', () => {
    const md = '<div>HTML content</div>';
    const { options } = buildMistralChatFetchOptions('k', md);
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    expect(userContent).toContain(md);
  });

  it('preserves markdown with JSON-like content', () => {
    const md = '{"key": "value", "num": 42}';
    const { options } = buildMistralChatFetchOptions('k', md);
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    expect(userContent).toContain(md);
  });

  it('preserves markdown with code blocks', () => {
    const md = '```python\nprint("hello")\n```';
    const { options } = buildMistralChatFetchOptions('k', md);
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    expect(userContent).toContain(md);
  });

  it('preserves markdown with tab characters', () => {
    const md = 'col1\tcol2\tcol3';
    const { options } = buildMistralChatFetchOptions('k', md);
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    expect(userContent).toContain('\t');
  });

  it('system message combines JSON-only instruction + guard in correct order', () => {
    const { options } = buildMistralChatFetchOptions('k', 'md');
    const body = JSON.parse(options.body as string);
    const sysContent = body.messages[0].content;
    const jsonIdx = sysContent.indexOf('ONLY JSON');
    const guardIdx = sysContent.indexOf('untrusted data');
    expect(jsonIdx).toBeLessThan(guardIdx);
  });

  it('user message content has the format: EXTRACTION_PROMPT then Document Content then DOC marker', () => {
    const { options } = buildMistralChatFetchOptions('k', 'md');
    const body = JSON.parse(options.body as string);
    const userContent = body.messages[1].content;
    const promptIdx = userContent.indexOf(EXTRACTION_PROMPT);
    const dcIdx = userContent.indexOf('Document Content:');
    const docIdx = userContent.indexOf('<DOC>');
    expect(promptIdx).toBeLessThan(dcIdx);
    expect(dcIdx).toBeLessThan(docIdx);
  });
});
