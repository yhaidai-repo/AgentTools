import { z } from "zod";
import type { Action } from "../models/Action";
import type { RefReadResult } from "../models/RefReadResult";
import { refFile } from "../pbiContext/refFiles";
import { readRef } from "../pbiContext/readRef";
import { refScopeOf } from "../vaultAccess/callerVaults";

// One tool, ref_read, for agents and chats alike (user decisions 2026-10-13, plan AB): one reference scheme, read the
// same way everywhere.
export const readRefAction: Action<{ ref: string }, RefReadResult> = {
  name: "ref.read",
  effect: "read",
  description: "Read any PowerLoom reference in full. PBI-<id>: a PBI's full context as the agents get it (ADO fields, note, the user's notes, parent, links, attachments, questions with answers, and every related reference); PBI-<id>:refinement, :plan, :build (the latest implementation: branch, commits, verification, hand-over), :design or :estimate (the latest from any agent). TASK-<id> (or the bare item id, e.g. DT-123-001, Q-123-001, F-12): a task or other item with its action, PBI, parent, status, priority, body, resolution, attachments and the RUN refs of its results; TASK-<id>:plan or :build: the latest plan or build of the task's work (a task of a PBI answers with the PBI's, any other with its root task's). RUN-<n>: a run with its agent, task and outcome and the result it wrote (RESULT-<n> still reads an older result by its own id). FX-<n>: a flow execution with its flow, target and steps. ATT-<n>: an upload's text. FACT-<n> (or <project>/FACT-<n>, since ids are per project): a fact of a project's facts register in the docs vault, a short claim proven right, with its status (Current, Stale or Retired), where it was checked and when it is re-checked. CASE-<n> (or <repo>/CASE-<n>, since ids are per repo; the repo is its test-case folder or catalogue name): a saved test case of the docs vault's test-cases notes, with its status (Draft, Active or Retired), last result and version. DRAFT-<n>: a vault draft. TC-<id>: an Azure DevOps test case. The answer names the file or folder the reference is in the backlog tree (PBI, TASK, RUN, FX and ATT), `<vault>/<path>` in the backlog vault.",
  input: z.object({ ref: z.string().trim().min(1).describe("The reference as listed, e.g. PBI-123, PBI-123:plan, TASK-DT-123-001 or RUN-45") }),
  async run(context, input) {
    const read = await readRef(context.db, context.backlogMount, input.ref, await refScopeOf(context));

    return read.ok ? { ok: true, value: { ref: input.ref, file: await refFile(context.db, context.backlogMount, input.ref), text: read.value } } : read;
  },
};
