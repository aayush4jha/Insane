# Workforce AI

> Your Business. Your AI Workforce.

Multi-tenant SaaS platform where businesses hire, configure and deploy AI employees that perform real work (sales, support, reception, operations) across their own channels, knowledge and tools.

This repo is a **working foundation** — not a finished product. See `DEVELOPMENT_STATUS.md` for an honest per-feature status against the master product spec in `docs/SPEC.md`.

## Architecture (at a glance)

```
apps/
  web/        Next.js 15 (App Router, TS, Tailwind, shadcn)
              - Public marketing site
              - Customer dashboard
              - API routes (REST, auth-guarded)
  agent/      Python FastAPI
              - LLM provider adapter (OpenAI / Anthropic / Gemini)
              - Agent orchestration loop (plan → tool-call → observe)
              - RAG retrieval (pgvector)
              - Document ingestion worker

infra/
  sql/        Postgres migrations (RLS, pgvector)

docker-compose.yml    Postgres 16 + pgvector + Redis for local dev
```

## Quick start

```bash
# 1. local infra
docker compose up -d

# 2. db migrations
psql "$DATABASE_URL" -f infra/sql/0001_init.sql
psql "$DATABASE_URL" -f infra/sql/0002_rls.sql

# 3. web
cd apps/web
cp ../../.env.example .env.local
pnpm install
pnpm dev                     # http://localhost:3000

# 4. agent service
cd apps/agent
cp ../../.env.example .env
uv sync      # or: pip install -e .
uvicorn app.main:app --reload --port 8001
```

See `docs/ARCHITECTURE.md` for the full design and `DEVELOPMENT_STATUS.md` for what's wired and what isn't.
