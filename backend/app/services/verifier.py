"""Programmatic quote substring verifier and zero-hallucination guardrails."""

import re
from typing import Iterable, Literal
from pydantic import BaseModel, Field

from ..schemas import (
    BriefAnalysisResponse,
    ClientQuestion,
    ConfirmedItem,
    DeliverableItem,
    DraftBrief,
    MissingItem,
    PriorityLevel,
    RequirementCategory,
    TextSpan,
    UnclearItem,
)
from ..services_types import RawExtractionOutput
from .completeness import compute_completeness_summary

_QUOTE_TRANSLATION = str.maketrans({
    "“": '"',
    "”": '"',
    "„": '"',
    "’": "'",
    "‘": "'",
    "—": "-",
    "–": "-",
})

_VAGUE_TIMELINE_WORDS = {
    "quickly",
    "soon",
    "asap",
    "fast",
    "urgent",
    "urgently",
    "shortly",
    "immediately",
    "right away",
    "tbd",
    "to be confirmed",
}

_GUARANTEED_VAGUE_TERMS: dict[str, tuple[RequirementCategory, str, str]] = {
    "modern": (
        "Design & UX",
        "Subjective styling adjective; different people imagine very different layouts and aesthetics.",
        'Could you share 2-3 reference sites that show what "modern" means to you?',
    ),
    "simple": (
        "Design & UX",
        "Subjective scope/design term; does not define page count or feature depth.",
        'What specific pages and features are included in a "simple" version?',
    ),
    "clean": (
        "Design & UX",
        "Subjective visual preference without concrete layout or branding rules.",
        'Can you share visual references or brand guidelines for the "clean" style you want?',
    ),
    "quickly": (
        "Timeline & Budget",
        "Relative speed word without a target launch date or milestone deadline.",
        'What exact target launch date or timeframe does "quickly" mean for you?',
    ),
    "asap": (
        "Timeline & Budget",
        "Urgent phrasing without a concrete delivery date.",
        'What specific calendar date does "ASAP" mean for delivery?',
    ),
    "soon": (
        "Timeline & Budget",
        "Does not specify an actionable target date or schedule.",
        "What exact delivery date are you aiming for?",
    ),
    "fast": (
        "Timeline & Budget",
        "Ambiguous whether it refers to delivery speed or site performance targets.",
        'Does "fast" refer to the launch deadline, page load speed, or both?',
    ),
    "affordable": (
        "Timeline & Budget",
        "Subjective budget word without an actual price range.",
        "What approximate budget range are you targeting for this project?",
    ),
}


def _normalize_with_map(text: str) -> tuple[str, list[int]]:
    """Normalize quotes/whitespace while mapping every normalized char index back to original text."""
    norm_chars: list[str] = []
    index_map: list[int] = []
    prev_space = False

    for i, ch in enumerate(text):
        mapped = ch.translate(_QUOTE_TRANSLATION).lower()
        if mapped.isspace():
            if not prev_space and norm_chars:
                norm_chars.append(" ")
                index_map.append(i)
            prev_space = True
        else:
            norm_chars.append(mapped)
            index_map.append(i)
            prev_space = False

    if norm_chars and norm_chars[-1] == " ":
        norm_chars.pop()
        index_map.pop()

    return "".join(norm_chars), index_map


def _try_locate(source_text: str, quote: str) -> tuple[str, TextSpan] | None:
    if len(quote) < 2:
        return None

    # 1. Exact match
    idx = source_text.find(quote)
    if idx != -1:
        end = idx + len(quote)
        return source_text[idx:end], TextSpan(start=idx, end=end)

    # 2. Case-insensitive exact match
    idx_ci = source_text.lower().find(quote.lower())
    if idx_ci != -1:
        end = idx_ci + len(quote)
        return source_text[idx_ci:end], TextSpan(start=idx_ci, end=end)

    # 3. Whitespace + smart-quote normalized match mapped back to original offsets
    norm_source, idx_map = _normalize_with_map(source_text)
    norm_quote, _ = _normalize_with_map(quote)
    if len(norm_quote) < 2:
        return None

    n_idx = norm_source.find(norm_quote)
    if n_idx == -1:
        return None

    orig_start = idx_map[n_idx]
    orig_end_char = idx_map[n_idx + len(norm_quote) - 1]
    orig_end = orig_end_char + 1
    return source_text[orig_start:orig_end], TextSpan(start=orig_start, end=orig_end)


