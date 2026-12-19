# Development status

Honest, per-area status against the master product spec.

Legend: ✅ working · 🟡 partial (code paths exist, needs config / UI polish / tests) · 🔴 stubbed or absent

Last updated: 2026-12-19 (through stage 17)

---

## 1 · Foundation

| Item | Status | Notes |
|---|---|---|
| Monorepo layout (`apps/web`, `apps/agent`, `infra/sql`) | ✅ | |
| Postgres schema | ✅ | 30+ tables plus `widgets` + `whatsapp_numbers`; see `infra/sql/` |
| pgvector + IVFFlat index | ✅ | 1536-dim (OpenAI small). Swap index + col width if changing model |
| Row-Level Security | ✅ | Every tenant table; session vars `app.organization_id` / `app.user_id`. Verified by the stage-16 integration tests |
| Seed plans | ✅ | starter / growth / business / enterprise |
| docker-compose (Postgres + Redis) | ✅ | Postgres bound on host port 5433 to avoid local collisions |
| `.env.example` | ✅ | Every provider the spec mentions, plus `APP_ENCRYPTION_KEY`, `PLATFORM_ADMIN_EMAILS`, `WHATSAPP_APP_SECRET` |
| Migrations runner / tool | 🔴 | Run `psql -f` manually for now. Add sqitch/goose when repo stabilises |

## 2 · Multi-tenant auth & orgs

| | | |
|---|---|---|
| Supabase auth (email+password) | 🟡 | Pages + routes done; Supabase project URL/keys must be set |
| Users table sync on sign-in | ✅ | `POST /api/auth/sync` |
| Organization create (slug, country, 14-day trial) | ✅ | |
| Memberships & roles | ✅ | `owner/admin/manager/employee/analyst`; `requireRole` helper |
| RBAC enforced server-side | 🟡 | `requireActiveOrg` gates every tenant handler; fine-grained permission matrix is spread across routes rather than one central policy |
| Team invitations | 🔴 | UI placeholder in settings; endpoint TBD |
| Audit log writes | ✅ | `recordAudit` wrapper; every state-changing route emits one. Audit view in Settings |

## 3 · AI employees

| | | |
|---|---|---|
| Marketplace templates | ✅ | 4 employees (Sales, Support, Receptionist, Operations) with real instructions |
| Hire-from-template | ✅ | Clones template into a draft + v1 version row in one txn |
| Custom employee builder | 🟡 | Name/role/instructions form live. Multi-step channel-picker UI pending |
| Versioning + rollback | 🟡 | Schema supports; UI only shows current version |
| Activate / pause / archive | 🟡 | activate + pause work; archive UI TBD |
| Per-employee knowledge assignment | ✅ | `/employees/[id]/knowledge` KB picker |
| Per-employee tool assignment & approvals | 🟡 | Approval requests surface in `/dashboard/approvals`; per-employee tool enable/disable UI pending |

## 4 · Agent engine

| | | |
|---|---|---|
| Streaming agent loop | ✅ | `apps/agent` FastAPI with per-tenant Postgres pool |
| Provider adapters | ✅ | OpenAI, Anthropic (streaming+tools), Gemini (non-streaming), Echo (dev) |
| Tool calling | ✅ | Registry: `crm.create_lead`, `knowledge.search`, `handoff.escalate`, `gmail.send_email`, `calendar.create_event`, `calendar.find_free_time` |
| Human approvals in the loop | ✅ | Pause → `approval_requests` → resume on decide |
| RAG retrieval | ✅ | Chunk, embed, cosine search over pgvector; wired into the agent's system prompt |
| Usage accounting | ✅ | Per-message tokens; per-session roll-up in `agent_sessions` |

## 5 · Channels

| | | |
|---|---|---|
| Internal test chat (dashboard) | ✅ | STT + TTS toggles |
| Public web widget | ✅ | `/widget.js` embed, per-org public key, CORS allow-list, rate limit |
| WhatsApp Business (Cloud API) | ✅ | Per-employee connect, `X-Hub-Signature-256` verify, inbound → agent → reply via Graph v22.0 |
| Gmail (agent tool) | ✅ | Requires approval by default |
| Google Calendar (agent tool) | ✅ | Create event + free-busy lookup |
| Voice (Retell/Vapi/Twilio) | 🔴 | env reserved; not wired |

## 6 · Knowledge base

| | | |
|---|---|---|
| Upload UI (txt / md / pdf / docx / html) | ✅ | Per KB; status polling; agent ingest pipeline |
| Per-document chunking + embedding | ✅ | Paragraph > sentence chunker with overlap |
| Per-employee KB assignment | ✅ | |
| Re-index / delete controls | 🟡 | Delete works; forced re-index UI pending |

## 7 · Workflows

