import type { WriterSettlement } from "./models/WriterSettlement";

// A writer's completionProblem, made from its settlement so the refusal and the hold can't disagree: while the settlement says the
// run's own output is missing, write_result may not say complete (the run would end held with "reported complete without ..."), and
// the agent is told which tool to call first, and what it takes when that is not obvious (`guidance`). Only for a settlement that
// depends on the draft alone, not on what the commit or the run's hand-offs add.
export function missingOutputProblem(settlement: WriterSettlement | null, tool: string, guidance = ""): string | null {
  return settlement?.kind === "missing" ? `Call ${tool} first, then write_result.${guidance === "" ? "" : ` ${guidance}`}` : null;
}
