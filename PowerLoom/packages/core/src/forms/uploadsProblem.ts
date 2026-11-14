import type { AttachmentFile } from "../models/AttachmentFile";
import type { CommandContext } from "../models/CommandContext";

/** Why PowerLoom would refuse a form's files, null when it takes them all: it judges them as it would store them, storing
 *  nothing, so a form checks first and a refused file creates nothing. */
export async function uploadsProblem(context: CommandContext, files: AttachmentFile[]): Promise<string | null> {
  if (files.length === 0) {
    return null;
  }

  const checked = await context.powerloom.checkAttachments(files);

  return checked.ok ? null : checked.error;
}
