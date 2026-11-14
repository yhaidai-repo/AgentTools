import { z } from "zod";
import type { Command } from "../models/Command";
import type { NewWwwRecord } from "../models/NewWwwRecord";
import { recordContextFields, recordContextInput } from "./recordContext";

const optionalText = z.string().trim().min(1).nullable().default(null);

export const createWwwRecordCommand: Command<NewWwwRecord, { id: number }> = {
  name: "www.create",
  description: "Log a What-went-wrong record in a vault's www-log.md (the www-record skill's format). Fault is Human or Agent only. Fill it from what the user said: ask what was planned, what happened, whose fault and the root cause when unclear; never invent them, and show the record before calling.",
  input: z.object({
    context: recordContextInput,
    vault: z.string().regex(/^\w[\w .-]*$/, "a vault folder name under the vaults root").describe("The vault whose www-log.md gets the record, e.g. work-projects"),
    source: z.string().trim().min(1).describe("Where the record comes from, e.g. a chat"),
    title: z.string().trim().min(1).max(120).describe("The record's title"),
    kind: z.enum(["complaint", "notice"]).describe("complaint (the user complains) or notice (something to note)"),
    project: z.string().trim().min(1).describe("The project key, e.g. shop"),
    planned: z.string().trim().min(1).describe("What was planned"),
    happened: z.string().trim().min(1).describe("What happened instead"),
    fault: z.enum(["Human", "Agent"]).describe("Whose fault it was: Human or Agent"),
    rootCause: optionalText.describe("The root cause, when known"),
    resolution: optionalText.describe("How it was resolved, when it was"),
    preventiveAction: optionalText.describe("What prevents it next time"),
    assumptions: optionalText.describe("What was assumed, when anything was"),
  }),
  async run(context, input) {
    const created = await context.powerloom.createWwwRecord({ ...input, ...recordContextFields(context, input.context) });

    return created.ok ? { ok: true, value: { id: created.value } } : created;
  },
};
