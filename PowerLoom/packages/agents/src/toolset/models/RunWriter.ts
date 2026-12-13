import type { ToolDefinition } from "@agenttools/runtime";
import type { Action, ActionContext } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { ReadLog } from "../../evidence/ReadLog";
import type { CreatedTask } from "../../taskCreation/models/CreatedTask";
import type { RepoSource } from "../../models/RepoSource";
import type { OpenReposOptions } from "../../models/OpenReposOptions";
import type { ResultDraft } from "../../result/models/ResultDraft";
import type { ResultFormat } from "../../result/models/ResultFormat";
import type { SharedRunState } from "./SharedRunState";
import type { WriterRunContext } from "./WriterRunContext";
import type { WriterSettlement } from "./WriterSettlement";
import type { WriterTarget } from "./WriterTarget";
import type { WriterWorkspace } from "./WriterWorkspace";

// An output tool any agent can be granted (user decision 2026-10-22: writers are shared and granted like readers), with
// the commit that stores what it recorded once the run succeeds. Returns the ids it wrote, for the run's outputs.
export interface RunWriter {
  /** The Config grant (integration key) that gives this writer. */
  readonly integration: string;
  /** The writer's save and the tasks the run created commit as one: a save that fails takes the tasks back (a refinement never ends half done, KI-017). */
  readonly savesWithTasks?: boolean;
  /** A run of turns, time or Stop that ends early commits everything it staged, as a budget stop does, instead of keeping only its result (user decision 2026-12-13: a review's comments are its output). */
  readonly keepsStagedOnCheckpoint?: true;
  tools(log: ReadLog, shared: SharedRunState): ToolDefinition<any>[];
  /** The built-in actions the grant also gives; the toolset offers them as the run calls them, in the docs vault. */
  readonly actions?: Action<any, unknown>[];
  /** The tools of actions the grant gives in a run form of its own (a call the run holds until it succeeds), made with the run's action context. */
  actionTools?(context: ActionContext): ToolDefinition<any>[];
  /** The run's reads of the docs vault are no use of it (a vault review's): read_doc and search_docs leave the vault's usage log alone. */
  readonly readsAreNoUse?: boolean;
  /** A form this grant puts on write_result: its data is checked against it and the stored body is made from it. */
  readonly resultFormat?: ResultFormat;
  commit(target: WriterTarget): Promise<string[]>;
  /** Why the task can't run at all (input the writer's work needs is missing or invalid): the task is blocked with it
   *  before a run starts. Null when it can run. */
  inputProblem?(task: typeof localItem.$inferSelect): string | null | Promise<string | null>;
  /** Only the draft to persist; stable across replay, without mutable read context or timestamps. */
  commitDraft?(): unknown;
  /** After the commit (or without one): what the writer's own output says about the task's end; the generic executor
   *  settles the task, a writer never sets its status. Null when write_result's status alone decides. */
  settlement?(): WriterSettlement | null;
  /** Why write_result may not say complete yet, told to the agent while it can still act; null when it may. Only for an
   *  output that exists before the commit: settlement() is the check after it. */
  completionProblem?(): string | null;
  /** The run's result as the writer's own output states it, used when the agent ended without calling write_result (an instruction in the task can steer it off). Null when the writer has no output yet. */
  impliedResult?(): ResultDraft | null;
  /** Why a hand_off the run is about to note can't be made for the writer's work, told to the agent; null when it may. */
  handOffProblem?(task: CreatedTask, earlier: readonly CreatedTask[]): string | null;
  /** Blocks the writer adds to the first message: what its tools work on (a draft, a note, a PR checked out here). */
  contextBlocks?(task: typeof localItem.$inferSelect, run: WriterRunContext): Promise<string[]>;
  /** Sections the writer adds to the instructions (a vault's rules). */
  promptSections?(task: typeof localItem.$inferSelect): Promise<string[]>;
  /** Repos the writer's work needs open besides the task's own (a vault's projects, a PR's repo). */
  repoSources?(task: typeof localItem.$inferSelect): Promise<RepoSource[]>;
  /** How the repos open for the writer's work (a PR checkout as the tools' root). */
  repoOptions?(task: typeof localItem.$inferSelect, runId: number): OpenReposOptions;
  /** A worktree of its own the run works in (planning's PBI worktree), with the policy its tool calls pass there. */
  workspace?(task: typeof localItem.$inferSelect): Promise<WriterWorkspace | null>;
  /** What the writer leaves behind (a checkout), removed when the run ends, whatever happened. */
  cleanUp?(): Promise<void>;
}
