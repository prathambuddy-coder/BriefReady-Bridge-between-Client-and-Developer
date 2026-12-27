import type { ConfirmedItem, UnclearItem } from "../types/api";

export interface TextSegment {
  key: string;
  text: string;
  kind: "plain" | "confirmed" | "unclear";
  itemId: string | null;
}

interface RawRange {
  start: number;
  end: number;
  kind: "confirmed" | "unclear";
  itemId: string;
}

/**
 * Split original request text into ordered, non-overlapping segments for inline highlights.
 * When an Unclear token sits inside a wider Confirmed phrase, Unclear takes visual priority
 * on that overlapping slice so vague words remain clearly flagged.
 */
export function buildHighlightSegments(
  sourceText: string,
  confirmedItems: ConfirmedItem[],
  unclearItems: UnclearItem[]
): TextSegment[] {
  if (!sourceText) return [];

  const ranges: RawRange[] = [];
  for (const item of confirmedItems) {
    if (item.span && item.span.end > item.span.start && item.span.end <= sourceText.length) {
      ranges.push({
        start: item.span.start,
        end: item.span.end,
        kind: "confirmed",
        itemId: item.id,
      });
    }
  }
  for (const item of unclearItems) {
    if (item.span && item.span.end > item.span.start && item.span.end <= sourceText.length) {
      ranges.push({
        start: item.span.start,
        end: item.span.end,
        kind: "unclear",
        itemId: item.id,
      });
    }
  }

  if (ranges.length === 0) {
    return [{ key: "0-plain", text: sourceText, kind: "plain", itemId: null }];
  }

  const boundaries = new Set<number>([0, sourceText.length]);
  for (const r of ranges) {
    boundaries.add(r.start);
    boundaries.add(r.end);
  }
  const sortedPoints = Array.from(boundaries).sort((a, b) => a - b);

  const segments: TextSegment[] = [];
  for (let i = 0; i < sortedPoints.length - 1; i++) {
    const segStart = sortedPoints[i];
    const segEnd = sortedPoints[i + 1];
    if (segEnd <= segStart) continue;

    // Pick highest-priority covering range: unclear overrides confirmed on exact overlap.
    let chosen: RawRange | null = null;
    for (const r of ranges) {
      if (r.start <= segStart && r.end >= segEnd) {
        if (!chosen || (r.kind === "unclear" && chosen.kind !== "unclear")) {
          chosen = r;
        }
      }
    }

    const slice = sourceText.slice(segStart, segEnd);
    const kind = chosen ? chosen.kind : "plain";
    const itemId = chosen ? chosen.itemId : null;

    const prev = segments[segments.length - 1];
    if (prev && prev.kind === kind && prev.itemId === itemId) {
      prev.text += slice;
    } else {
      segments.push({
        key: `${segStart}-${segEnd}-${kind}-${itemId ?? "none"}`,
        text: slice,
        kind,
        itemId,
      });
    }
  }

  return segments;
}
