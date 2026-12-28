"""Local Ollama requirement extraction service with compact JSON calibration."""

import json
import logging
import re

import httpx
from pydantic import ValidationError

from ..config import Settings
from ..schemas import BriefAnalysisResponse
from ..services_types import RawExtractionOutput
from .verifier import verify_and_build_response

logger = logging.getLogger("briefready.analyzer")

VALID_CATEGORIES = (
    "Scope & Deliverables",
    "Features & Functionality",
    "Design & UX",
    "Technical Constraints",
    "Timeline & Budget",
    "Ownership & Acceptance",
)

SYSTEM_PROMPT = """You are BriefReady, a careful project requirement auditor.
Audit ONE client request and separate EXPLICIT facts from AMBIGUOUS wording and MISSING decisions.

STRICT RULES:
1. NEVER invent, guess, or copy items from the examples below. Extract ONLY from the actual CLIENT REQUEST text.
2. CONFIRMED: Extract EVERY explicit, measurable fact—deliverables, page counts, features, concrete visual specs (hex colors, fonts, grid columns, breakpoints, Figma/brand files), technical stack/hosting/analytics, concrete calendar dates, exact budgets, client-supplied assets, and "Done means..." acceptance rules. Copy `exact_quote` verbatim. Never put subjective words ("modern", "simple", "clean", "quickly", "ASAP", "fast", "affordable") into `confirmed`.
3. UNCLEAR: Flag ONLY genuinely vague/subjective words ("modern", "simple", "clean", "nice", "quickly", "ASAP", "fast", "soon", "affordable") whose expectations cannot be measured. NEVER mark concrete numbers, hex codes, fonts, pixel breakpoints, calendar dates, or currency budgets as `unclear`. Copy `vague_phrase` verbatim.
4. MISSING: List ONLY important unsettled decisions NOT mentioned anywhere in CLIENT REQUEST. If the client explicitly stated page count & page names, features & exclusions, visual design specs, tech stack & hosting, launch date & budget, asset/copy/update ownership, and "Done means..." completion rules, do NOT invent fake missing items—return `"missing": []`. NEVER mention "Calendar tool or booking provider integration" unless the client asked for booking or calendars.
5. BRIEF: Fill `timeline`, `constraints`, `ownership`, `done` verbatim from confirmed facts if explicitly stated; otherwise write "To be confirmed". Vague words like "quickly" or "ASAP" MUST produce `timeline: "To be confirmed"`.
6. ALLOWED CATEGORIES (`cat`): "Scope & Deliverables", "Features & Functionality", "Design & UX", "Technical Constraints", "Timeline & Budget", "Ownership & Acceptance".

EXAMPLE 1 (Incomplete request -> has unclear and missing):
"Create a simple booking website for my salon ASAP with calendar scheduling. I'll send photos."
{
  "goal": "Create a booking website for a salon with calendar scheduling.",
  "confirmed": [
    {"cat": "Scope & Deliverables", "text": "Booking website for a salon", "quote": "booking website for my salon"},
    {"cat": "Features & Functionality", "text": "Calendar scheduling feature", "quote": "calendar scheduling"},
    {"cat": "Ownership & Acceptance", "text": "Client will provide photos", "quote": "I'll send photos"}
  ],
  "unclear": [
    {"cat": "Design & UX", "phrase": "simple", "why": "Subjective; does not specify layout, styling, or page count.", "q": "What visual style and how many pages do you expect?"},
    {"cat": "Timeline & Budget", "phrase": "ASAP", "why": "Does not define a concrete target launch date.", "q": "What exact launch date does ASAP mean for you?"}
  ],
  "missing": [
    {"cat": "Scope & Deliverables", "item": "Total page count and sitemap", "pri": "High", "q": "Which pages are needed beyond the booking flow?"},
    {"cat": "Technical Constraints", "item": "Calendar tool or booking provider integration", "pri": "High", "q": "Which booking/calendar system should be used?"},
    {"cat": "Ownership & Acceptance", "item": "Written page copy ownership and definition of done", "pri": "Medium", "q": "Who will write the page text, and what counts as launch-ready?"}
  ],
  "brief": {
    "timeline": "To be confirmed",
    "constraints": "To be confirmed",
    "ownership": "Client provides photos; written copy ownership To be confirmed",
    "done": "To be confirmed"
  }
}

EXAMPLE 2 (Complete concrete request -> empty unclear and missing):
"Build a 3-page SaaS landing site (Home, Pricing, Contact) using React on Netlify with HTTPS. Features: Mailchimp waitlist form and no user login. Visuals: #111111 background, #FFFFFF text, Inter font, 2-column desktop layout stacking at 768px per our Figma file. Timeline & budget: launch May 10, 2026 for $1,200 USD fixed. Ownership: we provide SVG logo, all page text, and DNS access by April 25, 2026. Done means all 3 pages live on Netlify with working waitlist form on Chrome and Safari."
{
  "goal": "Build a 3-page SaaS landing site (Home, Pricing, Contact) in React on Netlify.",
  "confirmed": [
    {"cat": "Scope & Deliverables", "text": "3-page SaaS landing site (Home, Pricing, Contact); no user login", "quote": "Build a 3-page SaaS landing site (Home, Pricing, Contact)"},
    {"cat": "Features & Functionality", "text": "Mailchimp waitlist form; no user login", "quote": "Mailchimp waitlist form and no user login"},
    {"cat": "Design & UX", "text": "#111111 background, #FFFFFF text, Inter font, 2-column desktop layout stacking at 768px per Figma file", "quote": "#111111 background, #FFFFFF text, Inter font, 2-column desktop layout stacking at 768px per our Figma file"},
    {"cat": "Technical Constraints", "text": "React on Netlify with HTTPS", "quote": "using React on Netlify with HTTPS"},
    {"cat": "Timeline & Budget", "text": "Launch May 10, 2026 for $1,200 USD fixed", "quote": "launch May 10, 2026 for $1,200 USD fixed"},
    {"cat": "Ownership & Acceptance", "text": "Client supplies SVG logo, all page text, and DNS by April 25, 2026; done when 3 pages live with verified waitlist form", "quote": "we provide SVG logo, all page text, and DNS access by April 25, 2026. Done means all 3 pages live on Netlify with working waitlist form on Chrome and Safari."}
  ],
  "unclear": [],
  "missing": [],
  "brief": {
    "timeline": "Launch May 10, 2026",
    "constraints": "React on Netlify with HTTPS; $1,200 USD fixed budget",
    "ownership": "Client provides SVG logo, all page text, and DNS access by April 25, 2026",
    "done": "All 3 pages live on Netlify with working waitlist form on Chrome and Safari"
  }
}

Return ONLY valid JSON using those exact keys (`goal`, `confirmed`, `unclear`, `missing`, `brief`)."""


