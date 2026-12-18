from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Awaitable, Callable

from ..db import tenant_conn


@dataclass
class ToolExecutionContext:
    organization_id: str
    employee_id: str
    user_id: str | None
    conversation_id: str | None


@dataclass
class ToolDefinition:
    code: str
    name: str
    description: str
    parameters: dict[str, Any]           # JSON schema
    requires_approval_default: bool
    execute: Callable[[ToolExecutionContext, dict[str, Any]], Awaitable[dict[str, Any]]]


# ---------- Built-in tools ----------

async def _create_lead(ctx: ToolExecutionContext, args: dict[str, Any]) -> dict[str, Any]:
    name = args.get("name")
    email = args.get("email")
    phone = args.get("phone")
    source = args.get("source") or "ai_employee"
    score = args.get("score")
    status = args.get("status") or "new"
    attributes = args.get("attributes") or {}

    if not (name or email or phone):
        return {"ok": False, "error": "need at least one of name, email, phone"}

    async with tenant_conn(ctx.organization_id, ctx.user_id) as conn:
        row = await conn.fetchrow(
            """
            insert into leads (organization_id, name, email, phone, source, status, score,
                               owner_employee_id, attributes)
            values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            returning id
            """,
            ctx.organization_id, name, email, phone, source, status, score,
            ctx.employee_id, json.dumps(attributes),
        )
    return {"ok": True, "lead_id": str(row["id"])}


async def _search_knowledge(ctx: ToolExecutionContext, args: dict[str, Any]) -> dict[str, Any]:
    from ..rag import retrieve_relevant_chunks
    query = args.get("query")
    if not query:
        return {"ok": False, "error": "query required"}
    chunks = await retrieve_relevant_chunks(
        organization_id=ctx.organization_id,
        employee_id=ctx.employee_id,
        query=query,
    )
    return {
        "ok": True,
        "results": [
            {
                "document_title": c.document_title,
                "chunk_index": c.chunk_index,
                "excerpt": c.content[:800],
                "similarity": round(c.similarity, 3),
            }
            for c in chunks
        ],
    }


async def _escalate_to_human(ctx: ToolExecutionContext, args: dict[str, Any]) -> dict[str, Any]:
    reason = (args.get("reason") or "").strip() or "unspecified"
    priority = args.get("priority") or "normal"
    async with tenant_conn(ctx.organization_id, ctx.user_id) as conn:
        if ctx.conversation_id:
            await conn.execute(
                "update conversations set status = 'escalated' where id = $1 and organization_id = $2",
                ctx.conversation_id, ctx.organization_id,
            )
        await conn.execute(
            """
            insert into notifications (organization_id, user_id, kind, title, body)
            values ($1, null, 'escalation', $2, $3)
            """,
            ctx.organization_id, f"Escalation ({priority})", reason,
        )
    return {"ok": True, "escalated": True, "reason": reason}


TOOL_REGISTRY: dict[str, ToolDefinition] = {
    "crm.create_lead": ToolDefinition(
        code="crm.create_lead",
        name="create_lead",
        description="Capture a qualified lead into the CRM. Call this once per prospect, after gathering enough information.",
        parameters={
            "type": "object",
            "properties": {
                "name": {"type": "string"},
                "email": {"type": "string"},
                "phone": {"type": "string"},
                "source": {"type": "string"},
                "status": {"type": "string", "enum": ["new", "qualified", "hot", "warm", "cold"]},
                "score": {"type": "integer", "minimum": 0, "maximum": 100},
                "attributes": {"type": "object", "additionalProperties": True},
            },
            "required": [],
            "additionalProperties": False,
        },
        requires_approval_default=False,
        execute=_create_lead,
    ),
    "knowledge.search": ToolDefinition(
        code="knowledge.search",
        name="search_knowledge",
        description="Search the employee's assigned knowledge base. Use before answering factual questions about the business.",
        parameters={
            "type": "object",
            "properties": {"query": {"type": "string", "description": "Natural-language search query."}},
            "required": ["query"],
            "additionalProperties": False,
        },
        requires_approval_default=False,
        execute=_search_knowledge,
    ),
    "handoff.escalate": ToolDefinition(
        code="handoff.escalate",
        name="escalate_to_human",
        description="Escalate this conversation to a human teammate. Call when the customer asks for a human, or when confidence is low.",
        parameters={
            "type": "object",
            "properties": {
                "reason": {"type": "string"},
                "priority": {"type": "string", "enum": ["low", "normal", "urgent"]},
            },
            "required": ["reason"],
            "additionalProperties": False,
        },
        requires_approval_default=False,
        execute=_escalate_to_human,
    ),
}
