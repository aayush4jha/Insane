# Architecture

## Goals

- **Multi-tenant SaaS** with strict organization-level isolation (Postgres RLS + app-layer checks).
- **AI employees** = long-lived, versioned, instruction+knowledge+tool-scoped agents, not stateless chat wrappers.
- **Provider-agnostic LLM layer** so model choice is config, not code.
- **One agent engine** callable from any channel (chat, WhatsApp, email, voice webhooks).
- **Honest status**: every surface either works or is clearly marked stubbed.

## Services

### `apps/web` — Next.js 15

- App Router. Server actions only for trivial mutations; everything substantive is a REST route under `/api/*`.
- Auth via Supabase Auth (JWT in HttpOnly cookie). Server routes verify the JWT and resolve the caller's `organization_members` row to enforce RBAC.
- Tailwind + shadcn/ui for the dashboard. Marketing pages use the same system to avoid brand drift.
- Talks to the agent service over HTTP with a shared secret (`AGENT_SERVICE_SHARED_SECRET`) in the `x-agent-key` header. Never exposes LLM keys to the browser.

### `apps/agent` — Python FastAPI

- Owns the agent loop: load employee → fetch conversation + relevant knowledge → call LLM → optionally call tools → persist → stream back.
- LLM provider adapter (`llm/`) hides OpenAI/Anthropic/Gemini differences behind one `chat(messages, tools, stream=…)` call.
- Tool registry (`tools/`) — each tool declares its JSON schema, required permissions, whether it needs human approval, and implementation. Permissions are re-checked at execution time against `employee_tools`.
- RAG retrieval (`rag/`) — pgvector cosine search with tenant + knowledge-collection filters baked into the SQL (never trusts caller for `organization_id`).

### Postgres

- Single DB, one schema. `organization_id` on every tenant-scoped table.
- RLS policies + `set_config('app.organization_id', …, true)` per request as defense in depth. App layer still filters by org on every query.
- `pgvector` for `document_chunks.embedding`. IVFFlat index tuned for ~1M chunks initially.

### Redis

- Rate limiting, idempotency keys for webhooks, transient agent state (approval tokens), and BullMQ-compatible job queues for ingestion workers.

## Data isolation

Three layers, in order:
1. Session JWT identifies the user and their memberships.
2. Every API handler calls `requireOrgMember(orgId, permission)` which 403s if the user isn't a member or lacks the permission.
3. Postgres RLS enforces `organization_id = current_setting('app.organization_id')` on reads/writes.

A broken app layer alone cannot leak data across tenants; a missing RLS policy alone cannot either.

## Agent execution flow

```
inbound event (chat msg / webhook / cron)
   │
   ▼
resolve org + employee + channel permissions
   │
   ▼
load: employee.instructions, conversation.recent_messages, pinned facts
   │
   ▼
RAG: top-k chunks from employee's assigned knowledge collections
   │
   ▼
LLM.call(system=instructions+context, messages, tools=employee.tools)
   │
   ├── text response ─► persist message, stream to client
   │
   └── tool_calls ──► for each:
                       ├─ validate against employee_tools (permission re-check)
                       ├─ if requires_approval → create approval_request, pause
                       └─ else execute, record result, loop back to LLM
```

Hard limits: max 10 tool-call iterations, 60s per LLM call, per-org daily token budget, per-employee concurrency cap.

## Why not Kubernetes / microservices yet

Two services (web, agent) + managed Postgres + managed Redis gets us to the first paying customers. Only split further when a single component actually hurts.

## Known gaps vs the spec

See `DEVELOPMENT_STATUS.md` — the spec is comprehensive; this foundation implements the core agent loop, multi-tenancy, RAG, and the dashboard skeleton. Integrations (WhatsApp, voice, CRMs, payments), workflow builder, and super-admin panel are scaffolded with interfaces but not wired to live providers.
