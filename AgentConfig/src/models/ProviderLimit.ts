/** A provider whose usage limit is reached: its agents start no run before `until` (ISO time). */
export interface ProviderLimit {
  until: string;
  /** What the held tasks and the stopped run show, e.g. "ChatGPT subscription limit reached, resets at 2026-11-10 15:00 UTC". */
  reason: string;
  /** The account the hold is on, as a person names it: "ChatGPT subscription", or "OpenAI API" when an API key is used. Missing in a hold made before it was kept. */
  account?: string;
}
