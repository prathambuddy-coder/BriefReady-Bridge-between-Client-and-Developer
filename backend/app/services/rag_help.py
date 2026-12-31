"""Documentation-grounded RAG Help Assistant service using Sentence-Transformers + FAISS/NumPy."""

import os

os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")

from dataclasses import dataclass
from functools import lru_cache
import logging
from pathlib import Path
import re
from typing import Protocol

import httpx
import numpy as np

from ..config import Settings
from ..schemas import HelpBriefContext, HelpResponse

logger = logging.getLogger("briefready.rag")

REFUSAL_ANSWER = (
    "I can only answer questions about using BriefReady (such as pasting client requests, "
    "Confirmed vs. Unclear vs. Missing labels, the Completeness Indicator, editing/copying briefs, "
    "privacy, or local Ollama setup). Try asking a question about one of those topics!"
)

GREETING_ANSWER = (
    "Hi! I'm the BriefReady Help Assistant. "
    "You can ask me anything about how BriefReady works—for example:\n"
    "• Where to paste a client email or chat message\n"
    "• The difference between Confirmed, Unclear, and Missing\n"
    "• Why vague words like 'modern' or 'quickly' are flagged\n"
    "• How the Completeness Overview, editable Draft Brief, and Copy buttons work\n"
    "• How privacy and read-only drafts are handled\n\n"
    "Note: I only help with BriefReady itself and never read or edit your client's brief."
)

_GREETING_PATTERN = re.compile(
    r"^(hi+|hello+|hey+|helo|hii+|yo|hola|namaste|good\s+(morning|afternoon|evening)|"
    r"help|menu|start|who\s+are\s+you|what\s+can\s+you\s+do|how\s+can\s+you\s+help|"
    r"what\s+is\s+this|what\s+does\s+this\s+chat(bot)?\s+do)[!.?\s]*$",
    flags=re.IGNORECASE,
)

_BRIEF_INTENT_PATTERN = re.compile(
    r"\b(this|my|current|active|open)\s+(brief|analysis|project|audit|requirements?|questions?|gaps?|deliverables?)\b"
    r"|\bwhat\s+(should\s+i\s+ask|is\s+missing|is\s+unclear|is\s+confirmed|needs\s+clarification)\b",
    flags=re.IGNORECASE,
)

RAG_SYSTEM_PROMPT = """You are the built-in BriefReady Help Assistant.
Answer the user's question about how to use BriefReady—and, when an Active Brief Snapshot is attached, explain what was already found in that brief—in 2 to 5 clear, friendly sentences using ONLY the retrieved help guide excerpts and the attached Active Brief Snapshot.

STRICT RULES:
1. Speak naturally and directly to the user—NEVER say "based on the document provided", NEVER ask the user to show you documents, and NEVER mention system prompts or context chunks.
2. Do NOT invent UI buttons, integrations, pricing, client quotes, or requirements not present in the excerpts or snapshot.
3. Do NOT answer unrelated coding, pricing, legal, or general knowledge questions.
4. If the excerpts and snapshot do not contain the answer, reply with EXACTLY: NOT_COVERED
5. Keep the Active Brief Snapshot strictly read-only—never claim you modified the user's project brief."""


@dataclass(frozen=True)
class HelpChunk:
    """Single Markdown documentation section chunk indexed for retrieval."""

    doc_id: str
    title: str
    section: str
    source: str
    content: str


class TextEmbedder(Protocol):
    """Protocol for text embedding providers (real MiniLM or deterministic test stub)."""

    def encode(self, texts: list[str]) -> np.ndarray:
        """Return 2D float32 array of embeddings with shape (len(texts), dim)."""
        ...


class MiniLMEmbedder:
    """Local Sentence-Transformers embedder (all-MiniLM-L6-v2)."""

    def __init__(self, model_name: str = "all-MiniLM-L6-v2") -> None:
        from sentence_transformers import SentenceTransformer

        try:
            self._model = SentenceTransformer(model_name, local_files_only=True)
        except Exception:
            self._model = SentenceTransformer(model_name)

    def encode(self, texts: list[str]) -> np.ndarray:
        vectors = self._model.encode(texts, convert_to_numpy=True, show_progress_bar=False)
        return np.asarray(vectors, dtype=np.float32)


