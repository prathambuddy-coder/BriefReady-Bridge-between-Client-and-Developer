# BriefReady — Evidence-Backed Client Requirement Auditor

BriefReady helps freelancers, small teams, and project coordinators turn messy, informal client inquiries (emails, chats, `.txt`, `.md`, `.docx`, and `.pdf` briefs) into **quote-verified requirements**, **honest gap audits**, **editable structured project briefs**, **deliverables checklists**, **prioritized clarification questions**, and **branded PDF/DOCX exports** — without guessing or inventing unconfirmed scope.

---

## Core Guarantees
1. **Verbatim Evidence Traceability:** Every *Confirmed* and *Ambiguous* finding is checked programmatically against the raw pasted message (`verifier.py`) with exact start/end character offsets. Unverified citations are stripped and logged.
2. **Zero Invented Assumptions:** Unstated deadlines, budgets, asset ownership, and completion criteria remain explicitly labeled **`To be confirmed`** until verified by the client.
3. **6-Dimension Completeness Engine:** Deterministically evaluates coverage across *Scope & Deliverables*, *Features & Functionality*, *Design & UX*, *Technical Constraints*, *Timeline & Budget*, and *Ownership & Acceptance*.
4. **Account-Scoped Privacy:** Local scrypt authentication and per-user brief history (`SQLite` locally or `PostgreSQL`/Supabase via `DATABASE_URL`). Raw client messages are never written to server logs.
5. **Isolated BriefReady Assistant:** Grounded exclusively in curated Markdown documentation (`docs/help/`) plus an optional read-only snapshot of the currently open brief — declining unrelated questions.

---

## Tech Stack
- **Frontend (`frontend/`):** React 19, TypeScript, Vite, Tailwind CSS v4, `motion`, `lucide-react`, WebGL shader components (`ColorBends`, `CrystalizedBall`, `Orb`, `SoftAurora`).
- **Backend (`backend/`):** Python, FastAPI, Pydantic v2, `httpx`, `reportlab` (PDF export), `python-docx` (DOCX export + extraction), `pypdf` (PDF extraction), `psycopg[binary]` (optional PostgreSQL).
- **Local AI & RAG (`Ollama` + Embeddings):**
  - Brief Auditing: `qwen2.5:3b` via local Ollama (with `use_mmap=False`, dynamic context scaling `2560`/`4096`, and automatic CPU fallback).
  - Assistant Synthesis: `llama3.2:3b` via local Ollama (with extractive documentation fallback if offline).
  - Documentation Retrieval: `all-MiniLM-L6-v2` + `FAISS` / NumPy cosine similarity (`TfidfEmbedder` pure-NumPy mode available for constrained environments).
  - Optional Cloud Provider Mode: OpenAI-compatible routing (`LLM_PROVIDER=adaption`) and Supabase PostgreSQL (`DATABASE_URL`) ready for later cloud deployment without altering local defaults.

---

## Local Setup & Running

### 1. Prerequisites
- Python 3.12+
- Node.js 18+
- [Ollama](https://ollama.com/) installed locally with both models pulled:
```bash
ollama pull qwen2.5:3b
ollama pull llama3.2:3b
```

### 2. Backend Setup
```bash
pip install -r backend/requirements.txt
# Optional: copy backend/.env.example to backend/.env if customizing defaults
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

### 3. Frontend Setup
```bash
npm --prefix frontend install
npm --prefix frontend run dev
```
Open **`http://localhost:5173/`** in your browser (Vite proxies `/api/*` directly to `http://127.0.0.1:8000`).

---

## API Endpoints Overview
- **Health & Liveness:** `GET /api/health`, `GET /api/health/live`
- **Authentication:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/me`, `POST /api/auth/logout`
- **Auditing & Documents:** `POST /api/extract-document` (`.txt`, `.md`, `.docx`, `.pdf`), `POST /api/analyze`
- **Assistant:** `POST /api/help`
- **Workspace History & Exports:** `GET /api/history`, `PATCH /api/history/{entry_id}`, `DELETE /api/history/{entry_id}`, `DELETE /api/history`, `POST /api/export/pdf`, `POST /api/export/docx`

---

## Tests & Evaluation Benchmark

| Suite | Coverage | Result |
| :--- | :--- | :--- |
| `tests/test_phase1_foundation.py` | Schemas, input limits (`20–6000` chars), scrubbed logs, rate limiting | `7 passed` |
| `tests/test_phase2_analyzer.py` | Substring/span verifier, vague-term catchers, completeness math, Ollama error guards | `8 passed` |
| `tests/test_auth.py` | Salted scrypt hashing, bearer sessions, per-user history isolation | `4 passed` |
| `tests/test_phase4_rag.py` | 14 curated guides, `all-MiniLM-L6-v2` + FAISS retrieval, out-of-scope refusal | `7 passed` |
| `tests/test_phase5_workspace.py` | Profile updates, `.txt`/`.docx` extraction, workspace save, PDF/DOCX exports, contextual RAG | `5 passed` |
| `tests/test_cloud_plan_a.py` | HTTPS URL enforcement, probe budget/liveness, envelope retry/502, SQLite isolation | `31 passed` |
| `tests/test_phase5_benchmark.py` | 18 client request audit benchmark cases (`100%` verified spans, `0` invented quotes, `To be confirmed` compliance) + 10 RAG boundary checks | `2 passed` |

Run all suites:
```bash
python -m pytest tests/ -v
npm --prefix frontend run build
```

---

## Known Limitations & Future Roadmap
- Local Ollama inference shares system RAM/VRAM across models; switching between auditing (`qwen2.5:3b`) and chat synthesis (`llama3.2:3b`) automatically unloads the idle sibling model to prevent out-of-memory errors on 6 GB GPUs.
- Production deployment templates (`render.yaml`, `backend/requirements-render.txt`, `frontend/vercel.json`) are staged in the repository for future cloud hosting (Vercel + Render + Supabase + Adaption Labs API) and remain undeployed for local hackathon execution.