| | | |
|---|---|---|
| Schema (workflows + versions + executions) | ✅ | |
| Linear step executor | ✅ | `log`, `sleep`, `http.request`, `agent.ask` — writes per-step trace |
| CRUD + status (draft / active / paused) | ✅ | |
| JSON graph editor | ✅ | Textarea with validation + version-on-save |
| React-Flow visual builder | 🔴 | |
| Scheduled / webhook triggers | 🟡 | Manual runs work; HTTP-webhook trigger not surfaced yet |

## 8 · Payments

| | | |
|---|---|---|
| Razorpay order → Checkout.js → verify | ✅ | |
| Razorpay webhook signature verification | ✅ | Invoice + subscription update |
| Stripe | 🔴 | |

## 9 · Integrations

| | | |
|---|---|---|
| Google Workspace OAuth (Gmail + Calendar) | ✅ | Authorization Code + offline access + refresh; AES-256-GCM token encryption shared TS ↔ Python |
| WhatsApp Business | ✅ | per-employee, see Channels |
| Razorpay | ✅ | |
| HubSpot / Salesforce / Shopify / Slack / Stripe | 🔴 | Catalog entries only |

## 10 · Admin

| | | |
|---|---|---|
| Platform admin panel (`/admin`) | ✅ | Allow-list via `PLATFORM_ADMIN_EMAILS`; overview + orgs list + org detail + suspend/restore |

## 11 · Observability & ops

| | | |
|---|---|---|
| Structured logging | ✅ | JSON-lines logger on both services, request-id in context |
| Request-id correlation | ✅ | Middleware (web) + FastAPI middleware (agent); echoed in response header |
| Sentry hook | ✅ | Tiny envelope POST on error-level events; swallow failures |
| OpenTelemetry tracing | 🔴 | env var reserved |
| CI pipeline | 🔴 | |

## 12 · Tests

| | | |
|---|---|---|
| Vitest runner wired (`npm test`) | ✅ | |
| Tenant-isolation integration tests | ✅ | 4 cases: visibility, switching, cross-tenant write under WITH CHECK, no-var-set empty read |
| Agent-loop unit tests | 🔴 | |
| Playwright end-to-end | 🔴 | |

---

## What's commercially launch-ready today

The platform now handles the end-to-end sales / support loop for an Indian
SMB that wants to put an AI on their website and/or WhatsApp:

- **Hire an AI employee** from a template, assign instructions + a knowledge
  base, and talk to it in the dashboard (streamed, voice-optional).
- **Put it on your website** via a one-line embed script with per-widget
  branding, CORS, and a rate limit.
- **Put it on WhatsApp** by pasting a Meta phone-number id + access token;
  inbound messages route per-employee and replies go out via Graph API.
- **Let it send email or book meetings** via the Gmail + Calendar OAuth
  integration — approvals keep a human in the loop by default.
- **Automate it** with a linear workflow executor you can trigger manually.
- **Charge for it** — Razorpay checkout upgrades the plan and the webhook
  reconciles invoices.
- **Operate it** — platform admin panel, suspend/restore, cross-tenant usage.
- **Audit it** — every state-changing write lands in `audit_logs`, every
  request has a correlatable id, errors forward to Sentry.

## Known gaps before a public launch

- Supabase auth needs real project credentials in env; dev-mode cookie bypass
  must be off (`DEV_AUTO_LOGIN=1` guard).
- Fine-grained role matrix is enforced inline per-route; needs a central
  policy map before adding a lot more endpoints.
- Voice (Retell / Vapi / Twilio) is still env-only.
- The workflow builder is JSON-in-a-textarea; a visual builder is still a
  future stage.
- No CI, no Playwright, no unit tests on the agent loop. Tenant-isolation is
  covered but that's the only automated safety net.
- Token encryption uses `APP_ENCRYPTION_KEY`; for production it should move
  to KMS / envelope encryption (the crypto layer is isolated to swap in).

## Reproducing the stack locally

```bash
docker compose up -d                   # Postgres :5433 + Redis
psql $DATABASE_URL -f infra/sql/0001_init.sql
psql $DATABASE_URL -f infra/sql/0002_rls.sql
psql $DATABASE_URL -f infra/sql/0003_storage.sql
psql $DATABASE_URL -f infra/sql/0004_widget.sql
psql $DATABASE_URL -f infra/sql/0005_whatsapp.sql
( cd apps/agent && pip install -e . && uvicorn app.main:app --port 8001 )
( cd apps/web   && pnpm install && pnpm dev )  # http://localhost:3000
```

With `DEV_AUTO_LOGIN=1` and `DEFAULT_CHAT_MODEL=echo/mock` you can exercise
the full chat → RAG → tool-call pipeline without a single third-party key.
