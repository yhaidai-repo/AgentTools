import { flowMarkersOf, isRecommendableSkill, listSkillsAction, requirePbiId } from "@powerloom/core";
import { localItem, workItem } from "@powerloom/db";
import { listSkills, type ToolDefinition } from "@agenttools/runtime";
import { eq } from "drizzle-orm";
import { documentedRepos } from "../docsRepos";
import { withEstimateFirst } from "../estimate/withEstimateFirst";
import type { ReadLog } from "../evidence/ReadLog";
import type { TaskContext } from "../models/TaskContext";
import { buildPbiMessage } from "../refinement/pbiMessage";
import { approvalOfTask } from "../questions/autoAnswer";
import { withPagesRead } from "../relevantPages";
import { confluencePagesReadInRun, docsReadInRun } from "../stage";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { SharedRunState } from "../toolset/models/SharedRunState";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import { idsOf } from "../taskCreation/commitCreatedTasks";
import { refinementOutputs } from "./commitBetterRefinement";
import type { BetterRefinementDraft } from "./models/BetterRefinementDraft";
import { missingOutputProblem } from "../toolset/missingOutputProblem";
import { createRefinementTool, REFINEMENT_TOOL } from "./refinementTool";

type ItemRow = typeof localItem.$inferSelect;

export const WRITE_REFINEMENT_INTEGRATION = "writeRefinement";

// Refinement's tools as a granted writer (stage 2b, 2026-10-23): write_refinement with the skills it may
// recommend; the first message carries the PBI as the refinement agents read it. Refinement must estimate when its
// Config grants it (user decision 2026-10-18): write_refinement refuses until record_estimate was called.
export class RefinementWriter implements RunWriter {
  readonly integration = WRITE_REFINEMENT_INTEGRATION;
  readonly savesWithTasks = true;
  readonly actions = [listSkillsAction];
  commitDraft(): unknown { return this.draft; }

  private readonly draft: BetterRefinementDraft = { refinement: null, captures: [], pages: [] };
  private recommendable: string[] | null = null;

  constructor(private readonly context: TaskContext) {}

  tools(log: ReadLog, shared: SharedRunState): ToolDefinition<any>[] {
    if (this.recommendable === null) {
      throw new Error("the refinement writer lists the skills with its first-message blocks before its tools");
    }

    return [withEstimateFirst(createRefinementTool(this.draft, log, this.recommendable, shared.tasks), shared.estimate)];
  }

  async contextBlocks(task: ItemRow): Promise<string[]> {
    const { deps } = this.context;
    const [row] = await deps.db.select().from(workItem).where(eq(workItem.adoId, requirePbiId(task)));

    this.recommendable = (await listSkills(await deps.skillFolders())).skills.map((skill) => skill.name).filter(isRecommendableSkill);

    return row ? [await buildPbiMessage(deps.db, deps.vaultRoot, row)] : [];
  }

  async commit(target: WriterTarget): Promise<string[]> {
    if (!this.draft.refinement) {
      return refinementMissingOutputs(target);
    }

    const { deps } = target;
    const pages = withPagesRead(this.draft.pages, await confluencePagesReadInRun(deps, target.runId), "Read by the refinement agent while refining.");
    const extra = { agent: target.agentId, docsRead: await docsReadInRun(deps, target.runId), documented: await documentedRepos(deps.docsRoot), docsVault: deps.docsVaultName, stoppedEarly: target.stoppedEarly, approval: approvalOfTask(target.task.data) };
    const task = { id: target.task.id, pbiId: requirePbiId(target.task), vault: target.task.vault, flow: flowMarkersOf(target.task) };
    const outputs = [...(target.taskStep?.outputs ?? []), ...refinementOutputs(task, target.runId, { refinement: this.draft.refinement, pages }, { tasks: target.tasks, taskIds: target.taskIds }, extra)];
    const committed = await commitRunOutputs(deps.powerloomUrl, target.runId, { rootRunId: target.rootRunId, stepKey: "refinement" }, outputs);

    target.taskStep?.committed(idsOf(committed));

    return committed.lines;
  }

  completionProblem(): string | null {
    return missingOutputProblem(this.settlement(), REFINEMENT_TOOL);
  }

  // The refinement is the task's output; a follow-up refinement that waits for the user's answers carries it on with a
  // continue hand-off, which the settlement reads.
  settlement(): WriterSettlement | null {
    return this.draft.refinement ? null : { kind: "missing", output: "a refinement (write_refinement)" };
  }
}

// A run that made tasks without saving its refinement fails (KI-017), so what it made is taken back with it; a run stopped early keeps its tasks.
function refinementMissingOutputs(target: WriterTarget): string[] {
  if (target.tasks.length > 0 && !target.stoppedEarly) {
    throw new Error(`The run created ${target.taskIds.join(", ")} but never saved its refinement (write_refinement), so nothing it created is kept. Run it again.`);
  }

  return [];
}
