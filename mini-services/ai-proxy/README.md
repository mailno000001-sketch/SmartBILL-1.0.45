# SmartBILL AI proxy (mini-service)

Optional companion service for the SmartBILL **AI Smart Scanner**. It keeps
Gemini / Mistral / OpenRouter / Groq API keys on the server side (loopback,
port 3001) so keys never reach the browser page. All four providers offer a
FREE API tier — the OpenRouter / Groq legs (v1.0.23) route the additional
free-tier vision models.

- **Without it** the app works exactly as before — the Scanner uses keys
  stored in your browser (direct mode).
- **With it** proxied calls carry the shared secret, keys never leave this
  process, and `/api/health` reports the proxy as **up**. With no provider
  keys configured the proxy uses its built-in local model backend, so the
  Scanner works with zero configuration.

## Run

```bash
cd mini-services/ai-proxy
bun install
cp .env.example .env     # then edit: set SMARTBILL_PROXY_SECRET (and
                         # GEMINI_API_KEY / MISTRAL_API_KEY /
                         # OPENROUTER_API_KEY / GROQ_API_KEY if you have them)
bun run dev              # listens on 127.0.0.1:3001, auto-reloads on changes
```

The SmartBILL web client picks the same secret up from
`NEXT_PUBLIC_AI_PROXY_SECRET` in the main project's `.env` (dev) or at
build time (production). Health reports `authConfigured: false` until the
secret is set — proxied mode is unarmed, not broken.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/ai-proxy/health` | none | `{ ok, authConfigured, service, version, upstream }` (upstream = `google`/`openrouter`/`groq`/`mistral`/`local` per provider — no key counts) |
| POST | `/api/ai-proxy/gemini` | shared secret | `{ target:'gemini', model, payload }` → generateContent |
| POST | `/api/ai-proxy/mistral` | shared secret | `{ target:'mistral', endpoint:'ocr'\|'chat', payload }` |
| POST | `/api/ai-proxy/openrouter` | shared secret | `{ target:'openrouter', model, payload }` → OpenAI chat-completions passthrough (free-tier vision models) |
| POST | `/api/ai-proxy/groq` | shared secret | `{ target:'groq', model, payload }` → OpenAI chat-completions passthrough (free tier) |
| POST | `/api/ai-proxy/models` | shared secret | `{ target:'gemini'\|'mistral' }` → `{ models: [...] }` — model-catalog discovery for key-less browsers (consumed by the web client's `listModelsViaProxy`) |

Hardening: loopback-only bind, constant-time secret compare, 25 MB body cap,
30 req/min/IP rate limit, strict target/model/endpoint whitelists (SSRF-safe),
60 s upstream timeout, OPTIONS preflight refusal, no CORS headers.
