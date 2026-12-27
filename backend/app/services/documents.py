"""Client request document upload text extraction (.txt, .md, .docx, .pdf)."""

from io import BytesIO
from pathlib import Path

from docx import Document
from pypdf import PdfReader

SUPPORTED_EXTENSIONS = {".txt", ".md", ".docx", ".pdf"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024


class DocumentExtractionError(Exception):
    """Raised when an uploaded document cannot be parsed safely."""

    def __init__(self, message: str, status_code: int = 422) -> None:
        super().__init__(message)
        self.status_code = status_code


def extract_text_from_document(
    *,
    filename: str,
    raw_bytes: bytes,
    max_chars: int = 6000,
) -> tuple[str, bool, str | None]:
    """Extract clean plain text from an uploaded project request file."""
    if not raw_bytes:
        raise DocumentExtractionError("Uploaded file is empty.")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise DocumentExtractionError("File exceeds the 5 MB upload limit.", status_code=413)

    ext = Path(filename or "document.txt").suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise DocumentExtractionError(
            "Unsupported file type. Upload a .txt, .md, .docx, or .pdf document."
        )

    extracted = ""
    if ext in {".txt", ".md"}:
        try:
            extracted = raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            extracted = raw_bytes.decode("latin-1", errors="ignore")
    elif ext == ".docx":
        try:
            doc = Document(BytesIO(raw_bytes))
        except Exception as exc:
            raise DocumentExtractionError("Could not read this .docx document cleanly.") from exc

        parts: list[str] = []
        for para in doc.paragraphs:
            txt = para.text.strip()
            if txt:
                parts.append(txt)
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    parts.append(" | ".join(cells))
        extracted = "\n\n".join(parts)
    elif ext == ".pdf":
        try:
            reader = PdfReader(BytesIO(raw_bytes))
            pages = [(page.extract_text() or "").strip() for page in reader.pages]
            extracted = "\n\n".join(p for p in pages if p)
        except Exception as exc:
            raise DocumentExtractionError("Could not read text from this PDF file.") from exc

    cleaned = extracted.strip()
    if len(cleaned) < 20:
        raise DocumentExtractionError(
            "Not enough readable text found in this document (minimum 20 characters). "
            "If this is a scanned PDF image, paste the message text directly."
        )

    truncated = False
    warning: str | None = None
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars].rstrip()
        truncated = True
        warning = (
            f"Document exceeded {max_chars:,} characters and was trimmed cleanly to fit the analyzer window."
        )

    return cleaned, truncated, warning
