const SUMMARY_CHARS = 160;

/** A tool's description as the Tools tab and a run's prompt list it: its first sentence, cut at 160 characters. */
export function toolSummaryOf(description: string): string {
  const sentence = description.split(/(?<=[.!?])\s/)[0]?.trim() ?? "";

  return sentence.length > SUMMARY_CHARS ? `${sentence.slice(0, SUMMARY_CHARS - 1)}…` : sentence;
}
