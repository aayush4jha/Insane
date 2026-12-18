from __future__ import annotations

from dataclasses import dataclass


@dataclass
class Chunk:
    index: int
    text: str
    token_count: int


def _rough_token_count(text: str) -> int:
    # Good enough for chunk sizing; replace with tiktoken when provider-aware sizing matters.
    return max(1, len(text) // 4)


def chunk_text(text: str, target_tokens: int = 500, overlap_tokens: int = 60) -> list[Chunk]:
    """Simple recursive-ish chunker: splits on paragraph > sentence boundaries,
    packs into windows of ~target_tokens with the specified overlap.
    """
    text = text.strip()
    if not text:
        return []

    target_chars = target_tokens * 4
    overlap_chars = overlap_tokens * 4

    # First pass: split into paragraph-sized atoms.
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    # Further break huge paragraphs on sentence endings.
    atoms: list[str] = []
    for p in paragraphs:
        if len(p) <= target_chars:
            atoms.append(p)
            continue
        buf = ""
        for sentence in _split_sentences(p):
            if len(buf) + len(sentence) + 1 > target_chars and buf:
                atoms.append(buf.strip())
                buf = sentence
            else:
                buf = f"{buf} {sentence}".strip()
        if buf:
            atoms.append(buf.strip())

    # Second pass: pack atoms into windows, carrying overlap from end of previous window.
    chunks: list[Chunk] = []
    buf = ""
    idx = 0
    for a in atoms:
        if len(buf) + len(a) + 1 > target_chars and buf:
            chunks.append(Chunk(index=idx, text=buf.strip(), token_count=_rough_token_count(buf)))
            idx += 1
            tail = buf[-overlap_chars:] if overlap_chars else ""
            buf = f"{tail} {a}".strip() if tail else a
        else:
            buf = f"{buf}\n\n{a}".strip() if buf else a
    if buf.strip():
        chunks.append(Chunk(index=idx, text=buf.strip(), token_count=_rough_token_count(buf)))

    return chunks


def _split_sentences(text: str) -> list[str]:
    # Lightweight: don't pull nltk. Good enough for English + business docs.
    import re
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9])", text)
    return [p for p in (s.strip() for s in parts) if p]
