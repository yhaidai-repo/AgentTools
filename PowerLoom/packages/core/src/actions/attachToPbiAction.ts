import { z } from "zod";
import type { Action } from "../models/Action";
import { readHostFile } from "../readHostFile";
import { pbiIdInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";

// The PBI page's attachment upload for a chat: a file on the PC, named by its path, read through the container's
// mounts (the vaults root, the repos), so a chat attaches what the user points at without uploading bytes. Secrets
// (a secrets repo, .env files, keys) are refused, and a file over the backend's limit is refused before it is read.
export const attachToPbiAction: Action<{ adoId: number; path: string; itemId: string | null }, { refs: string[] }> = {
  name: "pbi.attach",
  description: "Attach a file to a PBI by its path on this PC (under the vaults folder or the repos folder, at most 20 MB; anything else, and secrets such as .env files or keys, is refused): PowerLoom stores it and reads its text for the agents. Optionally as the answer to one of the PBI's items. Ask the user for the file's path; never guess it.",
  input: z.object({
    adoId: pbiIdInput,
    path: z.string().trim().min(1).describe("The file's path on the PC, e.g. D:/Claude/work/specs/export.pdf"),
    itemId: z.string().trim().min(1).nullable().default(null).describe("The item this file answers (e.g. Q-38519-002); null for the PBI"),
  }),
  async run(context, input) {
    const file = await readHostFile(input.path, context.hostFolders ?? []);

    if (!file.ok) {
      return file;
    }

    const stored = await context.powerloom.attachToPbi(input.adoId, [file.value], { itemId: input.itemId, sourceUrl: null });

    return mapOutcome(stored, (refs) => ({ refs }));
  },
};
