# Development status

Honest, per-area status against the master product spec.

Legend: ✅ working · 🟡 partial (code paths exist, needs config / UI polish / tests) · 🔴 stubbed or absent

Last updated: 2026-12-18

---

## 1 · Foundation

| Item | Status | Notes |
|---|---|---|
| Monorepo layout (`apps/web`, `apps/agent`, `infra/sql`) | ✅ | |
| Postgres schema | ✅ | 30+ tables; see `infra/sql/0001_init.sql` |
| pgvector + IVFFlat index | ✅ | 1536-dim (OpenAI small). Swap index + col width if changing model |
| Row-Level Security | ✅ | Every tenant table; session vars `app.organization_id` / `app.user_id` |
| Seed plans | ✅ | starter / growth / business / enterprise |
| docker-compose (Postgres + Redis) | ✅ | |
| `.env.example` | ✅ | Every provider the spec mentions |
| Migrations runner / tool | 🔴 | Run `psql -f` manually for now. Add sqitch/goose when repo stabilises |

## 2 · Multi-tenant auth & orgs

| | | |
|---|---|---|
| Supabase auth (email+password) | 🟡 | Pages + routes done; Supabase project URL/keys must be set |
| Users table sync on sign-in | ✅ | `POST /api/auth/sync` |
| Organization create (slug, country, 14-day trial) | ✅ | |
| Memberships & roles | ✅ | `owner/admin/manager/employee/analyst`; `requireRole` helper |
| RBAC enforced server-side | 🟡 | `requireActiveOrg` gates every tenant handler; fine-grained permission matrix not yet wired into every route |
| Team invitations | 🔴 | UI placeholder in settings; endpoint TBD |
| Audit log writes | 🔴 | Table exists; app routes don't emit yet |

## 3 · AI employees

| | | |
|---|---|---|
| Marketplace templates | ✅ | 4 employees (Sales, Support, Receptionist, Operations) with real instructions |
| Hire-from-template | ✅ | Clones template into a draft + v1 version row in one txn |
| Custom employee builder | 🟡 | Name/role/instructions form live. Multi-step (knowledge/tools/channels) screens pending |
| Versioning + rollback | 🟡 | Schema supports; UI only shows current version |
| Activate / pause / archive | 🟡 | activate + pause work; archive UI TBD |
| Per-employee knowledge assignment | 🔴 | `employee_knowledge` schema ready; UI pending |
| Per-employee tool assignment & approvals | 🔴 | `employee_tools` schema ready; UI pending |

## 4 · Agent engine

| | | |
|---|---|---|
| LLM adapter (OpenAI + Anthropic + Gemini) | ✅ | REST-only; no SDK lock-in |
| Streaming + tool-calling | ✅ | OpenAI & Anthropic streaming; Gemini non-streaming for now |
| Agent loop (plan → tools → observe) with iteration limit | ✅ | `max_tool_iterations` default 10 |
| System prompt + retrieved context framing | ✅ | Retrieval marked as reference, not instructions — prompt-injection defence |
| Agent session tracing | ✅ | `agent_sessions` row per turn, token & iteration counts |
| Tool permission re-check at exec time | ✅ | `_execute_tool` rejects any tool not in `employee_tools` (plus `knowledge.search` + `handoff.escalate` as implicit safe defaults) |
| Human-in-the-loop approvals | 🟡 | Table + tool flag exist; the loop does not yet pause for them (next iteration) |
| Per-org token / cost budget | 🔴 | Usage rows written; enforcement TBD |
| Evaluation / regression harness | 🔴 | |

## 5 · Knowledge base & RAG

| | | |
|---|---|---|
| KB collections | 🟡 | Create + list live; rename/delete UI pending |
| Document ingest (PDF / DOCX / HTML / TXT) | ✅ | Parsers in `app/rag/parse.py`; agent service `POST /v1/ingest` |
| Chunking | ✅ | Paragraph > sentence pack with overlap |
| Embeddings | ✅ | Batched (64/req); OpenAI small by default |
| Vector search | ✅ | pgvector cosine with KB-scope filter |
| Upload UI from the dashboard | 🔴 | Ingest endpoint takes `file_path`; the browser upload → S3 → ingest pipeline is next |
| Website crawl | 🔴 | |
| Re-indexing on model change | 🔴 | Ingest is idempotent per doc; batch re-embed utility TBD |

