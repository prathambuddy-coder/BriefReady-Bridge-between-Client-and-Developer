# BriefReady — Libraries, Models & AI Usage Disclosures

This document lists open-source dependencies, local AI models, third-party UI assets, and AI development assistance used to build **BriefReady**, in accordance with transparent engineering and hackathon submission guidelines.

---

## 1. Open-Source Backend Dependencies
Defined in [backend/requirements.txt](backend/requirements.txt) and [backend/requirements-render.txt](backend/requirements-render.txt):
- **Web Framework & Validation:** `fastapi`, `uvicorn[standard]`, `pydantic`, `python-dotenv`, `httpx`, `python-multipart`
- **Database Drivers:** Python standard-library `sqlite3` (local default) and `psycopg[binary]` (optional PostgreSQL/Supabase support)
- **Retrieval & Embeddings:** `numpy`, `sentence-transformers` (`all-MiniLM-L6-v2`), `faiss-cpu`
- **Document Extraction & Generation:** `python-docx`, `pypdf`, `reportlab`
- **Testing:** `pytest`

## 2. Open-Source Frontend Dependencies & UI Components
Defined in [frontend/package.json](frontend/package.json):
- **Core Stack:** `react`, `react-dom`, `typescript`, `vite`, `tailwindcss`, `@tailwindcss/vite`
- **Animation & Icons:** `motion` (`motion/react`), `lucide-react`
- **Graphics & Visual Shaders:** `three`, `ogl`, plus integrated React Bits components (`ColorBends`, `CrystalizedBall`, `Orb`, and `SoftAurora`)

## 3. Local AI Models & Runtime
- **Requirement Auditing:** `qwen2.5:3b` running locally via Ollama (`OLLAMA_MODEL=qwen2.5:3b`) with programmatic verbatim verification (`verifier.py`).
- **Help Assistant Synthesis:** `llama3.2:3b` running locally via Ollama (`RAG_OLLAMA_MODEL=llama3.2:3b`) strictly grounded in Markdown documentation under [docs/help](docs/help).
- **Semantic Indexing:** `all-MiniLM-L6-v2` via `sentence-transformers` (with pure-NumPy TF-IDF fallback).
- **Optional Cloud Mode:** Code also contains optional, inactive-by-default environment configuration (`LLM_PROVIDER=adaption`) for OpenAI-compatible inference endpoints (`api.prod.adaptionlabs.ai`), `DATABASE_URL` for PostgreSQL, and passive deployment manifests (`render.yaml`, `frontend/vercel.json`) prepared for post-selection cloud hosting.

## 4. AI-Assisted Development Disclosure
- Interactive coding assistance (Google Antigravity AI coding assistant) was used during architecture planning, scaffolding, refactoring, test authoring, and documentation drafting.
- All code behavior, schema rules, quote verification guarantees, document export pipelines, UI states, and automated test suites (`64` automated backend tests and production Vite builds) were verified directly inside the repository workspace.
