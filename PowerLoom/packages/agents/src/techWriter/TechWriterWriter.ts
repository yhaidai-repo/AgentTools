import type { ToolDefinition } from "@agenttools/runtime";
import { getVaultRegistersAction } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { ReadLog } from "../evidence/ReadLog";
import type { AgentDeps } from "../models/AgentDeps";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { WriterSettlement } from "../toolset/models/WriterSettlement";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import { pbiAcceptanceCriteria } from "../tasks/userTasks";
import { readVaultRules } from "../vaultRules";
import { commitActualize, commitTechWriter } from "./commitTechWriter";
import { dependenciesBlock } from "./dependenciesBlock";
import { relinkDraft, requireNoDraftLinks } from "./draftLinks";
import type { DraftTaskData } from "./models/DraftTaskData";
import type { TaskVault } from "./models/TaskVault";
import type { TechWriterDraft } from "./models/TechWriterDraft";
import { modeOf, taskVault } from "./taskVault";
import { techWriterMessage } from "./techWriterMessage";
import { createTechWriterTools } from "./techWriterTools";

type ItemRow = typeof localItem.$inferSelect;

export const WRITE_NOTES_INTEGRATION = "writeNotes";

// The tech-writer's tools as a granted writer (stage 2b, 2026-10-23): write_note, findings and draft handling in the
// task's vault; the notes are applied once the run succeeds. A run that asked something with hand_off merges nothing
// (user decision 2026-10-14): the settlement puts the task back to open, and it runs again with the answers.
export class TechWriterWriter implements RunWriter {
  readonly integration = WRITE_NOTES_INTEGRATION;
  readonly actions = [getVaultRegistersAction];
  commitDraft(): unknown { return this.draft; }

  private readonly draft: TechWriterDraft = { edits: [], findings: [], home: null, closure: null, summary: null };
  private isDraftTask = false;
  private committedNotes = 0;
  private closedDraft = false;
  // tools() gets no task: the toolset asks for the context blocks first, which note where write_note lints.
  private vaultRoot: string | null = null;
  private mergedDraft: string | null = null;

  constructor(private readonly deps: AgentDeps) {}

  tools(log: ReadLog): ToolDefinition<any>[] {
    return createTechWriterTools(this.draft, this.vaultRoot, this.mergedDraft);
  }

  async contextBlocks(task: ItemRow): Promise<string[]> {
    this.isDraftTask = modeOf(task) === "draft";
    const vault = taskVault(this.deps, task);

    this.vaultRoot = vault.root;
    this.mergedDraft = this.isDraftTask ? (task.data as DraftTaskData).path : null;

    return [await techWriterMessage(vault, task, await pbiAcceptanceCriteria(this.deps.db, task)), await dependenciesBlock(this.deps.db, task)].filter(Boolean);
  }

  // The vault's own rules go with the instructions: every note it writes follows them.
  async promptSections(task: ItemRow): Promise<string[]> {
    const vault = taskVault(this.deps, task);
    const rules = await readVaultRules(vault.root);

    return [`## Vault rules (the ${vault.name} vault's AGENTS.md and POWERLOOM.md "Vault notes PowerLoom reads")\n\n${rules}`];
  }

  async commit(target: WriterTarget): Promise<string[]> {
    this.isDraftTask = modeOf(target.task) === "draft";

    // A run that asked something merges nothing (its notes wait for the answers); one with nothing to merge the draft
    // into leaves it alone. Either way the draft and its capture stay as they are (removing them is the commit's last
    // step, only once the facts have a note to live in).
    if (target.handoffs.some((handoff) => handoff.intent === "ask")) {
      return [];
    }

    if (this.isDraftTask && this.draft.edits.length === 0 && !this.draft.closure) {
      return [];
    }

    const vault = taskVault(target.deps, target.task);

    this.draft.summary = target.result?.body ?? null;

    const outputs = await this.commitNotes(target.deps.db, target.deps.powerloomUrl, vault, target.task, target.runId);

    this.committedNotes = this.draft.edits.length;
    this.closedDraft = this.draft.closure !== null;

    return outputs;
  }

  // Settled on what was written, not on what was staged: a draft task is done only once its draft went into at least one
  // note, or was closed as superseded by one. A run that asked something waits for it by its hand-off, which the settlement reads.
  settlement(): WriterSettlement | null {
    return this.isDraftTask && this.committedNotes === 0 && !this.closedDraft ? { kind: "missing", output: "the draft merged into a note (write_note) or closed as superseded (close_draft)" } : null;
  }

  // The commits list the notes written as the run's outputs themselves, so nothing is returned to list twice.
  private async commitNotes(db: AgentDeps["db"], powerloomUrl: string, vault: TaskVault, task: ItemRow, runId: number): Promise<string[]> {
    if (modeOf(task) !== "draft") {
      await commitActualize(db, vault, task, runId, this.draft, powerloomUrl);

      return [];
    }

    const draftName = (task.data as DraftTaskData).draft;
    const home = this.draft.home ?? this.draft.closure?.supersededBy ?? null;
    const edits = await relinkDraft(vault.root, draftName, { ...this.draft, home });

    await requireNoDraftLinks(vault.root, draftName, edits);
    await commitTechWriter(db, vault, task, runId, { ...this.draft, edits }, powerloomUrl);

    return [];
  }
}
