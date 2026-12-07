import { z } from "zod";
import type { Action } from "../models/Action";
import { noHeadingLinesInput, oneLineInput, vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";
import type { RegisterRecordInput } from "../models/RegisterRecordInput";
import { DEFAULT_RECHECK_DAYS, MAX_RECHECK_DAYS } from "../factPeriod";
import { recordContextFields, recordContextInput } from "./recordContext";

// record_finding for a chat (stage 5, MCPQ-008): the user is here to say yes, so the record goes into the register at once.
export const addRegisterRecordAction: Action<Omit<RegisterRecordInput, "text"> & { text?: string; vault: string }, { id: string }> = {
  name: "register.add",
  description: "Record something only a person can settle in a project's register: an open question (business rule, missing spec, docs vs code), a known issue (a likely defect) or a fact (a short claim proven right), in the vault rules' format. Check vault_registers first so it isn't recorded twice. Show the user the record (title, text, defaults, options; for a fact the claim, where it was checked and the re-check period) and add it after their yes. If the record isn't clearly about one project, ask the user which project and register it goes to before writing. Without the user's yes in this conversation, propose a fact with fact_propose instead. A question or issue of one feature may go into its feature note: give note and its own prefix.",
  input: z.object({
    context: recordContextInput,
    vault: vaultInput,
    project: z.string().trim().min(1).describe("The project key, e.g. shop"),
    kind: z.enum(["questions", "issues", "facts"]).describe("questions: an open question (OQ); issues: a known issue (KI); facts: a fact (FACT), a short claim proven right"),
    title: oneLineInput.describe("A question for questions, a short defect name for issues, the claim for facts (one short line)"),
    text: noHeadingLinesInput.optional().describe("1-3 lines: what and why it matters, with the symbols involved. Required for questions and issues; facts have none"),
    default: z.array(oneLineInput).default([]).describe("Questions: what holds until it is answered; issues: the workaround"),
    options: z.array(oneLineInput).default([]).describe("Questions: the possible answers"),
    checkedIn: oneLineInput.optional().describe("Facts: where the claim was checked, a file, symbol or note"),
    recheckDays: z.number().int().min(1).max(MAX_RECHECK_DAYS).optional().describe(`Facts: days until the claim is re-checked; the vault's period (${DEFAULT_RECHECK_DAYS} days unless set) when left out`),
    note: oneLineInput.optional().describe("Questions or issues of one feature: the existing feature note that takes the record, e.g. shop/orders/orders-questions.md; left out: the project's register"),
    prefix: z.string().regex(/^[A-Z]{2,8}$/, "2-8 capital letters").optional().describe("With note: the feature's own id prefix, e.g. FTQ; never KI, OQ, WWW, FACT, CASE, RV or GR"),
  }),
  async run(context, input) {
    const { vault, text, ...record } = input;

    return mapOutcome(await context.powerloom.addRegisterRecord(vault, { ...record, text: text ?? "", ...recordContextFields(context, input.context) }), (id) => ({ id }));
  },
};
