import { DEFAULT_RECHECK_DAYS, FACT_KIND_DESCRIPTION, FACT_PROPOSAL_KINDS, MAX_RECHECK_DAYS, factProposalHelp } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import { defineTool, type ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import { postFactProposal } from "./postFactProposal";

type ItemRow = typeof localItem.$inferSelect;

export const PROPOSE_FACT_TOOL = "fact_propose";

const INPUT = {
  project: z.string().trim().min(1).describe("The project key, the vault folder of the project, e.g. shop"),
  claim: z.string().trim().min(1).refine((value) => !/[\r\n]/.test(value), "one line, no line breaks").describe("The claim: one short line a reader can trust, e.g. Orders are archived after 30 days"),
  checked_in: z.string().trim().min(1).refine((value) => !/[\r\n]/.test(value), "one line, no line breaks").optional().describe("Where you checked it: a file, symbol or note, e.g. OrderArchiver.Run"),
  kind: z.enum(FACT_PROPOSAL_KINDS).optional().describe(FACT_KIND_DESCRIPTION),
  recheck_days: z.number().int().min(1).max(MAX_RECHECK_DAYS).optional().describe(`Days until the claim is re-checked; shorter for something that changes often, longer for something stable. The vault's period (${DEFAULT_RECHECK_DAYS} days unless set) when left out`),
};

// fact_propose: every agent may propose a fact, never write one (user decision 2026-11-13). The user gets a question with a button
// per register (fact, known issue, open question) and Reject; the record is written only after a register button. The call answers with the question's id.
export function createProposeFactTool(powerloomUrl: string, task: ItemRow, runId: number): ToolDefinition<any> {
  return defineTool({
    name: PROPOSE_FACT_TOOL,
    annotations: { readOnly: false },
    description: `Propose a fact for a project's facts register. ${factProposalHelp("the project's facts register with read_doc (<key>/<key>-facts.md; vault_registers where you have it)")} The user is asked and nothing is written until they pick a register; a proposal still waiting is not asked twice. Answers with the question's id.`,
    input: INPUT,
    handler: async (input) => {
      const context = { ...(task.pbiId === null ? {} : { pbiId: task.pbiId }), taskId: task.id };
      const proposed = await postFactProposal(powerloomUrl, task.vault, { project: input.project, claim: input.claim, checkedIn: input.checked_in, recheckDays: input.recheck_days, kind: input.kind, context, runId });

      if (!proposed.ok) {
        return { text: `Not proposed: ${proposed.error}`, isError: true };
      }

      return { text: proposed.value.existing ? `Already proposed, waiting for the user: ${proposed.value.itemId}.` : `Proposed as ${proposed.value.itemId} for the user to decide: fact, known issue, open question or reject. Nothing is recorded until they choose.` };
    },
    replayOnResume: true,
  });
}
