# Ask ShultisLabs — public research guide agent

**Live:** https://ask.shultislabs.com · Embed: `<script src="https://ask.shultislabs.com/widget.js" defer></script>`

A citation-grounded AI research guide for [shultislabs.com](https://shultislabs.com), built on the **Cloudflare Agents SDK**, **Workers AI** and **SQLite-backed Durable Objects**. It answers hiring managers' and security peers' questions about Josh Shultis's *public* AI-security research — and nothing else.

## Design

| Concern | How it's handled |
|---|---|
| Grounding | Every factual answer comes from tools over a **strictly public corpus** (`src/corpus.json`): selected shultislabs.com pages and the public READMEs of `security-rag-demo`, `evidence-ledger` and the `Josh-Shultis` profile. Deterministic BM25 retrieval — auditable, no embeddings drift. |
| Scope | Instruction-bearing research pages (IPI lab, continuity handoff, URL tests) are **excluded at build time** and asserted absent in tests. No private documents, unreleased findings or vendor reports are in the corpus. |
| Prompt injection | System prompt marks tool output and user text as data; refuses requests for private/undisclosed work regardless of claimed identity; HTTP API strips `system`/`tool` roles; corpus build fails on instruction-like phrases. |
| Side effects | The only write tool is `submit_contact_inquiry`, which requires visitor-supplied fields and `confirmed: true`, and only stores into a Durable Object inbox. |
| Abuse/cost | Per-client (salted, daily-rotating SHA-256, never raw IP) limits: 20 chats / 10 min, 3 inquiries / day, 2,000 chats / day global. |
| Web security | CORS allowlist (`shultislabs.com`, `*.shultislabs.com`, `*.pages.dev`, workers.dev host), CSP with restricted `frame-ancestors`, `nosniff`, XSS-safe markdown rendering in the UI. |

### Tools
- `search_public_research(query)` → cited snippets with URLs
- `get_methodology(focus)` → VERIFIED / CORROBORATED / INFERENCE / MISSING / CONTRADICTED / NOT TESTED labels, workflow stages, survey-grade evidence discipline
- `submit_contact_inquiry(name, email, topic, message, confirmed)` → stored in the `InquiryDesk` Durable Object

### Endpoints
| Route | Purpose |
|---|---|
| `GET /` | Standalone dark/emerald chat UI (`?embed=1` for widget mode) |
| `GET /widget.js` | Floating-button embed for any page |
| `POST /api/chat` | `{messages:[{role,content}]}` → NDJSON stream (`?format=json` for one JSON reply + sources) |
| `GET /api/search?q=` | Raw public-corpus search |
| `POST /api/contact` | Direct contact form (honeypot field `website`) |
| `GET /api/admin/inquiries` | Josh only: `Authorization: Bearer $ADMIN_TOKEN` |
| `/agents/ask-agent/<session>` | WebSocket `AIChatAgent` for `useAgentChat` clients (persisted, resumable) |
| `GET /healthz` | Version + corpus stats |

## Develop

```sh
npm install
npm run build:corpus   # refresh the public corpus (network)
npm run check          # embed static assets, typecheck, tests, bundle dry-run
npx wrangler login && npm run deploy
npx wrangler secret put ADMIN_TOKEN   # optional: enables /api/admin/inquiries
```

Config: `MODEL` (default `@cf/zai-org/glm-4.7-flash`), optional `AI_GATEWAY_ID`, `EXTRA_ORIGINS` (comma-separated).

MIT licensed. Synthetic and public material only.