def locate_quote_span(source_text: str, candidate_quote: str) -> tuple[str, TextSpan] | None:
    """
    Verify that candidate_quote exists verbatim (or normalized for whitespace/smart-quotes/case)
    inside source_text. Returns (exact_original_substring, TextSpan) or None if unverified.
    """
    raw_stripped = candidate_quote.strip()
    candidates = [raw_stripped]

    # Only unwrap outer quotes if the full wrapped form is not in the original text.
    if len(raw_stripped) >= 4 and raw_stripped[0] in '"\'“”‘’' and raw_stripped[-1] in '"\'“”‘’':
        candidates.append(raw_stripped[1:-1].strip())

    # Allow recovering from minor trailing sentence punctuation added by compact models.
    for base in list(candidates):
        trimmed_punct = base.rstrip(".,;:")
        if trimmed_punct and trimmed_punct != base:
            candidates.append(trimmed_punct)

    for cand in candidates:
        found = _try_locate(source_text, cand)
        if found is not None:
            return found
    return None


def _priority_rank(priority: PriorityLevel) -> int:
    return {"High": 0, "Medium": 1, "Low": 2}[priority]


_TIMELINE_UNITS = (
    "week",
    "month",
    "day",
    "jan",
    "feb",
    "mar",
    "apr",
    "may",
    "jun",
    "jul",
    "aug",
    "sep",
    "oct",
    "nov",
    "dec",
    "deadline",
    "launch",
    "202",
)


def _is_concrete_timeline_item(item: ConfirmedItem) -> bool:
    if item.category != "Timeline & Budget":
        return False
    quote_l = item.exact_quote.lower()
    text_l = f"{item.statement} {quote_l}"
    if any(tok in quote_l for tok in _TIMELINE_UNITS):
        return True
    if any(sym in quote_l for sym in ("$", "₹", "€", "£", "budget", "usd", "inr")):
        return False
    return any(tok in text_l for tok in _TIMELINE_UNITS)


def _has_concrete_timeline_confirmation(confirmed_items: Iterable[ConfirmedItem]) -> bool:
    return any(_is_concrete_timeline_item(item) for item in confirmed_items)


def _sanitize_brief_field(raw_value: str, fallback: str = "To be confirmed") -> str:
    val = raw_value.strip()
    if not val:
        return fallback
    lowered = val.lower().rstrip(".")
    exact_placeholders = {
        "none",
        "none stated",
        "not specified",
        "not mentioned",
        "unknown",
        "n/a",
        "tbd",
        "to be confirmed",
    }
    if lowered in exact_placeholders or lowered.startswith("to be confirmed unless"):
        return fallback
    return val


