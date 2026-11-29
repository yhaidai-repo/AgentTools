import type { ToolDefinition } from "@agenttools/runtime";
import type { SnapshotOwner } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { ReadLog } from "../evidence/ReadLog";
import { WRITE_IMPLEMENTATION_INTEGRATION } from "../implementation/ImplementationWriter";
import { implementationPolicy } from "../implementation/implementationPolicy";
import type { TaskContext } from "../models/TaskContext";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import type { WriterWorkspace } from "../toolset/models/WriterWorkspace";
import { fixBlock } from "./fixBlock";
import { loadFixComments } from "./fixComments";
import { fixPlaceOf } from "./fixPlace";
import { missingOutputProblem } from "../toolset/missingOutputProblem";
import { createFixTools, FIX_RESULT_TOOL } from "./fixTools";
import { loadFixWorkItems } from "./fixWorkItems";
import { askHandOverCommit } from "../sandbox/handOverCommit";
import { workOwnerOf } from "../work/loadWorkTarget";
import type { FixDraft } from "./models/FixDraft";
import type { FixPlace } from "./models/FixPlace";

type ItemRow = typeof localItem.$inferSelect;

const FIX_GUIDANCE = "It takes every comment and work item of the task, each fixed or not fixed with why.";

// The fix action of the implementation agent (user decision 2026-11-14): a task of type fix works through a review's open comments and the work
// items they link on the PR's source branch, in a worktree of that branch (through the normal workspace lease and the sandbox), with no plan and no GSD. It
// commits locally and never pushes (the implementation policy refuses it); write_fix_result says for each comment and work item
// whether it was fixed and why. It has the implementation's grant (Write implementations); the task's type picks this writer.
export class FixWriter implements RunWriter {
  readonly integration = WRITE_IMPLEMENTATION_INTEGRATION;
  commitDraft(): unknown { return this.draft; }

  private readonly draft: FixDraft = { result: null };
  private place: FixPlace | null = null;
  private owner: SnapshotOwner | null = null;

  constructor(private readonly context: TaskContext) {}

  // The branch has to be there before a run starts: a task whose place can't be found is blocked with the reason.
  async inputProblem(task: ItemRow): Promise<string | null> {
    const found = await fixPlaceOf(this.context.deps.db, this.context.deps.repoCache, task);

    this.place = found.place;
    this.owner = await workOwnerOf(this.context.deps.db, task);

    return found.problem ?? (await this.entriesProblem(task.vault));
  }

  // The run hands over one commit `#<id> <summary>` for the whole task, never one per comment or work item (KI-023): the runner folds the run's commits
  // into it when the run ends. The id is the work's, as the implementation's commit names it.
  tools(_log: ReadLog): ToolDefinition<any>[] {
    return createFixTools(this.draft, () => this.place?.entryIds ?? [], (summary) => (this.owner ? askHandOverCommit(this.context.deps.runWorktree, this.owner, summary) : null));
  }

  async contextBlocks(task: ItemRow): Promise<string[]> {
    const place = await this.placeOf(task);

    return place ? [await this.blockOf(task.vault, place)] : [];
  }

  async workspace(task: ItemRow): Promise<WriterWorkspace | null> {
    const place = await this.placeOf(task);

    return place ? { workspace: place.workspace, toolPolicy: implementationPolicy } : null;
  }

  completionProblem(): string | null {
    return missingOutputProblem(this.settlement(), FIX_RESULT_TOOL, FIX_GUIDANCE);
  }

  // The answers are the run's outputs, one line per comment or work item.
  async commit(_target: WriterTarget): Promise<string[]> {
    return this.draft.result?.comments.map((entry) => `${entry.commentId} ${entry.status === "fixed" ? "fixed" : "not fixed"}: ${entry.reason}`) ?? [];
  }

  settlement(): WriterSettlement | null {
    return this.draft.result ? null : { kind: "missing", output: "the fix result (write_fix_result)" };
  }

  private async blockOf(vault: string, place: FixPlace): Promise<string> {
    const comments = await loadFixComments(this.context.deps.db, place.prId, place.entryIds);

    return fixBlock(place, comments, await loadFixWorkItems(this.context.deps.db, vault, place.entryIds));
  }

  // A task whose comments are all gone from the review, and whose work items are all gone from PowerLoom, has nothing to fix.
  private async entriesProblem(vault: string): Promise<string | null> {
    const place = this.place!;
    const comments = await loadFixComments(this.context.deps.db, place.prId, place.entryIds);

    if (comments.length > 0 || (await loadFixWorkItems(this.context.deps.db, vault, place.entryIds)).length > 0) {
      return null;
    }

    this.place = null;

    return "None of the task's comments is in the review, and none of its work items is in PowerLoom, so there is nothing to fix.";
  }

  private async placeOf(task: ItemRow): Promise<FixPlace | null> {
    if (!this.place) {
      await this.inputProblem(task);
    }

    return this.place;
  }
}
