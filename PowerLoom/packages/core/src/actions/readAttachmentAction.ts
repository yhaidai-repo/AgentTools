import { attachment } from "@powerloom/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { readAttachment } from "../attachments/readAttachment";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { AttachmentOwner } from "../models/AttachmentOwner";
import type { Outcome } from "../models/Outcome";
import type { ReadAttachmentInput } from "../models/ReadAttachmentInput";
import { refInVault } from "../pbiContext/refOwnership";
import { vaultOfTask } from "../results/resultVault";
import { PAGE_CHARS } from "../textPages";
import { pbiIdInput } from "./inputs";

// The text of the uploads (converted on upload), in pages so a long document can't flood the context. A run's tool has
// the owner fixed to its own PBI, or to its task when it has none (user decision 2026-11-06).
export const readAttachmentAction: Action<ReadAttachmentInput, { text: string }> = {
  name: "read_attachment",
  effect: "read",
  description: `Read a file the user uploaded for a PBI or attached to a task (listed in <attachments>; ref_read lists a PBI's as ATT-<n>), as text, ${PAGE_CHARS} characters per call.`,
  input: z.object({
    pbiId: pbiIdInput.optional(),
    taskId: z.string().trim().min(1).optional().describe("The task the file is attached to, for a task without a PBI"),
    id: z.string().describe("Attachment id, e.g. ATT-3"),
    offset: z.number().int().min(0).default(0).describe("Character offset; use the one the previous page gave"),
  }).refine((input) => (input.pbiId === undefined) !== (input.taskId === undefined), "Name the PBI (pbiId) the file was uploaded for, or the task (taskId) it is attached to: one of the two."),
  async run(context, input) {
    const owner = await ownerOf(context, input);

    return owner.ok ? readAttachment(context.db, owner.value, input.id, input.offset) : owner;
  },
};

async function ownerOf(context: ActionContext, { pbiId, taskId }: ReadAttachmentInput): Promise<Outcome<AttachmentOwner>> {
  return pbiId === undefined ? taskOwner(context, taskId!) : pbiOwner(context, pbiId);
}

// A chat reads the files of its own vault's PBIs only (report PR-01a236c5): another vault's PBI answers as a missing one.
// A run's tool has no session vault: its PBI is fixed.
async function pbiOwner({ db, sessionVault }: ActionContext, pbiId: number): Promise<Outcome<AttachmentOwner>> {
  if (sessionVault !== undefined && !(await refInVault(db, { family: "PBI", id: String(pbiId) }, sessionVault))) {
    return { ok: false, error: `No PBI-${pbiId} in vault ${sessionVault}.` };
  }

  return { ok: true, value: { condition: eq(attachment.pbiId, pbiId), name: `PBI-${pbiId}` } };
}

// A chat reads the files of its own vault's tasks only. A run's tool has no session vault: its task is fixed.
async function taskOwner({ db, sessionVault }: ActionContext, taskId: string): Promise<Outcome<AttachmentOwner>> {
  if (sessionVault !== undefined && (await vaultOfTask(db, taskId)) !== sessionVault) {
    return { ok: false, error: `No task ${taskId} in vault ${sessionVault}.` };
  }

  return { ok: true, value: { condition: eq(attachment.itemId, taskId), name: taskId } };
}
