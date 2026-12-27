"""Deterministic 6-dimension Requirement Completeness Indicator calculator."""

from ..schemas import (
    CompletenessSummary,
    ConfirmedItem,
    DimensionStatus,
    MissingItem,
    RequirementCategory,
    UnclearItem,
)

ALL_DIMENSIONS: tuple[RequirementCategory, ...] = (
    "Scope & Deliverables",
    "Features & Functionality",
    "Design & UX",
    "Technical Constraints",
    "Timeline & Budget",
    "Ownership & Acceptance",
)


def compute_completeness_summary(
    *,
    confirmed_items: list[ConfirmedItem],
    unclear_items: list[UnclearItem],
    missing_items: list[MissingItem],
) -> CompletenessSummary:
    """Compute category coverage strictly from verified extraction items."""
    dimensions: list[DimensionStatus] = []
    settled_count = 0

    for dim in ALL_DIMENSIONS:
        c_cnt = sum(1 for item in confirmed_items if item.category == dim)
        u_cnt = sum(1 for item in unclear_items if item.category == dim)
        m_cnt = sum(1 for item in missing_items if item.category == dim)

        if c_cnt > 0 and u_cnt == 0 and m_cnt == 0:
            status = "Settled"
            settled_count += 1
        elif c_cnt > 0 or u_cnt > 0:
            status = "Needs Clarification"
        else:
            status = "Missing"

        dimensions.append(
            DimensionStatus(
                dimension=dim,
                confirmed_count=c_cnt,
                unclear_count=u_cnt,
                missing_count=m_cnt,
                status=status,
            )
        )

    total = len(ALL_DIMENSIONS)
    percentage = round((settled_count / total) * 100)

    return CompletenessSummary(
        settled_dimensions=settled_count,
        total_dimensions=total,
        percentage=percentage,
        dimensions=dimensions,
    )
