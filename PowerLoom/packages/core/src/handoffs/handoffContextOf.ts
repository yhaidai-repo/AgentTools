// The hand-off package a question or human task keeps apart from its body (`data.handoffContext`), written by the renderer
// in renderHandoff.ts; null for an item without one (made without a hand-off, or before the package moved out of the body).
export const HANDOFF_CONTEXT_KEY = "handoffContext";

export function handoffContextOf(data: unknown): string | null {
  const text = (data as Record<string, unknown> | null | undefined)?.[HANDOFF_CONTEXT_KEY];

  return typeof text === "string" && text.trim().length > 0 ? text : null;
}
