import { z } from "zod";
import { readPbiOverview } from "../bugs/pbiOverview";
import type { Action } from "../models/Action";
import type { PbiOverview } from "../models/PbiOverview";
import { parsePbiReference } from "../pbiAdmin";

export const getPbiAction: Action<{ link: string }, PbiOverview> = {
  name: "pbi.get",
  effect: "read",
  description: "Read a PBI by its Azure DevOps or PowerLoom link, #id or id: fields, ADO state, pipeline status, work branch (pbi_saveBranch sets it) and branch type (pbi_update), parent, child items, bug record, repos, skills and note path. The work branch is null until the first planning or implementation run, and a child item works on the branch of the top of its parents unless it has one of its own (pbi_saveBranch); a null branch type means bugfix for a Bug and feature otherwise.",
  input: z.object({ link: z.string().trim().min(1).describe("The PBI's Azure DevOps or PowerLoom link, #id or id, e.g. 38519") }),
  async run(context, input) {
    const adoId = parsePbiReference(input.link);

    if (adoId === null) {
      return { ok: false, error: `Not a PBI link or id: ${input.link}` };
    }

    const overview = await readPbiOverview(context.db, adoId);

    return overview ? { ok: true, value: overview } : { ok: false, error: `PBI-${adoId} isn't in PowerLoom.` };
  },
};
