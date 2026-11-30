import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";
import type { RecordWorkContext } from "@powerloom/vault";
import { recordContextFields, recordContextInput } from "./recordContext";

// The person who settles a record in a chat, as the record's Decision line names them.
const DECIDED_BY = "the user in a chat";

// A run's call (a granted user action's) is the agent's own decision: the line names the agent and its run.
function decidedByOf({ actor, run }: ActionContext): string {
  return run ? `${actor} (RUN-${run.runId})` : DECIDED_BY;
}

// The chat's close of a register record (stage 5, MCPQ-008): written at once. The vault review closes through the same tool,
// with the vault's evidence, held until its run succeeds (its run form, vaultReview/stagedRecordClosing).
export const closeRegisterRecordAction: Action<{ vault: string; path: string; id: string; status: "fixed" | "resolved" | "duplicate" | "retired"; duplicateOf: { path: string; id: string } | null; decision: string; context?: RecordWorkContext }, { path: string; id: string; status: string }> = {
  name: "register.close",
  effect: "destructive",
  description: "Close an open register record (KI, OQ, WWW or FACT) the user settled: fixed (known issues only), resolved (answered, decided or fixed), duplicate (name the record it repeats) or retired (facts only: the claim no longer holds or no longer matters; a fact is closed this way and nothing else). Written as the vault rules say: [RESOLVED] in the heading, the status, Updated and a Decision line (WWW: Status resolved and the decision in Resolution). Heading links to it in other notes are pointed at the register by the next vault review. Confirm with the user first, naming the record and the decision.",
  input: z.object({
    context: recordContextInput,
    vault: vaultInput,
    path: z.string().trim().min(1).describe("The register note, relative to the vault root, as vault_registers shows it (www-log.md, shop/shop-known-issues.md, shop/shop-facts.md)"),
    id: z.string().trim().min(1).describe("The record id, e.g. KI-008, OQ-003, WWW-005, FACT-012"),
    status: z.enum(["fixed", "resolved", "duplicate", "retired"]).describe("fixed (known issues only), resolved, duplicate (needs duplicateOf) or retired (facts only)"),
    duplicateOf: z.object({ path: z.string().trim().min(1), id: z.string().trim().min(1) }).nullable().default(null).describe("Duplicate only: the record it repeats (register path and id)"),
    decision: z.string().trim().min(1).describe("One line written into the record: what settled it, with the dates, PBIs or commits"),
  }),
  async run(context, input) {
    const { vault, ...closing } = input;

    return mapOutcome(await context.powerloom.closeRegisterRecord(vault, { ...closing, ...recordContextFields(context, input.context), decidedBy: decidedByOf(context) }), (closed) => closed);
  },
};
