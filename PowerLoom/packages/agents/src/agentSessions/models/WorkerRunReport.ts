import type { RunOutcome } from "@agenttools/usage";
import type { ResultDraft } from "../../result/models/ResultDraft";

export type WorkerRunReport =
  | { started: false; reason: string }
  | { started: true; runId: number; outcome: RunOutcome; error: string | null; costUsd: number; reply: ResultDraft | null; conversationId: string | null };
