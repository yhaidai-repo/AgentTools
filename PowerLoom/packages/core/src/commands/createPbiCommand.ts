import { z } from "zod";
import type { Command } from "../models/Command";
import type { CreatePbiInput } from "../models/CreatePbiInput";

const PBI_TYPES = ["Product Backlog Item", "Bug", "Task"] as const;

export const createPbiCommand: Command<CreatePbiInput, { adoId: number }> = {
  name: "pbi.create",
  description: "Create a PBI in PowerLoom itself (no Azure DevOps counterpart): title, type, priority, description and acceptance criteria in Markdown. With parentId it is a child item of that PBI, in the parent's vault (vault may then be left out). Prepare it for refinement afterwards. Ask the user for the title, description and acceptance criteria when missing, confirm the type and priority, and show the PBI before calling.",
  input: z.object({
    vault: z.string().min(1).optional().describe("The vault of the new PBI; left out when parentId is given (the parent's vault is used)"),
    title: z.string().trim().min(1).max(255).describe("The PBI's title"),
    type: z.enum(PBI_TYPES).default("Product Backlog Item").describe("The work item type (default Product Backlog Item)"),
    priority: z.number().int().min(1).max(5).default(2).describe("Priority, 1 to 5 (default 2)"),
    descriptionMd: z.string().trim().transform((text) => text || null).nullable().default(null).describe("The description, in Markdown"),
    acceptanceCriteriaMd: z.string().trim().transform((text) => text || null).nullable().default(null).describe("The acceptance criteria, in Markdown"),
    parentId: z.number().int().positive().nullable().default(null).describe("The parent PBI's id, to create a child item of it"),
  }),
  async run(context, input) {
    return context.powerloom.createPbi(input, context.actor);
  },
};
