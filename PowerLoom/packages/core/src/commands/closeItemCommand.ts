import { z } from "zod";
import type { CloseItemInput } from "../models/CloseItemInput";
import type { Command } from "../models/Command";
import type { ItemStatus } from "../models/ItemStatus";

const answerValue = z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]);

export const closeItemCommand: Command<CloseItemInput, { status: ItemStatus }> = {
  name: "item.close",
  description: "Close a question or finding (answer / dismiss) or a human task (done / cancel) with the person's answer or result, or cancel an open or blocked agent task of any kind (cancel). An item with an answer form (read_ref shows its `form`, with each field's id, kind and options) takes `answers` as {fieldId: value}: a select or buttons field a string from its options, a multiselect a list of options, a switch or checkbox true / false, a text a string, a number a number; a field left out takes its default, a required one must be there, and a form with a buttons field needs one of its options. `comment` is the form's optional free text. An item without a form takes the answer or result as `resolution`. The answer is the user's, as on the item page: propose one, show it, and call with what the user confirmed, with their dismiss or cancel reason.",
  input: z.object({
    itemId: z.string().min(1),
    adoId: z.number().int().positive().nullable(),
    decision: z.enum(["answer", "dismiss", "done", "cancel"]),
    resolution: z.string().trim().transform((text) => text || null).nullable().default(null),
    comment: z.string().trim().transform((text) => text || null).nullable().default(null),
    answers: z.record(z.string(), answerValue).default({}),
    hasAttachment: z.boolean().default(false),
  }),
  async run(context, input) {
    const { comment, ...request } = input;

    return context.powerloom.closeItem({ ...request, resolution: comment ?? input.resolution });
  },
};
