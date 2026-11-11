import type { RefSegment } from "@/models/RefSegment";

const EXECUTION_ID = /\bFX-\d+\b/g;

// "FX-1 was started over as FX-2" -> text and ids in order, so a refusal or a provenance line can link the executions it names.
export function splitExecutionRefs(text: string): RefSegment[] {
  const segments: RefSegment[] = [];
  let from = 0;

  for (const match of text.matchAll(EXECUTION_ID)) {
    pushText(segments, text.slice(from, match.index));
    segments.push({ text: match[0], executionId: match[0] });
    from = match.index + match[0].length;
  }

  pushText(segments, text.slice(from));

  return segments;
}

function pushText(segments: RefSegment[], text: string) {
  if (text !== "") {
    segments.push({ text, executionId: null });
  }
}
