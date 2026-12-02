import type { SessionAsk } from "../models/SessionAsk";

const MAX_ASK_CHARS = 300;
const MAX_FULL_ASK_CHARS = 20_000;
const MARKUP_TAG = /<\/?[A-Za-z][\w:.-]*(?:\s[^<>]*)?\/?>/g;

/** What a sub-agent was asked, from the prompt of the Agent call that started it: a short readable text for the run page and the prompt itself, cut at a limit; null when the call carried none. */
export function sessionAskOf(callPayload: Record<string, unknown>): SessionAsk | null {
  return sessionAskOfPrompt((callPayload.input as { prompt?: unknown } | undefined)?.prompt);
}

/** The same from the prompt itself, when the session's start carries it (a Codex sub-agent has no Agent call in the trace). */
export function sessionAskOfPrompt(prompt: unknown): SessionAsk | null {
  if (typeof prompt !== "string" || prompt.trim() === "") {
    return null;
  }

  return { readable: cutAtWord(readableText(prompt), MAX_ASK_CHARS), full: cutAt(prompt.trim(), MAX_FULL_ASK_CHARS) };
}

// The prompt without its XML-like tags (their content stays) and with its whitespace collapsed.
function readableText(prompt: string): string {
  return prompt.replace(MARKUP_TAG, " ").replace(/\s+/g, " ").trim();
}

function cutAt(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

// The short text ends at a whole word, so it never stops mid-token.
function cutAtWord(text: string, limit: number): string {
  if (text.length <= limit) {
    return text;
  }

  const lastSpace = text.slice(0, limit + 1).lastIndexOf(" ");

  return `${text.slice(0, lastSpace > 0 ? lastSpace : limit).trimEnd()}…`;
}
