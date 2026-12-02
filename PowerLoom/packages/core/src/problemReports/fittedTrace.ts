import type { DiagnosticTraceEvent } from "../models/DiagnosticTraceEvent";

// Most of the room goes to the end of a trace, where a run goes wrong; the rest to its start, where it read its task.
const TAIL_SHARE = 2 / 3;

/** The events within `maxBytes` of JSON: the trace's start and end, with a line naming the events left out between. */
export function fittedTrace(events: DiagnosticTraceEvent[], maxBytes: number): { events: DiagnosticTraceEvent[]; leftOut: string[] } {
  const sizes = events.map((event) => Buffer.byteLength(JSON.stringify(event)) + 1);

  if (events.length === 0 || sumOf(sizes) <= maxBytes) {
    return { events, leftOut: [] };
  }

  const tailStart = tailStartOf(sizes, maxBytes * TAIL_SHARE);
  const headEnd = headEndOf(sizes, maxBytes - sumOf(sizes.slice(tailStart)), tailStart);
  const gap = events.slice(headEnd, tailStart);

  return { events: [...events.slice(0, headEnd), ...events.slice(tailStart)], leftOut: [`${gap.length} events (seq ${gap[0].seq}-${gap[gap.length - 1].seq}) for size`] };
}

function tailStartOf(sizes: number[], maxBytes: number): number {
  let start = sizes.length;
  let used = 0;

  while (start > 0 && used + sizes[start - 1] <= maxBytes) {
    start -= 1;
    used += sizes[start];
  }

  return start;
}

function headEndOf(sizes: number[], maxBytes: number, limit: number): number {
  let end = 0;
  let used = 0;

  while (end < limit && used + sizes[end] <= maxBytes) {
    used += sizes[end];
    end += 1;
  }

  return end;
}

function sumOf(numbers: number[]): number {
  return numbers.reduce((sum, value) => sum + value, 0);
}
