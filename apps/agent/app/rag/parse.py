from __future__ import annotations

from pathlib import Path


def extract_text(path: str | Path, mime_type: str | None = None) -> str:
    """Parse a document on disk into plain text.
    Supports: PDF (.pdf), DOCX (.docx), TXT (.txt/.md/.csv), HTML (.html/.htm).
    """
    p = Path(path)
    ext = p.suffix.lower()

    if ext == ".pdf" or (mime_type and "pdf" in mime_type):
        from pypdf import PdfReader
        reader = PdfReader(str(p))
        return "\n\n".join((page.extract_text() or "") for page in reader.pages)

    if ext == ".docx" or (mime_type and "wordprocessing" in (mime_type or "")):
        from docx import Document
        doc = Document(str(p))
        return "\n\n".join(paragraph.text for paragraph in doc.paragraphs if paragraph.text.strip())

    if ext in {".html", ".htm"} or (mime_type and "html" in mime_type):
        from bs4 import BeautifulSoup
        soup = BeautifulSoup(p.read_text(encoding="utf-8", errors="ignore"), "html.parser")
        for tag in soup(["script", "style", "noscript"]):
            tag.decompose()
        return soup.get_text("\n", strip=True)

    # txt / md / csv / anything else — best effort decode.
    return p.read_text(encoding="utf-8", errors="ignore")