def verify_and_build_response(
    *,
    raw: RawExtractionOutput,
    original_request: str,
    model_used: str,
    mode: Literal["ollama_live", "cloud_api"] = "ollama_live",
) -> BriefAnalysisResponse:
    """
    Verify LLM extraction against original_request, remove unverified quotes,
    compute deterministic 6-dimension completeness, and build BriefAnalysisResponse.
    """
    warnings: list[str] = []
    dropped_confirmed = 0
    dropped_unclear = 0

    # 1. Verify Confirmed items verbatim against source text (filtering vague-only claims)
    confirmed_items: list[ConfirmedItem] = []
    seen_confirmed: set[str] = set()
    for item in raw.confirmed_items:
        located = locate_quote_span(original_request, item.exact_quote)
        if located is None:
            dropped_confirmed += 1
            continue
        exact_slice, span = located
        stmt = item.statement.strip()
        stmt_words = set(re.findall(r"\w+", stmt.lower()))
        quote_words = set(re.findall(r"\w+", exact_slice.lower()))
        # Reject vague-design/speed false positives (e.g. "Modern design" citing "modern website").
        if (
            item.category in ("Design & UX", "Timeline & Budget")
            and (stmt_words & set(_GUARANTEED_VAGUE_TERMS))
            and not any(ch.isdigit() for ch in exact_slice)
            and not any(sym in exact_slice for sym in ("$", "₹", "€", "£"))
        ):
            continue
        if quote_words and quote_words.issubset(set(_GUARANTEED_VAGUE_TERMS)):
            continue
        dedup_key = f"{item.category}:{exact_slice.lower()}"
        if dedup_key in seen_confirmed:
            continue
        seen_confirmed.add(dedup_key)
        confirmed_items.append(
            ConfirmedItem(
                id=f"c{len(confirmed_items) + 1}",
                category=item.category,
                statement=stmt,
                exact_quote=exact_slice,
                span=span,
            )
        )

    # 2. Verify Unclear items verbatim against source text
    unclear_items: list[UnclearItem] = []
    seen_unclear: set[str] = set()
    for item in raw.unclear_items:
        located = locate_quote_span(original_request, item.vague_phrase)
        if located is None:
            dropped_unclear += 1
            continue
        exact_slice, span = located
        dedup_key = exact_slice.lower()
        if dedup_key in seen_unclear:
            continue
        seen_unclear.add(dedup_key)
        unclear_items.append(
            UnclearItem(
                id=f"u{len(unclear_items) + 1}",
                category=item.category,
                vague_phrase=exact_slice,
                ambiguity_reason=item.ambiguity_reason.strip(),
                suggested_question=item.suggested_question.strip(),
                span=span,
            )
        )

    # Ensure classic vague terms ("modern", "simple", "quickly", "ASAP", etc.) are never overlooked,
    # even when a surrounding sentence appears in a confirmed scope quote.
    unclear_spans = [u.span for u in unclear_items if u.span]
    for term, (cat, reason, q_prompt) in _GUARANTEED_VAGUE_TERMS.items():
        if term in seen_unclear:
            continue
        match = re.search(rf"\b{re.escape(term)}\b", original_request, flags=re.IGNORECASE)
        if not match:
            continue
        m_start, m_end = match.start(), match.end()
        overlaps = any(not (m_end <= sp.start or m_start >= sp.end) for sp in unclear_spans)
        if overlaps:
            continue
        exact_word = original_request[m_start:m_end]
        seen_unclear.add(exact_word.lower())
        new_span = TextSpan(start=m_start, end=m_end)
        unclear_spans.append(new_span)
        unclear_items.append(
            UnclearItem(
                id=f"u{len(unclear_items) + 1}",
                category=cat,
                vague_phrase=exact_word,
                ambiguity_reason=reason,
                suggested_question=q_prompt,
                span=new_span,
            )
        )

    # 3. Normalize Missing items (strictly quote=None, drop few-shot leakage when unsupported/contradicted)
    req_low = original_request.lower()
    has_booking_context = any(w in req_low for w in ("book", "calendar", "appointment", "schedul"))
    has_page_count = bool(re.search(r"\b\d+\s*-?\s*pages?\b", req_low))
    has_copy_and_done = ("done means" in req_low or "acceptance" in req_low) and any(
        w in req_low for w in ("copy", "written", "text")
    )

    missing_items: list[MissingItem] = []
    seen_missing: set[str] = set()
    for item in raw.missing_items:
        decision = item.missing_decision.strip()
        key = decision.lower()
        if not key or key in seen_missing:
            continue
        if ("calendar" in key or "booking" in key) and not has_booking_context:
            continue
        if ("page count" in key or "sitemap" in key) and has_page_count and any(
            c.category == "Scope & Deliverables" for c in confirmed_items
        ):
            continue
        if ("copy ownership" in key or "definition of done" in key) and has_copy_and_done:
            continue
        seen_missing.add(key)
        seen_missing.add(key)
        q_text = item.suggested_question.strip() or f"Could you clarify: {decision}?"
        missing_items.append(
            MissingItem(
                id=f"m{len(missing_items) + 1}",
                category=item.category,
                missing_decision=decision,
                priority=item.priority,
                suggested_question=q_text,
                quote=None,
            )
        )

    if dropped_confirmed:
        warnings.append(
            f"Removed {dropped_confirmed} unverified confirmed finding(s) whose cited phrase did not appear in the original request."
        )
    if dropped_unclear:
        warnings.append(
            f"Removed {dropped_unclear} unclear item(s) whose cited phrase could not be matched to the original request."
        )

    # 4. Deterministic 6-dimension completeness summary
    completeness_summary = compute_completeness_summary(
        confirmed_items=confirmed_items,
        unclear_items=unclear_items,
        missing_items=missing_items,
    )

    # 5. Build DraftBrief strictly from verified facts
    confirmed_requirements = [
        f"{item.statement} (Source: \"{item.exact_quote}\")" for item in confirmed_items
    ]

    timeline_val = _sanitize_brief_field(raw.target_timeline)
    if timeline_val != "To be confirmed":
        tl_lower = timeline_val.lower()
        if any(w in tl_lower for w in _VAGUE_TIMELINE_WORDS) and not _has_concrete_timeline_confirmation(confirmed_items):
            timeline_val = "To be confirmed"
    if timeline_val == "To be confirmed" and _has_concrete_timeline_confirmation(confirmed_items):
        tl_item = next((c for c in confirmed_items if _is_concrete_timeline_item(c)), None)
        if tl_item:
            timeline_val = f'{tl_item.statement} (Source: "{tl_item.exact_quote}")'

    def _is_budget_or_tech_constraint(item: ConfirmedItem) -> bool:
        q_low = item.exact_quote.lower()
        s_low = item.statement.lower()
        if any(w in q_low for w in ("logo", "provide", "supply", "photos")) and not any(
            t in q_low or t in s_low for t in ("$", "₹", "€", "£", "budget", "react", "vercel", "api", "host", "stack")
        ):
            return False
        if item.category == "Technical Constraints":
            return True
        return item.category == "Timeline & Budget" and any(
            sym in q_low or sym in s_low for sym in ("$", "₹", "€", "£", "budget", "usd", "inr")
        )

    budget_val = _sanitize_brief_field(raw.budget_and_constraints)
    if budget_val != "To be confirmed" and not any(_is_budget_or_tech_constraint(c) for c in confirmed_items):
        budget_val = "To be confirmed"
    elif budget_val == "To be confirmed":
        budget_items = [c for c in confirmed_items if _is_budget_or_tech_constraint(c)]
        if budget_items:
            budget_val = "; ".join(f'{c.statement} ("{c.exact_quote}")' for c in budget_items)

    ownership_val = _sanitize_brief_field(raw.content_ownership)
    if ownership_val != "To be confirmed" and not any(
        c.category == "Ownership & Acceptance"
        or any(w in c.exact_quote.lower() for w in ("logo", "provide", "supply", "send", "content", "copy", "asset"))
        for c in confirmed_items
    ):
        ownership_val = "To be confirmed"
    elif ownership_val == "To be confirmed":
        own_items = [
            c for c in confirmed_items
            if any(w in c.exact_quote.lower() for w in ("logo", "provide", "supply", "send", "photo", "text", "copy"))
        ]
        if own_items:
            ownership_val = "; ".join(f'{c.statement} ("{c.exact_quote}")' for c in own_items) + "; remaining content To be confirmed"

    done_val = _sanitize_brief_field(raw.definition_of_done)
    if done_val != "To be confirmed":
        done_words = set(re.findall(r"\w{4,}", done_val.lower()))
        has_verified_done = any(
            (
                c.category == "Ownership & Acceptance"
                and any(k in c.statement.lower() or k in c.exact_quote.lower() for k in ("done", "accept", "complete", "verified"))
            )
            or (
                any(k in c.exact_quote.lower() for k in ("done means", "verified", "acceptance"))
                and bool(done_words & set(re.findall(r"\w{4,}", c.exact_quote.lower())))
            )
            for c in confirmed_items
        )
        if not has_verified_done:
            done_val = "To be confirmed"
    else:
        done_items = [
            c for c in confirmed_items
            if any(w in c.exact_quote.lower() for w in ("done means", "acceptance", "completion", "verified"))
        ]
        if done_items:
            done_val = "; ".join(f'{c.statement} ("{c.exact_quote}")' for c in done_items)

    unresolved_fields: list[str] = []
    if timeline_val == "To be confirmed":
        unresolved_fields.append("Target timeline")
    if budget_val == "To be confirmed":
        unresolved_fields.append("Budget & technical constraints")
    if ownership_val == "To be confirmed":
        unresolved_fields.append("Content & asset ownership")
    if done_val == "To be confirmed":
        unresolved_fields.append("Definition of done / acceptance criteria")
    for u in unclear_items:
        label = f"Clarify \"{u.vague_phrase}\""
        if label not in unresolved_fields:
            unresolved_fields.append(label)
    for m in missing_items[:4]:
        if m.missing_decision not in unresolved_fields:
            unresolved_fields.append(m.missing_decision)

    project_goal = _sanitize_brief_field(raw.project_goal, fallback="To be confirmed")
    if not confirmed_items and project_goal == "To be confirmed":
        project_goal = "To be confirmed — request lacks explicit confirmed scope details."

    draft_brief = DraftBrief(
        project_goal=project_goal,
        confirmed_requirements=confirmed_requirements,
        target_timeline=timeline_val,
        budget_and_constraints=budget_val,
        content_ownership=ownership_val,
        definition_of_done=done_val,
        unresolved_fields=unresolved_fields,
    )

    # 6. Build verified Deliverables Checklist (never mark unverified items Confirmed)
    deliverables: list[DeliverableItem] = []
    for d in raw.deliverables:
        title = d.title.strip()
        if not title:
            continue
        if d.status == "Confirmed":
            title_words = set(re.findall(r"\w{4,}", title.lower()))
            matched_ref = next(
                (
                    c.id
                    for c in confirmed_items
                    if c.exact_quote.lower() in title.lower()
                    or (title_words & set(re.findall(r"\w{4,}", c.statement.lower())))
                ),
                None,
            )
            if matched_ref is None:
                deliverables.append(
                    DeliverableItem(
                        id=f"d{len(deliverables) + 1}",
                        title=title,
                        status="To be confirmed",
                        source_ref="unverified",
                    )
                )
            else:
                deliverables.append(
                    DeliverableItem(
                        id=f"d{len(deliverables) + 1}",
                        title=title,
                        status="Confirmed",
                        source_ref=matched_ref,
                    )
                )
        else:
            deliverables.append(
                DeliverableItem(
                    id=f"d{len(deliverables) + 1}",
                    title=title,
                    status="To be confirmed",
                    source_ref=d.source_ref or "missing",
                )
            )

    if not deliverables:
        for c in confirmed_items:
            deliverables.append(
                DeliverableItem(
                    id=f"d{len(deliverables) + 1}",
                    title=c.statement,
                    status="Confirmed",
                    source_ref=c.id,
                )
            )
        for m in missing_items[:2]:
            deliverables.append(
                DeliverableItem(
                    id=f"d{len(deliverables) + 1}",
                    title=f"{m.missing_decision} (To be confirmed)",
                    status="To be confirmed",
                    source_ref=m.id,
                )
            )

    # 7. Prioritized Client Questions (3-6 max, ordered High -> Medium -> Low)
    questions: list[ClientQuestion] = []
    seen_q: set[str] = set()

    def _add_question(priority: PriorityLevel, category: RequirementCategory, q: str, reason: str) -> None:
        cleaned_q = q.strip()
        if not cleaned_q:
            return
        q_key = cleaned_q.lower()
        if q_key in seen_q:
            return
        seen_q.add(q_key)
        questions.append(
            ClientQuestion(
                id=f"q{len(questions) + 1}",
                priority=priority,
                category=category,
                question=cleaned_q,
                reason=reason.strip() or "Needed to clarify scope before work begins.",
            )
        )

    for q_item in sorted(raw.prioritized_questions, key=lambda x: _priority_rank(x.priority)):
        _add_question(q_item.priority, q_item.category, q_item.question, q_item.reason)

    # Backfill from verified unclear/missing items if fewer than 3 questions exist
    for u in unclear_items:
        if len(questions) >= 6:
            break
        _add_question("High", u.category, u.suggested_question, f'Clarifies vague phrase "{u.vague_phrase}".')

    for m in sorted(missing_items, key=lambda x: _priority_rank(x.priority)):
        if len(questions) >= 6:
            break
        _add_question(m.priority, m.category, m.suggested_question, f"Resolves missing decision: {m.missing_decision}")

    questions = sorted(questions, key=lambda x: _priority_rank(x.priority))[:6]
    for i, q_obj in enumerate(questions, start=1):
        q_obj.id = f"q{i}"

    return BriefAnalysisResponse(
        mode=mode,
        model_used=model_used,
        original_request=original_request,
        confirmed_items=confirmed_items,
        unclear_items=unclear_items,
        missing_items=missing_items,
        completeness_summary=completeness_summary,
        draft_brief=draft_brief,
        deliverables_checklist=deliverables,
        prioritized_questions=questions,
        warnings=warnings,
    )
