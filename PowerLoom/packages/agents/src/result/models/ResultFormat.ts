import type { ResultDraft } from "./ResultDraft";

// A fixed form a grant puts on write_result: what its data must look like, and the body and details written from it.
export interface ResultFormat {
  /** Why the call's data is not the form (empty when it fits); a call that fails is refused and the agent calls again. */
  problems(status: "complete" | "partial" | "blocked", data: Record<string, unknown> | undefined): string[];
  /** The stored body and details, made from the data by code: the agent's own text is not stored beside it. Null for a call with no data. */
  shape(data: Record<string, unknown> | undefined): { body: string; details: string } | null;
  /** A result that does not hold the form (partial, blocked, or made by a limit stop from the model's last words) as it is stored: the agent's free text as quoted data under a fixed first line. */
  contain(draft: ResultDraft): ResultDraft;
}
