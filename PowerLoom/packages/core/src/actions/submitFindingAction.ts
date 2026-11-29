import { z } from "zod";
import type { Action } from "../models/Action";
import type { SubmitFindingRequest } from "../models/SubmitFindingRequest";
import { recordContextFields, recordContextInput } from "./recordContext";

// The user's yes on a finding (the vault rules' "ask the user first"): PowerLoom adds the record to the project's
// register and closes the finding with the record's id.
export const submitFindingAction: Action<SubmitFindingRequest, { itemId: string; register: string }> = {
  name: "finding.submit",
  description: "Submit a finding to the vault as an open question or a known issue of a project (its vault folder name), with the final title and text, its impact, suggested action and evidence (references or links), the default (bullets) and, for a question, the options. PowerLoom writes the register record and closes the finding with its id. Show the user the final title, text, impact, suggested action, evidence, default and options first, as the finding form does, and call after their yes. If the record isn't clearly about one project, ask the user which project and register it goes to before writing.",
  input: z.object({
    context: recordContextInput,
    itemId: z.string().min(1).describe("The finding's id, as the item list shows it"),
    adoId: z.number().int().positive().nullable().describe("The finding's PBI; null for a task without one"),
    type: z.enum(["question", "issue"]).describe("question (an open question) or issue (a known issue)"),
    project: z.string().trim().min(1).describe("The project's vault folder name"),
    title: z.string().trim().transform((text) => text || null).nullable().default(null).describe("The final title"),
    text: z.string().trim().transform((text) => text || null).nullable().default(null).describe("The final text"),
    impact: z.string().trim().transform((text) => text || null).nullable().default(null).describe("The impact"),
    action: z.string().trim().transform((text) => text || null).nullable().default(null).describe("The suggested action"),
    evidence: z.array(z.string()).default([]).describe("References or links that back the finding"),
    default: z.array(z.string()).default([]).describe("The default, as bullets"),
    options: z.array(z.string()).default([]).describe("The options of a question"),
  }),
  async run(context, input) {
    const started = await context.powerloom.startFindingSubmit({ ...input, ...recordContextFields(context, input.context) });

    if (!started.ok) {
      return started;
    }

    await context.powerloom.addRecord(input.type === "issue" ? "known-issue" : "open-question", input.itemId);

    return { ok: true, value: { itemId: input.itemId, register: `${input.project}-${input.type === "issue" ? "known-issues" : "open-questions"}` } };
  },
};
