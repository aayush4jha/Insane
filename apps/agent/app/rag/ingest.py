from __future__ import annotations

from pathlib import Path

from ..config import settings
from ..db import tenant_conn
from ..llm.base import parse_model_id
from ..llm.registry import get_adapter
from .chunking import chunk_text
from .parse import extract_text


async def ingest_document(
    *,
    organization_id: str,
    document_id: str,
    file_path: str | Path,
    mime_type: str | None = None,
    user_id: str | None = None,
) -> int:
    """Parse → chunk → embed → store. Returns number of chunks persisted.

    Idempotent per document_id: clears existing chunks for that doc before inserting
    (so re-ingestion after a parser fix works cleanly). Document status is advanced
    through parsing → embedding → ready.
    """
    provider, model = parse_model_id(settings.default_embedding_model)
    adapter = get_adapter(provider)

    async with tenant_conn(organization_id, user_id) as conn:
        await conn.execute(
            "update documents set status = 'parsing' where id = $1 and organization_id = $2",
            document_id, organization_id,
        )
        try:
            raw = extract_text(file_path, mime_type=mime_type)
        except Exception as e:
            await conn.execute(
                "update documents set status = 'failed', error = $3 where id = $1 and organization_id = $2",
                document_id, organization_id, f"parse_failed: {e}",
            )
            raise

        chunks = chunk_text(raw)
        if not chunks:
            await conn.execute(
                "update documents set status = 'failed', error = 'no_content_extracted' where id = $1 and organization_id = $2",
                document_id, organization_id,
            )
            return 0

        kb_row = await conn.fetchrow(
            "select knowledge_base_id from documents where id = $1 and organization_id = $2",
            document_id, organization_id,
        )
        if not kb_row:
            raise RuntimeError("document not found or access denied by RLS")
        knowledge_base_id = kb_row["knowledge_base_id"]

        await conn.execute(
            "update documents set status = 'embedding' where id = $1 and organization_id = $2",
            document_id, organization_id,
        )

        # Batch embed to stay under provider limits.
        batch_size = 64
        texts = [c.text for c in chunks]
        embeddings: list[list[float]] = []
        for start in range(0, len(texts), batch_size):
            batch = texts[start:start + batch_size]
            embeddings.extend(await adapter.embed(model=model, inputs=batch))

        # Replace existing chunks for this document.
        await conn.execute(
            "delete from document_chunks where document_id = $1 and organization_id = $2",
            document_id, organization_id,
        )

        for chunk, vec in zip(chunks, embeddings, strict=True):
            await conn.execute(
                """
                insert into document_chunks
                  (organization_id, document_id, knowledge_base_id, chunk_index, content, token_count, embedding)
                values ($1, $2, $3, $4, $5, $6, $7)
                """,
                organization_id, document_id, knowledge_base_id,
                chunk.index, chunk.text, chunk.token_count, _vector_literal(vec),
            )

        await conn.execute(
            "update documents set status = 'ready', ready_at = now(), error = null where id = $1 and organization_id = $2",
            document_id, organization_id,
        )
        return len(chunks)


def _vector_literal(vec: list[float]) -> str:
    """pgvector accepts the string form '[0.1,0.2,...]'. asyncpg does not know the type by default."""
    return "[" + ",".join(f"{x:.7f}" for x in vec) + "]"