## 6 · Communication channels

| | | |
|---|---|---|
| In-dashboard chat (test harness) | ✅ | Streams through the agent service |
| Voice input in chat (browser STT via Web Speech API) | ✅ | Chrome/Safari get live interim transcription free |
| Voice input fallback (server STT via Whisper) | 🟡 | Endpoint live; lights up when `OPENAI_API_KEY` is set on the agent |
| Voice output (TTS via Web Speech Synthesis) | ✅ | Per-user "Read aloud" toggle in the chat panel |
| Language: en-US, en-IN, hi-IN | ✅ | Selector in chat panel; passes to STT + TTS |
| Public web-chat widget | 🔴 | Embed code generator + public endpoint pending |
| WhatsApp Cloud API | 🔴 | env vars reserved; webhook route + template mgmt TBD |
| Gmail (OAuth) | 🔴 | env vars reserved |
| Google Calendar | 🔴 | env vars reserved |
| Voice *employees* (inbound phone calls via Retell / Vapi / Twilio) | 🔴 | separate from voice input above — needs provider account + webhook route |

Every channel ingress will funnel into the same `/v1/chat` entry point; the
agent loop does not care about the channel.

## 7 · Integrations & tools

| | | |
|---|---|---|
| Integrations catalog page | ✅ | 9 providers listed with connection status |
| OAuth / credential storage | 🟡 | Tables + encryption shape ready (`integration_credentials.encrypted_*`); OAuth flows not implemented |
| Built-in tools: `knowledge.search`, `crm.create_lead`, `handoff.escalate` | ✅ | |
| Provider-specific tools (Gmail send, Calendar book, HubSpot upsert, …) | 🔴 | Framework ready — each lands as a new `ToolDefinition` |

## 8 · Workflow automation

| | | |
|---|---|---|
| Tables for workflows / versions / executions | ✅ | |
| Visual builder (React Flow) | 🔴 | |
| Trigger runners | 🔴 | |

## 9 · SaaS billing

| | | |
|---|---|---|
| Plans + subscriptions tables | ✅ | |
| 14-day trial on signup | ✅ | |
| Plan-limit enforcement on employee create | ✅ | |
| Razorpay / Stripe checkout | 🔴 | env vars reserved |
| Invoice download, webhooks, upgrades/downgrades | 🔴 | |
| Usage-based line items | 🟡 | `usage_records` writes happen; aggregation + invoice line TBD |

## 10 · Super admin panel

| | | |
|---|---|---|
| | 🔴 | separate `/admin` app not started |

## 11 · Observability & ops

| | | |
|---|---|---|
| Structured logging | 🟡 | FastAPI default; add JSON logs + request ids |
| Sentry hook | 🔴 | env var reserved |
| OpenTelemetry tracing | 🔴 | env var reserved |
| CI pipeline | 🔴 | |

## 12 · Tests

| | | |
|---|---|---|
| Unit | 🔴 | |
| Integration (DB RLS, agent loop) | 🔴 | |
| Playwright end-to-end | 🔴 | |

---

## What's commercially launch-ready today

Nothing yet. Readiness requires: (a) at least one real channel other than the
test chat, (b) one real payment flow (Razorpay), (c) upload-from-browser for
knowledge, (d) OAuth for Gmail + Calendar so the Receptionist can actually
book, (e) a minimum test suite covering tenant isolation. That shortlist is the
next milestone, not a rewrite.

## What's useful today

- You can read every table and policy and decide whether this shape fits.
- You can bring up Postgres, run both services, create an org, hire a template
  employee, and chat with it end-to-end if an LLM key is in `.env`.
- The agent loop already enforces tool permissions, writes usage, traces
  sessions, and keeps retrieved knowledge separate from instructions (no
  prompt-injection pass-through).