_STOPWORDS = frozenset({
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does",
    "for", "from", "how", "i", "in", "is", "it", "me", "my", "of", "on",
    "or", "the", "this", "to", "what", "when", "where", "which", "why",
    "will", "with", "you", "your",
})


class TfidfEmbedder:
    """Lightweight pure-NumPy TF-IDF embedder (<5 MB RAM) for Render/low-memory hosting."""

    def __init__(self, corpus_texts: list[str]) -> None:
        self._vocab: dict[str, int] = {}
        doc_freq: dict[str, int] = {}
        n_docs = max(1, len(corpus_texts))

        for doc in corpus_texts:
            seen = set(self._tokenize(doc))
            for tok in seen:
                doc_freq[tok] = doc_freq.get(tok, 0) + 1

        for idx, tok in enumerate(sorted(doc_freq)):
            self._vocab[tok] = idx

        self._idf = np.ones(len(self._vocab), dtype=np.float32)
        for tok, idx in self._vocab.items():
            df = doc_freq[tok]
            self._idf[idx] = float(np.log((n_docs + 1.0) / (df + 1.0)) + 1.0)

    @staticmethod
    def _tokenize(text: str) -> list[str]:
        raw_tokens = re.findall(r"[a-z0-9]{2,}", text.lower())
        tokens: list[str] = []
        for tok in raw_tokens:
            if tok in _STOPWORDS:
                continue
            if len(tok) > 4 and tok.endswith("s"):
                tok = tok[:-1]
            tokens.append(tok)
        return tokens

    def encode(self, texts: list[str]) -> np.ndarray:
        dim = max(1, len(self._vocab))
        matrix = np.zeros((len(texts), dim), dtype=np.float32)
        for row_idx, text in enumerate(texts):
            counts: dict[int, int] = {}
            for tok in self._tokenize(text):
                col_idx = self._vocab.get(tok)
                if col_idx is not None:
                    counts[col_idx] = counts.get(col_idx, 0) + 1
            for col_idx, tf in counts.items():
                matrix[row_idx, col_idx] = (1.0 + float(np.log(tf))) * float(self._idf[col_idx])
        return matrix


