import type { ProblemDiagnostics } from "../models/ProblemDiagnostics";
import type { ReportProblemInput } from "../models/ReportProblemInput";

// Kinds whose author needs to see what was done; a question or an idea is understood from its text.
const NEEDS_EVIDENCE: ReadonlySet<string> = new Set(["bug", "agent-misbehaviour"]);

/** What the preview tells the agent when a bug report carries no run or task: who to ask, and that sending isn't blocked. */
export function evidenceHint(input: Pick<ReportProblemInput, "kind" | "vault" | "runIds" | "taskIds">, diagnostics: ProblemDiagnostics): string | null {
  if (!NEEDS_EVIDENCE.has(input.kind) || diagnostics.runs.length > 0 || diagnostics.tasks.length > 0) {
    return null;
  }

  const why = input.runIds.length + input.taskIds.length > 0 ? `none of the runs and tasks it names is in vault ${input.vault} (see notFound)` : "it names no run or task";

  return `For you, the agent, not part of the mail: ${why}, so it carries no trace, tool calls or logs of what went wrong. If this chat shows the runs (RUN-<n>) or tasks it is about, or the user can name them, call problem_report again with runIds or taskIds and show that mail instead. It can also be sent as it is.`;
}
