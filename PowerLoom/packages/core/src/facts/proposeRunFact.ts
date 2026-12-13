import type { ActionAgentRun } from "../models/ActionAgentRun";
import type { ActionContext } from "../models/ActionContext";
import type { FactProposalInput } from "../models/FactProposalInput";
import type { Outcome } from "../models/Outcome";
import type { ProposedFact } from "../models/ProposedFact";

// A run's proposal goes to its task's vault, with the task, its PBI and the run, so the question says where it came
// from. A claim that says the same as one still waiting for the user answers with that question.
export async function proposeRunFact(context: ActionContext, run: ActionAgentRun, proposal: FactProposalInput): Promise<Outcome<ProposedFact & { text: string }>> {
  const { task } = run;
  const from = { ...(task.pbiId === null ? {} : { pbiId: task.pbiId }), taskId: task.id };
  const proposed = await context.powerloom.proposeFact(task.vault, { ...proposal, context: from, runId: run.runId });

  return proposed.ok ? { ok: true, value: { ...proposed.value, text: answerOf(proposed.value) } } : { ok: false, error: `Not proposed: ${proposed.error}` };
}

function answerOf({ itemId, existing }: ProposedFact): string {
  return existing ? `A matching proposal is already waiting for the user: ${itemId}. Cite it; propose again only for a claim it doesn't cover.` : `Proposed as ${itemId} for the user to decide: fact, known issue, open question or reject. Nothing is recorded until they choose.`;
}