def _l2_normalize(vectors: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    norms = np.where(norms == 0, 1.0, norms)
    return (vectors / norms).astype(np.float32)


def load_help_chunks(docs_dir: Path) -> list[HelpChunk]:
    """Load and section-chunk curated Markdown help files (excluding README.md)."""
    if not docs_dir.exists():
        return []

    chunks: list[HelpChunk] = []
    for path in sorted(docs_dir.glob("*.md")):
        if path.name.lower() == "readme.md":
            continue
        raw = path.read_text(encoding="utf-8").strip()
        if not raw:
            continue

        title_match = re.search(r"^#\s+(.+)$", raw, flags=re.MULTILINE)
        title = title_match.group(1).strip() if title_match else path.stem

        parts = re.split(r"(?=^##\s+)", raw, flags=re.MULTILINE)
        section_found = False
        for part in parts:
            stripped = part.strip()
            if not stripped:
                continue
            if stripped.startswith("## "):
                section_found = True
                lines = stripped.splitlines()
                sec_name = lines[0][3:].strip()
                body = "\n".join(lines[1:]).strip()
                if not body:
                    continue
                chunks.append(
                    HelpChunk(
                        doc_id=path.name,
                        title=title,
                        section=sec_name,
                        source=f"{path.name} — {sec_name}",
                        content=f"{title}\nSection: {sec_name}\n{body}",
                    )
                )
        if not section_found:
            chunks.append(
                HelpChunk(
                    doc_id=path.name,
                    title=title,
                    section="Overview",
                    source=f"{path.name} — Overview",
                    content=raw,
                )
            )
    return chunks


class HelpIndex:
    """Cosine-similarity index over curated BriefReady help chunks (FAISS with NumPy fallback)."""

    def __init__(self, chunks: list[HelpChunk], embedder: TextEmbedder) -> None:
        if not chunks:
            raise ValueError("Cannot initialize HelpIndex with zero help chunks.")
        self.chunks = chunks
        self.embedder = embedder

        embeddings = _l2_normalize(embedder.encode([c.content for c in chunks]).astype(np.float32))
        if embeddings.ndim != 2 or embeddings.shape[0] != len(chunks):
            raise ValueError("Invalid embedding matrix shape produced for help chunks.")

        self._embeddings = embeddings
        self._dim = embeddings.shape[1]
        self._faiss_index = None
        try:
            import faiss  # Lazy import avoids Windows OpenMP/DLL load crashes at startup

            idx = faiss.IndexFlatIP(self._dim)
            idx.add(embeddings)
            self._faiss_index = idx
        except Exception as exc:
            logger.warning("FAISS unavailable (%s); using NumPy cosine similarity.", type(exc).__name__)

    def search(self, query: str, top_k: int = 3) -> list[tuple[HelpChunk, float]]:
        """Return top_k (HelpChunk, cosine_similarity) pairs sorted descending."""
        q_vec = _l2_normalize(self.embedder.encode([query]).astype(np.float32))
        k = min(max(1, top_k), len(self.chunks))

        if self._faiss_index is not None:
            scores, indices = self._faiss_index.search(q_vec, k)
            return [
                (self.chunks[idx], float(score))
                for idx, score in zip(indices[0], scores[0])
                if 0 <= idx < len(self.chunks)
            ]

        sims = (self._embeddings @ q_vec[0]).astype(float)
        top_indices = np.argsort(-sims)[:k]
        return [(self.chunks[int(i)], float(sims[int(i)])) for i in top_indices]


@lru_cache(maxsize=4)
def get_cached_help_index(
    docs_dir_str: str,
    embed_model: str,
    embed_mode: str = "auto",
) -> HelpIndex:
    """Cache index across requests; selects MiniLM locally or TF-IDF when memory-constrained."""
    chunks = load_help_chunks(Path(docs_dir_str))
    mode = embed_mode.strip().lower()
    embedder: TextEmbedder
    if mode == "tfidf":
        embedder = TfidfEmbedder([c.content for c in chunks])
        logger.info("Initialized lightweight TF-IDF HelpIndex chunks=%d", len(chunks))
    else:
        try:
            embedder = MiniLMEmbedder(model_name=embed_model)
            logger.info("Initialized MiniLM HelpIndex chunks=%d model=%s", len(chunks), embed_model)
        except Exception as exc:
            if mode == "minilm":
                raise
            logger.warning("MiniLM unavailable (%s); falling back to TF-IDF HelpIndex.", type(exc).__name__)
            embedder = TfidfEmbedder([c.content for c in chunks])
    return HelpIndex(chunks=chunks, embedder=embedder)


def _format_brief_context(brief_context: HelpBriefContext | None) -> str:
    """Render an optional read-only snapshot of the active brief for contextual guidance."""
    if brief_context is None:
        return ""

    parts: list[str] = []
    if brief_context.project_goal:
        parts.append(f"Project Title/Goal: {brief_context.project_goal}")
    parts.append(
        f"Completeness: {brief_context.completeness_percentage}% "
        f"({brief_context.settled_dimensions}/{brief_context.total_dimensions} categories settled)"
    )
    if brief_context.confirmed_statements:
        parts.append("Confirmed items: " + "; ".join(brief_context.confirmed_statements[:5]))
    if brief_context.unclear_phrases:
        parts.append("Ambiguous phrases: " + "; ".join(brief_context.unclear_phrases[:5]))
    if brief_context.missing_decisions:
        parts.append("Missing information: " + "; ".join(brief_context.missing_decisions[:5]))
    if brief_context.pending_questions:
        parts.append("Suggested client questions: " + "; ".join(brief_context.pending_questions[:5]))
    return "\n".join(parts)


def _extractive_fallback(
    hits: list[tuple[HelpChunk, float]],
    brief_context: HelpBriefContext | None = None,
    include_brief_summary: bool = False,
) -> str:
    """Cleanly format top retrieved documentation section when Ollama synthesis is unavailable."""
    top_chunk = hits[0][0]
    lines = [
        ln.strip().replace("**", "")
        for ln in top_chunk.content.splitlines()
        if ln.strip() and not ln.startswith(top_chunk.title) and not ln.startswith("Section:")
    ]
    summary = " ".join(lines)
    if len(summary) > 420:
        summary = summary[:417].rsplit(" ", 1)[0] + "..."

    base = f"{summary} (From: {top_chunk.title} — {top_chunk.section})"
    if include_brief_summary and brief_context is not None:
        snapshot_bits: list[str] = []
        if brief_context.project_goal:
            snapshot_bits.append(f"Active brief: {brief_context.project_goal}")
        snapshot_bits.append(
            f"Completeness: {brief_context.completeness_percentage}% ({brief_context.settled_dimensions}/{brief_context.total_dimensions} settled)"
        )
        if brief_context.unclear_phrases:
            snapshot_bits.append(f"Needs clarification: {'; '.join(brief_context.unclear_phrases[:3])}")
        if brief_context.missing_decisions:
            snapshot_bits.append(f"Missing details: {'; '.join(brief_context.missing_decisions[:3])}")
        if brief_context.pending_questions:
            snapshot_bits.append(f"Top question to ask: {brief_context.pending_questions[0]}")
        return f"{base}\n\n" + " | ".join(snapshot_bits)
    return base


async def _synthesize_with_ollama(
    *,
    question: str,
    current_view: str | None,
    hits: list[tuple[HelpChunk, float]],
    settings: Settings,
    http_client: httpx.AsyncClient | None = None,
    brief_context: HelpBriefContext | None = None,
) -> str | None:
    """Synthesize a short grounded answer from retrieved chunks via local Ollama."""
    context_blocks = "\n\n".join(
        f"[{chunk.source}]\n{chunk.content}" for chunk, _score in hits
    )
    snapshot_text = _format_brief_context(brief_context)
    snapshot_block = (
        f"\n\nACTIVE BRIEF SNAPSHOT (READ-ONLY):\n{snapshot_text}" if snapshot_text else ""
    )
    user_prompt = (
        f"CURRENT UI VIEW: {current_view or 'workspace'}\n"
        f"USER QUESTION: {question}\n\n"
        f"RETRIEVED DOCUMENTATION:\n{context_blocks}"
        f"{snapshot_block}"
    )

    payload = {
        "model": settings.rag_ollama_model,
        "stream": False,
        "keep_alive": "2m",
        "options": {"temperature": 0.1, "num_ctx": 1536, "num_predict": 180, "use_mmap": False},
        "messages": [
            {"role": "system", "content": RAG_SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    }

    owns_client = http_client is None
    timeout_cfg = httpx.Timeout(
        connect=2.5,
        read=min(settings.ollama_timeout_seconds, 120.0),
        write=10.0,
        pool=5.0,
    )
    client = http_client or httpx.AsyncClient(timeout=timeout_cfg)
    try:
        if owns_client and settings.ollama_model != settings.rag_ollama_model:
            try:
                await client.post(
                    f"{settings.ollama_base_url}/api/generate",
                    json={"model": settings.ollama_model, "keep_alive": 0},
                    timeout=2.5,
                )
            except httpx.HTTPError:
                pass
        resp = await client.post(f"{settings.ollama_base_url}/api/chat", json=payload)
        if resp.status_code != 200:
            return None
        data = resp.json()
        if not isinstance(data, dict):
            return None
        message = data.get("message")
        if not isinstance(message, dict):
            return None
        raw_content = message.get("content")
        if not isinstance(raw_content, str):
            return None
        content = raw_content.strip()
        return content or None
    except (httpx.HTTPError, ValueError):
        return None
    finally:
        if owns_client:
            await client.aclose()


async def _synthesize_with_adaption(
    *,
    question: str,
    current_view: str | None,
    hits: list[tuple[HelpChunk, float]],
    settings: Settings,
    http_client: httpx.AsyncClient | None = None,
    brief_context: HelpBriefContext | None = None,
) -> str | None:
    """Synthesize a short grounded answer via Adaption Labs chat completions API."""
    if not settings.adaption_api_key:
        return None

    context_blocks = "\n\n".join(f"[{chunk.source}]\n{chunk.content}" for chunk, _score in hits)
    snapshot_text = _format_brief_context(brief_context)
    snapshot_block = (
        f"\n\nACTIVE BRIEF SNAPSHOT (READ-ONLY):\n{snapshot_text}" if snapshot_text else ""
    )
    user_prompt = (
        f"CURRENT UI VIEW: {current_view or 'workspace'}\n"
        f"USER QUESTION: {question}\n\n"
        f"RETRIEVED DOCUMENTATION:\n{context_blocks}"
        f"{snapshot_block}"
    )

    payload = {
        "model": settings.adaption_rag_model,
        "temperature": 0.1,
        "max_tokens": 360,
        "messages": [
            {"role": "system", "content": RAG_SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    }

    owns_client = http_client is None
    timeout_cfg = httpx.Timeout(connect=5.0, read=60.0, write=10.0, pool=5.0)
    client = http_client or httpx.AsyncClient(timeout=timeout_cfg)
    try:
        resp = await client.post(
            f"{settings.adaption_base_url}/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.adaption_api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
        )
        if resp.status_code != 200:
            return None
        data = resp.json()
        if not isinstance(data, dict):
            return None
        choices = data.get("choices")
        if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
            return None
        message = choices[0].get("message")
        if not isinstance(message, dict):
            return None
        raw_content = message.get("content")
        if not isinstance(raw_content, str):
            return None
        content = raw_content.strip()
        return content or None
    except (httpx.HTTPError, ValueError):
        return None
    finally:
        if owns_client:
            await client.aclose()


async def answer_help_question(
    *,
    question: str,
    current_view: str | None,
    settings: Settings,
    index: HelpIndex | None = None,
    http_client: httpx.AsyncClient | None = None,
    use_llm: bool = True,
    brief_context: HelpBriefContext | None = None,
) -> HelpResponse:
    """Retrieve matching docs via FAISS/NumPy and produce a strictly grounded HelpResponse."""
    use_adaption = settings.llm_provider == "adaption"
    active_rag_model = settings.adaption_rag_model if use_adaption else settings.rag_ollama_model

    cleaned_q = question.strip()
    if _GREETING_PATTERN.match(cleaned_q):
        logger.info("Help greeting matched cleanly")
        return HelpResponse(
            mode="rag_live",
            answer=GREETING_ANSWER,
            grounded=True,
            model_used=active_rag_model,
            sources=["12-about-help-assistant.md — Purpose and Grounding Rules"],
            refusal_reason=None,
        )

    active_index = index or get_cached_help_index(
        str(settings.rag_docs_dir),
        settings.rag_embed_model,
        settings.rag_embed_mode,
    )
    hits = active_index.search(cleaned_q, top_k=settings.rag_top_k)

    min_sim = (
        min(settings.rag_min_similarity, 0.22)
        if isinstance(active_index.embedder, TfidfEmbedder)
        else settings.rag_min_similarity
    )
    has_active_brief_intent = bool(brief_context is not None and _BRIEF_INTENT_PATTERN.search(cleaned_q))

    if (not hits or hits[0][1] < min_sim) and not has_active_brief_intent:
        top_score = hits[0][1] if hits else 0.0
        logger.info("Help query refused top_score=%.3f threshold=%.3f", top_score, min_sim)
        return HelpResponse(
            mode="rag_live",
            answer=REFUSAL_ANSWER,
            grounded=False,
            sources=[],
            refusal_reason="insufficient_documentation_match",
        )

    hit_floor = max(min_sim - 0.08, 0.08 if isinstance(active_index.embedder, TfidfEmbedder) else 0.20)
    relevant_hits = [(chunk, sc) for chunk, sc in hits if sc >= hit_floor]
    if not relevant_hits and hits:
        relevant_hits = [hits[0]]

    sources = list(dict.fromkeys(chunk.source for chunk, _ in relevant_hits))
    if brief_context is not None and has_active_brief_intent:
        sources.append("Active Workspace Snapshot (read-only)")

    answer_text: str | None = None
    used_model: str | None = None
    if use_llm:
        synthesizer = _synthesize_with_adaption if use_adaption else _synthesize_with_ollama
        synthesized = await synthesizer(
            question=question,
            current_view=current_view,
            hits=relevant_hits,
            settings=settings,
            http_client=http_client,
            brief_context=brief_context if has_active_brief_intent else None,
        )
        if synthesized is not None:
            if synthesized.strip().upper().startswith("NOT_COVERED"):
                return HelpResponse(
                    mode="rag_live",
                    answer=REFUSAL_ANSWER,
                    grounded=False,
                    model_used=active_rag_model,
                    sources=[],
                    refusal_reason="model_verified_not_covered",
                )
            answer_text = synthesized
            used_model = active_rag_model

    if not answer_text:
        answer_text = _extractive_fallback(
            relevant_hits,
            brief_context=brief_context,
            include_brief_summary=has_active_brief_intent,
        )
        used_model = "extractive_fallback"

    logger.info("Help query answered model=%s top_score=%.3f sources=%d", used_model, hits[0][1], len(sources))
    return HelpResponse(
        mode="rag_live",
        answer=answer_text,
        grounded=True,
        model_used=used_model,
        sources=sources,
        refusal_reason=None,
    )