class AnalyzerError(Exception):
    """Base error for analyzer failures."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def _extract_json_object(raw_text: str) -> str:
    """Recover JSON object string if wrapped in markdown fences."""
    stripped = raw_text.strip()
    if stripped.startswith("{") and stripped.endswith("}"):
        return stripped
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", stripped, flags=re.DOTALL)
    if fence_match:
        return fence_match.group(1)
    brace_match = re.search(r"\{.*\}", stripped, flags=re.DOTALL)
    if brace_match:
        return brace_match.group(0)
    return stripped


def _normalize_category(raw_cat: str) -> str:
    if raw_cat in VALID_CATEGORIES:
        return raw_cat
    low = raw_cat.lower()
    if any(k in low for k in ("feature", "function", "payment", "auth", "login")):
        return "Features & Functionality"
    if any(k in low for k in ("design", "ux", "ui", "style", "look")):
        return "Design & UX"
    if any(k in low for k in ("tech", "stack", "host", "integrat", "constraint", "security")):
        return "Technical Constraints"
    if any(k in low for k in ("time", "date", "dead", "sched", "budget", "cost", "price")):
        return "Timeline & Budget"
    if any(k in low for k in ("owner", "content", "asset", "done", "accept", "handoff")):
        return "Ownership & Acceptance"
    return "Scope & Deliverables"


def _normalize_priority(raw_pri: str) -> str:
    low = raw_pri.strip().lower()
    if low.startswith("h"):
        return "High"
    if low.startswith("l"):
        return "Low"
    return "Medium"


def _coerce_compact_payload(payload: dict) -> dict:
    """Translate compact keys (goal/confirmed/unclear/missing/brief) into RawExtractionOutput."""
    if "confirmed_items" in payload or "unclear_items" in payload:
        return payload

    confirmed_out = []
    for item in payload.get("confirmed") or []:
        if not isinstance(item, dict):
            continue
        text = str(item.get("text") or item.get("statement") or "").strip()
        quote = str(item.get("quote") or item.get("exact_quote") or "").strip()
        if text and quote:
            confirmed_out.append({
                "category": _normalize_category(str(item.get("cat") or item.get("category") or "")),
                "statement": text,
                "exact_quote": quote,
            })

    unclear_out = []
    for item in payload.get("unclear") or []:
        if not isinstance(item, dict):
            continue
        phrase = str(item.get("phrase") or item.get("vague_phrase") or "").strip()
        why = str(item.get("why") or item.get("ambiguity_reason") or "Ambiguous wording needs clarification.").strip()
        q = str(item.get("q") or item.get("suggested_question") or f'What specifically do you mean by "{phrase}"?').strip()
        if phrase:
            unclear_out.append({
                "category": _normalize_category(str(item.get("cat") or item.get("category") or "")),
                "vague_phrase": phrase,
                "ambiguity_reason": why,
                "suggested_question": q,
            })

    missing_out = []
    for item in payload.get("missing") or []:
        if not isinstance(item, dict):
            continue
        decision = str(item.get("item") or item.get("missing_decision") or "").strip()
        q = str(item.get("q") or item.get("suggested_question") or f"Could you clarify: {decision}?").strip()
        if decision:
            missing_out.append({
                "category": _normalize_category(str(item.get("cat") or item.get("category") or "")),
                "missing_decision": decision,
                "priority": _normalize_priority(str(item.get("pri") or item.get("priority") or "Medium")),
                "suggested_question": q,
            })

    brief = payload.get("brief") if isinstance(payload.get("brief"), dict) else {}

    def _as_str(val: object, default: str = "To be confirmed") -> str:
        if val is None:
            return default
        if isinstance(val, list):
            joined = "; ".join(str(x).strip() for x in val if str(x).strip())
            return joined or default
        s = str(val).strip()
        return s or default

    return {
        "project_goal": _as_str(payload.get("goal") or payload.get("project_goal"), "To be confirmed"),
        "confirmed_items": confirmed_out,
        "unclear_items": unclear_out,
        "missing_items": missing_out,
        "target_timeline": _as_str(brief.get("timeline") or payload.get("target_timeline")),
        "budget_and_constraints": _as_str(brief.get("constraints") or payload.get("budget_and_constraints")),
        "content_ownership": _as_str(brief.get("ownership") or payload.get("content_ownership")),
        "definition_of_done": _as_str(brief.get("done") or payload.get("definition_of_done")),
        "deliverables": [],
        "prioritized_questions": [],
    }


def _build_user_prompt(request_text: str, retry_reason: str | None = None) -> str:
    base = (
        "Audit the following client request and return ONLY the JSON object matching the example format.\n\n"
        f"CLIENT REQUEST:\n\"\"\"\n{request_text}\n\"\"\""
    )
    if retry_reason:
        base += f"\n\nPREVIOUS OUTPUT FAILED VALIDATION ({retry_reason}). Return ONLY valid JSON."
    return base


async def _release_competing_model(
    *,
    client: httpx.AsyncClient,
    settings: Settings,
    keep_model: str,
) -> None:
    """Unload any sibling local model before inference so VRAM/commit limits do not collide."""
    other_models = {settings.ollama_model, settings.rag_ollama_model} - {keep_model}
    for model_name in other_models:
        try:
            await client.post(
                f"{settings.ollama_base_url}/api/generate",
                json={"model": model_name, "keep_alive": 0},
                timeout=3.0,
            )
        except httpx.HTTPError:
            pass


def _extract_ollama_content(data: object) -> str:
    """Validate local Ollama chat envelope and return non-empty text content."""
    if not isinstance(data, dict):
        raise ValueError("Expected JSON object response from Ollama.")
    message = data.get("message")
    if not isinstance(message, dict):
        raise ValueError("Malformed Ollama message envelope.")
    content = message.get("content")
    if not isinstance(content, str) or not content.strip():
        raise ValueError("Empty or invalid message content returned by Ollama.")
    return content.strip()


def _extract_adaption_content(data: object) -> str:
    """Validate Adaption Labs OpenAI-compatible envelope and return non-empty content."""
    if not isinstance(data, dict):
        raise ValueError("Expected JSON object response from Adaption Labs API.")
    choices = data.get("choices")
    if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
        raise ValueError("Malformed choices envelope returned by Adaption Labs API.")
    message = choices[0].get("message")
    if not isinstance(message, dict):
        raise ValueError("Malformed message object returned by Adaption Labs API.")
    content = message.get("content")
    if not isinstance(content, str) or not content.strip():
        raise ValueError("Empty or invalid message content returned by Adaption Labs API.")
    return content.strip()


async def _call_ollama_once(
    *,
    client: httpx.AsyncClient,
    settings: Settings,
    request_text: str,
    retry_reason: str | None = None,
    force_cpu: bool = False,
) -> RawExtractionOutput:
    ctx_size = 4096 if len(request_text) > 2000 else 2560
    options: dict[str, object] = {
        "temperature": 0.1,
        "num_ctx": ctx_size,
        "num_predict": 1100,
        "use_mmap": False,
    }
    if force_cpu:
        options["num_gpu"] = 0

    payload = {
        "model": settings.ollama_model,
        "stream": False,
        "format": "json",
        "keep_alive": "5m",
        "options": options,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": _build_user_prompt(request_text, retry_reason)},
        ],
    }

    try:
        resp = await client.post(f"{settings.ollama_base_url}/api/chat", json=payload)
    except httpx.ConnectError as exc:
        raise AnalyzerError(
            f"Cannot connect to local Ollama at {settings.ollama_base_url}. Ensure Ollama is running.",
            status_code=503,
        ) from exc
    except httpx.TimeoutException as exc:
        raise AnalyzerError(
            "Local Ollama request timed out while analyzing the brief. Try again or shorten the input.",
            status_code=504,
        ) from exc
    except httpx.HTTPError as exc:
        raise AnalyzerError(f"HTTP error communicating with local Ollama: {exc}", status_code=502) from exc

    if resp.status_code == 404:
        raise AnalyzerError(
            f"Model '{settings.ollama_model}' was not found in local Ollama. Run `ollama pull {settings.ollama_model}`.",
            status_code=503,
        )
    if resp.status_code >= 500 and not force_cpu:
        logger.warning(
            "Ollama returned status=%d; releasing competing models and retrying in CPU fallback mode",
            resp.status_code,
        )
        await _release_competing_model(
            client=client,
            settings=settings,
            keep_model=settings.ollama_model,
        )
        return await _call_ollama_once(
            client=client,
            settings=settings,
            request_text=request_text,
            retry_reason=retry_reason,
            force_cpu=True,
        )
    if resp.status_code != 200:
        raise AnalyzerError(
            f"Local Ollama returned unexpected status {resp.status_code}.",
            status_code=502,
        )

    content = _extract_ollama_content(resp.json())

    parsed_dict = json.loads(_extract_json_object(content))
    if not isinstance(parsed_dict, dict):
        raise ValueError("Expected top-level JSON object.")
    return RawExtractionOutput.model_validate(_coerce_compact_payload(parsed_dict))


async def _call_adaption_once(
    *,
    client: httpx.AsyncClient,
    settings: Settings,
    request_text: str,
    retry_reason: str | None = None,
    use_json_format: bool = True,
) -> RawExtractionOutput:
    if not settings.adaption_api_key:
        raise AnalyzerError(
            "Adaption Labs API key is not configured on the server (set ADAPTION_API_KEY).",
            status_code=503,
        )

    body: dict[str, object] = {
        "model": settings.adaption_model,
        "temperature": 0.1,
        "max_tokens": 1500,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": _build_user_prompt(request_text, retry_reason)},
        ],
    }
    if use_json_format:
        body["response_format"] = {"type": "json_object"}

    try:
        resp = await client.post(
            f"{settings.adaption_base_url}/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.adaption_api_key}",
                "Content-Type": "application/json",
            },
            json=body,
        )
    except httpx.ConnectError as exc:
        raise AnalyzerError(
            "Cannot reach the Adaption Labs AI service right now. Please try again shortly.",
            status_code=503,
        ) from exc
    except httpx.TimeoutException as exc:
        raise AnalyzerError(
            "AI analysis timed out. Please retry or split a very long brief.",
            status_code=504,
        ) from exc
    except httpx.HTTPError as exc:
        raise AnalyzerError(f"Error communicating with AI service: {exc}", status_code=502) from exc

    if resp.status_code == 400 and use_json_format:
        return await _call_adaption_once(
            client=client,
            settings=settings,
            request_text=request_text,
            retry_reason=retry_reason,
            use_json_format=False,
        )
    if resp.status_code in (401, 403):
        raise AnalyzerError(
            "Cloud AI authentication failed. Check the configured Adaption API key.",
            status_code=503,
        )
    if resp.status_code in (402, 429):
        raise AnalyzerError(
            "Cloud AI rate limit or credit limit reached. Please check Adaption Labs credits.",
            status_code=503,
        )
    if resp.status_code == 404:
        raise AnalyzerError(
            f"Configured model '{settings.adaption_model}' was not found on Adaption Labs.",
            status_code=503,
        )
    if resp.status_code != 200:
        raise AnalyzerError(
            f"Cloud AI service returned unexpected status {resp.status_code}.",
            status_code=502,
        )

    content = _extract_adaption_content(resp.json())

    parsed_dict = json.loads(_extract_json_object(content))
    if not isinstance(parsed_dict, dict):
        raise ValueError("Expected top-level JSON object.")
    return RawExtractionOutput.model_validate(_coerce_compact_payload(parsed_dict))


async def analyze_client_request(
    *,
    request_text: str,
    settings: Settings,
    http_client: httpx.AsyncClient | None = None,
) -> BriefAnalysisResponse:
    """Run structured extraction (local Ollama or Adaption Labs), retry once on malformed JSON, and verify quotes."""
    use_adaption = settings.llm_provider == "adaption"
    active_model = settings.adaption_model if use_adaption else settings.ollama_model
    owns_client = http_client is None
    client = http_client or httpx.AsyncClient(timeout=settings.ollama_timeout_seconds)

    if owns_client and not use_adaption:
        await _release_competing_model(
            client=client,
            settings=settings,
            keep_model=settings.ollama_model,
        )

    last_validation_err: str | None = None
    try:
        raw_output: RawExtractionOutput | None = None
        for attempt in range(2):
            try:
                if use_adaption:
                    raw_output = await _call_adaption_once(
                        client=client,
                        settings=settings,
                        request_text=request_text,
                        retry_reason=last_validation_err if attempt > 0 else None,
                    )
                else:
                    raw_output = await _call_ollama_once(
                        client=client,
                        settings=settings,
                        request_text=request_text,
                        retry_reason=last_validation_err if attempt > 0 else None,
                    )
                break
            except (json.JSONDecodeError, ValidationError, ValueError) as exc:
                last_validation_err = str(exc)[:200]
                logger.warning(
                    "Analyzer response failed validation on attempt=%d err=%s",
                    attempt + 1,
                    type(exc).__name__,
                )

        if raw_output is None:
            raise AnalyzerError(
                "Model output did not match the required JSON schema after retry. Please retry the analysis.",
                status_code=502,
            )

        response = verify_and_build_response(
            raw=raw_output,
            original_request=request_text,
            model_used=active_model,
            mode="cloud_api" if use_adaption else "ollama_live",
        )
        logger.info(
            "Analysis complete provider=%s model=%s confirmed=%d unclear=%d missing=%d settled=%d",
            settings.llm_provider,
            active_model,
            len(response.confirmed_items),
            len(response.unclear_items),
            len(response.missing_items),
            response.completeness_summary.settled_dimensions,
        )
        return response
    finally:
        if owns_client:
            await client.aclose()
