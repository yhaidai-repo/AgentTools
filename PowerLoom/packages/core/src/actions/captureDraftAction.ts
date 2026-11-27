import { z } from "zod";
import type { Action } from "../models/Action";
import type { DraftOutcome } from "../models/DraftOutcome";
import { vaultInput } from "./inputs";

const factsInput = z.array(z.string().trim().min(1));

/** A draft's fields. A chat names the vault besides; a run's draft goes to the run's own docs vault. */
export const captureFields = {
  project: z.string().trim().min(1).describe("The docs vault's project key (a top-level folder with a <key>-index note), e.g. shop"),
  name: z.string().trim().min(1).describe("The note name: kebab-case, starting with the project key, e.g. shop-order-returns-delta"),
  title: z.string().trim().min(1).describe("The draft's title"),
  target: z.string().trim().min(1).describe("Where the facts belong once verified: '[[note]]' or a folder like 'shop/orders'"),
  captured: factsInput.min(1).describe("One fact per bullet; cite symbols, not line numbers; [[note]] links, never .md paths"),
  assumptions: factsInput.default([]).describe("What the draft assumes without having verified it"),
  toFill: factsInput.default([]).describe("What still needs checking"),
};

// For a chat without file access (stage 5, MCPQ-008) the draft is written at once. An agent run's own call is noted
// instead and saved when the run succeeds (agents' stagedVaultCapture).
export const captureDraftAction: Action<{ vault: string; project: string; name: string; title: string; target: string; captured: string[]; assumptions: string[]; toFill: string[] }, DraftOutcome> = {
  name: "vault.capture",
  description: "Save durable facts you verified with the user and the docs vault lacks as an unverified draft in the vault's draft/ folder, for a person to verify and merge. The vault rules (its AGENTS.md) are enforced: name kebab-case starting with the project key, target a [[note]] or a folder, one fact per bullet, [[note]] links instead of .md paths; the same name again adds bullets to that draft. Show the user the draft first and save it after their yes; a rejected draft answers what to fix.",
  input: z.object({ vault: vaultInput, ...captureFields }),
  async run(context, input) {
    const captured = await context.powerloom.captureDraft(input.vault, { ...input, source: `session finding: powerloom ${context.actor}` });

    if (captured.ok && !captured.value.ok) {
      return { ok: false, error: `Not saved, fix and retry: ${captured.value.errors.join(" ")}` };
    }

    return captured;
  },
};
