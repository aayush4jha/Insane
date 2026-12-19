---
title: Workforce AI Agent
emoji: 🤖
colorFrom: indigo
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
---

# Workforce AI — agent service

Python FastAPI service that owns the agent loop, RAG and tool execution.

## Why Python

The LLM and document-processing ecosystem (parsing, embeddings, vector math) is
Python-native. Keeping it out of Next.js also means a bad agent run never blocks
the web server.

## Run locally

```bash
# from repo root
docker compose up -d postgres redis
psql "$DATABASE_URL" -f ../../infra/sql/0001_init.sql
psql "$DATABASE_URL" -f ../../infra/sql/0002_rls.sql

cd apps/agent
python -m venv .venv && source .venv/bin/activate
pip install -e .
cp ../../.env.example .env
# Put at least one of OPENAI_API_KEY / ANTHROPIC_API_KEY in .env
uvicorn app.main:app --reload --port 8001
```

## Endpoints

- `GET /health` — provider configuration status.
- `POST /v1/chat` — stream a chat turn. Caller: the Next.js server route
  `/api/employees/[id]/chat`. Request/response and streaming format are in
  `app/main.py`.
- `POST /v1/ingest` — parse → chunk → embed → store one document on disk.

All write endpoints require the `x-agent-key` header equal to
`AGENT_SERVICE_SHARED_SECRET`. Nothing in the agent service trusts a
client-supplied `organization_id`; the caller (Next.js) is responsible for
authorising the user against that org *before* forwarding here.

## Model selection

A model id is `provider/model-name`, e.g. `anthropic/claude-sonnet-5-5`.
Embeddings default to `openai/text-embedding-3-small` because Anthropic doesn't
offer first-party embeddings — swap `DEFAULT_EMBEDDING_MODEL` to use Gemini.

## Tool extension

Add a `ToolDefinition` to `app/tools/registry.py`. The agent loop will
offer it to the LLM when the employee has it in `employee_tools`; `knowledge.search`
and `handoff.escalate` are implicit for every employee.
