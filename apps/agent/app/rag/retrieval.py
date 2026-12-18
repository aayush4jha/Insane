from __future__ import annotations

from dataclasses import dataclass

from ..config import settings
from ..db import tenant_conn
from ..llm.base import parse_model_id
from ..llm.registry import get_adapter
from .ingest import _vector_literal


@dataclass
class RetrievedChunk:
    document_id: str
    document_title: str
    chunk_index: int
    content: str
    similarity: float


async def retrieve_relevant_chunks(
    *,
    organization_id: str,
    employee_id: str,
    query: str,
    top_k: int | None = None,
) -> list[RetrievedChunk]:
    """Cosine search over `document_chunks` scoped to the knowledge bases
    assigned to the employee. RLS enforces org, the join enforces employee
    permission. Returns [] when the employee has no assigned KBs — never
    searches a different tenant.
    """
    k = top_k or settings.rag_top_k
    provider, model = parse_model_id(settings.default_embedding_model)
    adapter = get_adapter(provider)
    [vec] = await adapter.embed(model=model, inputs=[query])
    vec_lit = _vector_literal(vec)

    async with tenant_conn(organization_id) as conn:
        rows = await conn.fetch(
            """
            with scope as (
              select knowledge_base_id from employee_knowledge where employee_id = $1
            )
            select
              c.document_id, d.title as document_title, c.chunk_index, c.content,
              1 - (c.embedding <=> $2::vector) as similarity
            from document_chunks c
            join documents d on d.id = c.document_id
            where c.organization_id = $3
              and c.knowledge_base_id in (select knowledge_base_id from scope)
              and d.status = 'ready'
            order by c.embedding <=> $2::vector
            limit $4
            """,
            employee_id, vec_lit, organization_id, k,
        )

    return [
        RetrievedChunk(
            document_id=str(r["document_id"]),
            document_title=r["document_title"],
            chunk_index=r["chunk_index"],
            content=r["content"],
            similarity=float(r["similarity"]),
        )
        for r in rows
    ]
