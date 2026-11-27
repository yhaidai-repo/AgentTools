import { z } from "zod";
import type { Action } from "../models/Action";
import type { FactProposalInput } from "../models/FactProposalInput";
import type { ProposedFact } from "../models/ProposedFact";
import { DEFAULT_RECHECK_DAYS, MAX_RECHECK_DAYS } from "../factPeriod";
import { FACT_KIND_DESCRIPTION, FACT_PROPOSAL_KINDS } from "../factProposalKinds";
import { oneLineInput, vaultInput } from "./inputs";
import { recordContextFields, recordContextInput } from "./recordContext";

// What the proposal tools tell their callers; `check` names the way this caller lists a project's facts (a chat has
// vault_registers; an agent has read_doc, and vault_registers where a writer's grant gives it).
export function factProposalHelp(check: string): string {
  return `A fact is a short claim proven right, in your own words; the user confirms it, so it is only a proposal until then. Propose one only for something you proved (read in the code, run, or found in a vault note), never a guess or a task. A defect, bug or risk you found is not a fact: propose it with kind known-issue (or an unresolved decision with kind open-question), so the user is offered the right register. Check ${check} first so it isn't proposed twice.`;
}

// fact_propose: an agent or a chat proposes a fact; the user gets a question with Accept and Reject buttons, and the fact is
// written with the next FACT-nnn only after Accept (user decision 2026-11-13). Nothing is written by this call.
export const proposeFactAction: Action<FactProposalInput & { vault: string }, ProposedFact> = {
  name: "fact.propose",
  description: `Propose a fact for a project: ${factProposalHelp("vault_registers (kind facts)")} PowerLoom asks the user (a question with the buttons Add as fact, Add as known issue, Add as open question and Reject, answered on its page or with item_close); the register they pick records it as FACT-, KI- or OQ-nnn, Reject writes nothing. Answers with the question's id.`,
  input: z.object({
    context: recordContextInput,
    vault: vaultInput,
    project: z.string().trim().min(1).describe("The project key, e.g. shop"),
    claim: oneLineInput.describe("The claim: one short line a reader can trust, e.g. Orders are archived after 30 days"),
    checkedIn: oneLineInput.optional().describe("Where it was checked: a file, symbol or note, e.g. OrderArchiver.Run"),
    kind: z.enum(FACT_PROPOSAL_KINDS).optional().describe(FACT_KIND_DESCRIPTION),
    recheckDays: z.number().int().min(1).max(MAX_RECHECK_DAYS).optional().describe(`Days until the claim is re-checked; shorter for something that changes often, longer for something stable. The vault's period (${DEFAULT_RECHECK_DAYS} days unless set) when left out`),
  }),
  async run(context, input) {
    const { vault, ...proposal } = input;

    return context.powerloom.proposeFact(vault, { ...proposal, ...recordContextFields(context, input.context) });
  },
};
