import { z } from "zod";
import type { StagedCall } from "../models/StagedCall";
import type { RecordClosingCall } from "./models/RecordClosingCall";
import type { ReviewLimits } from "./models/ReviewLimits";
import type { VaultReviewDraft } from "./models/VaultReviewDraft";
import type { ReviewScope } from "./ReviewScope";
import { stageRecordDecision } from "./vaultReviewRecordTools";

// Shorter quotes match by chance (an id, a status word).
const MIN_QUOTE_LENGTH = 12;

const recordRefInput = z.object({ path: z.string().min(1), id: z.string().min(1) });
const evidenceInput = z.object({
  path: z.string().min(1).describe("A note of the same vault, relative to its root"),
  quote: z.string().min(MIN_QUOTE_LENGTH).describe("The note's exact words that show the record is settled"),
});

// The vault review's call of register_close (the one tool for closing a record, one name for chats and agents): a record
// is closed only on evidence the vault itself holds, so the call takes the quotes the chat's call doesn't, and the close
// is checked and noted in the run's draft; the register changes when the run succeeds (user decision 2026-10-06).
export function stagedRecordClosing(scope: ReviewScope, draft: VaultReviewDraft, limits: ReviewLimits): StagedCall<RecordClosingCall> {
  return {
    description: [
      "Close an open record the vault already settles: fixed (known issues: a note records the fix), resolved (a note records the answer, decision or fix; WWW: its resolution is recorded), or duplicate (another record holds the same issue or question).",
      "Evidence is vault content only: quote the notes' exact words; code, PBIs you can't see in the vault and your own reasoning don't count.",
      "Held until the run succeeds, then written as the vault rules say: KI/OQ get [RESOLVED] in the heading, the status, Updated and a Decision line; WWW gets Status: resolved and the decision in Resolution.",
    ].join(" "),
    input: z.object({
      vault: z.string().min(1).describe("Vault folder name, one of the run's vaults"),
      path: z.string().min(1).describe("The register note, relative to the vault root, as vault_registers shows it"),
      id: z.string().min(1).describe("The record id, e.g. KI-008, OQ-003, WWW-005"),
      status: z.enum(["fixed", "resolved", "duplicate"]),
      duplicateOf: recordRefInput.nullable().default(null).describe("Duplicate only: the record it repeats (register path and id)"),
      decision: z.string().min(1).describe("One line written into the record: what settled it, with the dates, PBIs or commits the evidence names"),
      evidence: z.array(evidenceInput).min(1),
    }),
    note: async (call) => {
      const { vault, path, id, status, duplicateOf, decision, evidence } = call;
      const noted = await stageRecordDecision(scope, draft, limits, { vault, path, recordId: id, action: "close", reasons: decision, closing: { status, duplicateOf, evidence } });

      return noted.isError ? { ok: false, error: noted.text } : { ok: true, value: { text: noted.text } };
    },
  };
}
