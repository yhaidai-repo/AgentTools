import type { AttachmentFile } from "../models/AttachmentFile";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";

// Uploads for a task that is still to do: kept on the task, and on its PBI when it has one. The refs of the stored files;
// no files, nothing to store.
export function uploadTaskFiles(context: ActionContext, itemId: string, files: AttachmentFile[]): Promise<Outcome<string[]>> {
  if (files.length === 0) {
    return Promise.resolve({ ok: true, value: [] });
  }

  return context.powerloom.attachToTask(itemId, files);
}
