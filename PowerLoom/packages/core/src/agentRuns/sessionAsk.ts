const MAX_ASK_CHARS = 300;

/** What a sub-agent was asked: the prompt of the Agent call that started it, cut for the run page; null when the call carried none. */
export function sessionAskOf(callPayload: Record<string, unknown>): string | null {
  const prompt = (callPayload.input as { prompt?: unknown } | undefined)?.prompt;

  if (typeof prompt !== "string" || prompt.trim() === "") {
    return null;
  }

  const ask = prompt.trim();

  return ask.length > MAX_ASK_CHARS ? `${ask.slice(0, MAX_ASK_CHARS)}…` : ask;
}
