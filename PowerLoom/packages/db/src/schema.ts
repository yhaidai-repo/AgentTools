import {
  pgTable, pgEnum, pgSequence, text, integer, smallint, boolean, numeric, jsonb, date, doublePrecision, uuid,
  timestamp, bigserial, bigint, serial, primaryKey, index, uniqueIndex, check, customType,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { DesignAlternative } from "./models/DesignAlternative";
import type { DesignPlanStep } from "./models/DesignPlanStep";
import type { DesignRisk } from "./models/DesignRisk";
import type { DesignTest } from "./models/DesignTest";
import type { EstimateStage } from "./models/EstimateStage";
import type { PbiConfluencePage } from "./models/PbiConfluencePage";
import type { PbiImportResult } from "./models/PbiImportResult";
import type { PbiSkill } from "./models/PbiSkill";
import type { VaultFeatures } from "./models/VaultFeatures";
import type { DataAccessKind } from "./models/DataAccessKind";
import type { DataAccessOutcome } from "./models/DataAccessOutcome";
import type { FailureImpact } from "./models/FailureImpact";
import type { FailureKind } from "./models/FailureKind";
import type { FailureWorkaround } from "./models/FailureWorkaround";
import type { HandoffGate } from "./models/HandoffGate";
import type { HandoffIntent } from "./models/HandoffIntent";
import type { HandoffRefs } from "./models/HandoffRefs";
import type { HandoffStatus } from "./models/HandoffStatus";
import type { HandoffTargetKind } from "./models/HandoffTargetKind";
import type { FlowExecutionStatus } from "./models/FlowExecutionStatus";
import type { FlowTargetKind } from "./models/FlowTargetKind";
import type { FlowTrigger, MailTriggerFilter, RecordedFlowTrigger } from "./models/FlowTrigger";
import type { FlowTriggerOutcome } from "./models/FlowTriggerOutcome";
import type { PlanContent } from "./models/PlanContent";
import type { BuildContent } from "./models/BuildContent";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow();
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

// Enums

export const pipelineStatus = pgEnum("pipeline_status", [
  "new", "in-progress", "waiting-human", "ready-for-dev", "development", "tested", "test-failed", "done", "stale", "closed",
]);

// An item's kind (local_item.kind, text since 2026-10-24 so agents made in the UI can add task types): research, design,
// human, question, research-result, refinement, docs, finding, review, vault-review, meeting, test, test-report, or a
// custom task type an agent handles.

// Allowed statuses per kind are enforced in core, not here.
export const itemStatus = pgEnum("item_status", [
  "open", "in-progress", "done", "blocked", "cancelled",
  "answered", "dismissed",
  "draft", "final", "superseded",
  "deleted", // removed by the user: hidden everywhere, kept so agents don't create it again
]);

export const entityKind = pgEnum("entity_kind", ["pbi", "item", "flow-execution"]);

// The stages that aren't agents: the two jobs that record runs too. Every other stage is an agent id.
export const JOB_STAGES = ["sync", "pull-requests"] as const;

export const runOutcome = pgEnum("run_outcome", [
  "running", "success", "no-op", "failed", "budget-exceeded", "gate-rejected", "rate-limited",
  "timeout", "aborted", "max-turns",
]);

// vault-documented: a vault project's index names the repo (`repo:` line), so refinement doesn't ask about it.
// upload: the user's own file; ado / confluence: fetched by the worker from a linked document (replaced when it changes).
export const attachmentOrigin = pgEnum("attachment_origin", ["upload", "ado", "confluence", "agent"]); // agent: notes on a linked web page (2026-10-14)

export const repoSource = pgEnum("repo_source", ["agent-assumed", "user-confirmed", "vault-documented"]);

// Where a catalog repo comes from: the vault's ADO integration, or a local checkout the user added (2026-10-06).
export const repoKind = pgEnum("repo_kind", ["ado", "local", "github"]);

// Whether a write made a docs-vault note (it didn't exist) or changed one.
export const noteWriteAction = pgEnum("note_write_action", ["created", "updated"]);

// What the vault-review agent decided about a stale note.
export const vaultReviewAction = pgEnum("vault_review_action", ["keep", "remove", "actualize", "close"]);

export const reviewStatus = pgEnum("review_status", ["active", "closed"]);

export const reviewSeverity = pgEnum("review_severity", ["blocker", "major", "minor", "nit"]);

// answered: the user replied, the next run reads it; withdrawn: the agent took it back; outdated: the code under it changed.
export const reviewCommentStatus = pgEnum("review_comment_status", ["open", "answered", "withdrawn", "outdated", "fixed"]); // fixed: a follow-up review found it fixed (Better Review)

// Settings (ADO org/project/team/user, crons, models, budgets…)

export const config = pgTable("config", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});

// Vaults as accounts (user decision 2026-10-05): PBIs, their tasks, reviews and settings belong to one vault. The name is
// the vault's folder under the vaults root.
export const vault = pgTable("vault", {
  name: text("name").primaryKey(),
  features: jsonb("features").$type<VaultFeatures>().notNull(),
  importFolder: text("import_folder"), // folder inside the import inbox, set when mail sync is enabled
  removedAt: ts("removed_at"), // removed in Settings: PowerLoom forgets the vault, its rows keep their history
  createdAt: createdAt(),
});

const vaultName = () => text("vault").notNull().references(() => vault.name);

// Where a PBI comes from (user decision 2026-10-06): the vault's ADO sync, or created in PowerLoom (no ADO counterpart).
export const workItemSource = pgEnum("work_item_source", ["ado", "local"]);

// Ids of local PBIs, above every ADO id (assumption: ADO ids stay below 9 million).
export const localPbiId = pgSequence("local_pbi_id", { startWith: 9_000_001 });

// ADO mirror + pipeline status. ADO columns are written only by sync.

export const workItem = pgTable("work_item", {
  adoId: integer("ado_id").primaryKey(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  adoState: text("ado_state").notNull(),
  iterationPath: text("iteration_path"),
  areaPath: text("area_path"),
  assignedTo: text("assigned_to"),
  priority: integer("priority"),
  backlogPriority: doublePrecision("backlog_priority"),
  tags: text("tags"),
  effort: numeric("effort"),
  remainingWork: numeric("remaining_work"),
  rev: integer("rev").notNull(),
  contentHash: text("content_hash").notNull(),
  descriptionMd: text("description_md"),
  acceptanceCriteriaMd: text("acceptance_criteria_md"),
  // The team's own ADO rich-text fields (e.g. Notes), as the backend's sync renders them; empty when it has none.
  extraFieldsMd: text("extra_fields_md"),
  adoChangedAt: ts("ado_changed_at"),
  pipelineStatus: pipelineStatus("pipeline_status").notNull().default("new"),
  closedByUser: boolean("closed_by_user").notNull().default(false), // closed in PowerLoom; the sync keeps it closed
  vaultPath: text("vault_path"),
  vault: vaultName(),
  source: workItemSource("source").notNull().default("ado"),
  // The PBI this item is a child of (user decision 2026-10-09): ADO's System.Parent when that PBI is in PowerLoom, or the
  // parent a local child was created under. Nested to any depth.
  parentId: integer("parent_id").references((): AnyPgColumn => workItem.adoId),
  workBranch: text("work_branch"), // the branch planning and implementation use for it, stored on first use so a changed parent never moves it
  branchType: text("branch_type"), // the type folder its branch is named with (feature, improvement, bugfix); null: bugfix for a Bug, feature otherwise
  workBaseBranch: text("work_base_branch"), // the branch its work branch starts from when the item says so (a hot-fix's answered base); null: the repo's base
  workBaseAt: ts("work_base_at"), // when that base was decided (an answer or a person's setting), so a later one replaces it
  // App data, never written by sync. Refinement replaces the list until the user saves it (skills_edited_at set).
  skills: jsonb("skills").$type<PbiSkill[]>().notNull().default([]),
  skillsEditedAt: ts("skills_edited_at"),
  // Useful Confluence pages for the later agents: added by refinement, research and the user (links only).
  confluencePages: jsonb("confluence_pages").$type<PbiConfluencePage[]>().notNull().default([]),
  syncedAt: ts("synced_at").notNull().defaultNow(),
  createdAt: createdAt(),
}, (t) => [
  index("work_item_pipeline_status_idx").on(t.pipelineStatus),
  index("work_item_iteration_idx").on(t.iterationPath),
  index("work_item_parent_idx").on(t.parentId),
]);

// Where a bug comes from (user decision 2026-10-09): QA's `[BUG]` Task under the PBI in ADO, or reported in PowerLoom when
// the user finds an issue after design.
export const bugSource = pgEnum("bug_source", ["ado", "internal"]);

// A bug of a PBI. Its child work item carries the content and goes through the pipeline like a PBI.
export const bug = pgTable("bug", {
  workItemId: integer("work_item_id").primaryKey().references(() => workItem.adoId),
  pbiId: integer("pbi_id").notNull().references(() => workItem.adoId), // the parent PBI
  source: bugSource("source").notNull(),
  foundIn: pipelineStatus("found_in").notNull(), // the parent's pipeline status when the bug came in
  reportedBy: text("reported_by").notNull(), // sync | human | cli | agent:<stage>
  handledKind: text("handled_kind"), // how the bug was handled once: "batch" (its parent's refinement task, or an ado.newBug event) or "execution" (reported by a task of a flow execution), or "fix-all" (brought in by a pull request comment: no ado.newBug, the review's fix task takes it)
  appearance: integer("appearance").notNull().default(1), // how often the bug appeared: first seen, then each reopening (ADO Resolved/Closed/Done/Removed → open, or reopened in PowerLoom); a text edit changes nothing
  handledAppearance: integer("handled_appearance"), // the appearance it was handed over at; a reopened bug is new again, unless an execution handled it
  handledBatch: text("handled_batch"), // the event key or the refinement task of the batch
  handledExecutionId: text("handled_execution_id").references((): AnyPgColumn => flowExecution.id, { onDelete: "set null" }),
  handledAt: ts("handled_at"),
  // What a bug reported in PowerLoom is linked to, when known (user decision 2026-11-11); the flow execution that found it is handledExecutionId.
  reportedTaskId: text("reported_task_id").references((): AnyPgColumn => localItem.id, { onDelete: "set null" }),
  reportedRunId: bigint("reported_run_id", { mode: "number" }).references((): AnyPgColumn => agentRun.id, { onDelete: "set null" }),
  prId: integer("pr_id").references((): AnyPgColumn => pullRequest.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [
  index("bug_pbi_idx").on(t.pbiId),
  index("bug_reported_task_idx").on(t.reportedTaskId),
  index("bug_reported_run_idx").on(t.reportedRunId),
  index("bug_pr_idx").on(t.prId),
]);

// One agent execution (or a sync run, with 0 tokens).

export const agentRun = pgTable("agent_run", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  stage: text("stage").notNull(), // the agent id, or a job's name (JOB_STAGES); text since 2026-10-23: agents created in the UI have any id
  pbiId: integer("pbi_id").references(() => workItem.adoId),
  itemId: text("item_id").references((): AnyPgColumn => localItem.id),
  promptVersion: text("prompt_version"),
  model: text("model"),
  startedAt: ts("started_at").notNull().defaultNow(),
  endedAt: ts("ended_at"),
  outcome: runOutcome("outcome").notNull().default("running"),
  error: text("error"),
  // Tokens, cost and trace live in AgentUsage (schema agent_usage), keyed by this id.
  input: text("input"),
  outputs: jsonb("outputs").$type<string[]>(),
  // The provider conversation this run wrote (kept so the task's next run can continue it) and the run it continued.
  conversationId: uuid("conversation_id"),
  continuesRunId: bigint("continues_run_id", { mode: "number" }).references((): AnyPgColumn => agentRun.id),
  // An agent session (a worker's short live sub-run) names the run of the agent that asked; null for every other run.
  parentRunId: bigint("parent_run_id", { mode: "number" }).references((): AnyPgColumn => agentRun.id, { onDelete: "cascade" }),
    commitRootRunId: bigint("commit_root_run_id", { mode: "number" }),
    commitStartedAt: ts("commit_started_at"),
    commitCompletedAt: ts("commit_completed_at"),
}, (t) => [
  index("agent_run_stage_started_idx").on(t.stage, t.startedAt),
  index("agent_run_pbi_idx").on(t.pbiId),
  index("agent_run_item_idx").on(t.itemId),
  index("agent_run_parent_idx").on(t.parentRunId),
]);

// Tasks, questions, results. Ids: RT-/AT-/DT-/HT-/Q-/RR-<adoId>-<nnn>. Items assigned to `agent:<id>` are agent tasks the worker dispatches.

export const localItem = pgTable("local_item", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  pbiId: integer("pbi_id").references(() => workItem.adoId), // null for items no PBI is behind (e.g. a chat draft's tech-writer task)
  parentId: text("parent_id").references((): AnyPgColumn => localItem.id),
  flowExecutionId: text("flow_execution_id"), // the flow execution the item was created in (a finding: its parent task's); null outside flows
  title: text("title").notNull(),
  status: itemStatus("status").notNull(),
  assignee: text("assignee").notNull(), // agent:<stage> | human
  body: text("body"),
  data: jsonb("data"),
  resolution: text("resolution"), // the person's answer (question) or outcome note (human task)
  heldBy: jsonb("held_by").$type<string[]>().notNull().default([]), // why the dispatcher didn't start this agent task (validator reasons)
  handedOnAt: ts("handed_on_at"), // when the worker created the next agent's task after this one succeeded
  attempts: integer("attempts").notNull().default(0),
  startOver: boolean("start_over").notNull().default(false), // the next run starts a fresh conversation instead of continuing the last one
  priority: smallint("priority"), // the task's own place in the dispatch order, 1 (highest) to 5
  createdByRun: bigint("created_by_run", { mode: "number" }).references((): AnyPgColumn => agentRun.id),
  vaultPath: text("vault_path"),
  vault: vaultName(), // the PBI's vault (a database trigger copies it on insert); for an item without a PBI, the vault it is about
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  closedAt: ts("closed_at"),
}, (t) => [
  index("local_item_pbi_status_idx").on(t.pbiId, t.status),
  index("local_item_kind_status_idx").on(t.kind, t.status),
  index("local_item_flow_execution_idx").on(t.flowExecutionId).where(sql`${t.flowExecutionId} IS NOT NULL`),
  // App-generated items are unique per subject (data.key); see core itemKeys.
  uniqueIndex("local_item_pbi_key_uq").on(t.pbiId, sql`(${t.data}->>'key')`).where(sql`${t.data}->>'key' IS NOT NULL`),
  check("local_item_priority_ck", sql`${t.priority} between 1 and 5`),
]);

// One hand-off from an agent's task to the next agent or a person (user decision 2026-10-28): the item it created, what it
// asks of it and the package it carries. The handoff_follow_target trigger closes it with its target.

export const handoff = pgTable("handoff", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  fromTaskId: text("from_task_id").notNull().references(() => localItem.id),
  fromAgent: text("from_agent").notNull(),
  fromRunId: bigint("from_run_id", { mode: "number" }).references(() => agentRun.id),
  toKind: text("to_kind").$type<HandoffTargetKind>().notNull(),
  toItemId: text("to_item_id").notNull().references(() => localItem.id),
  intent: text("intent").$type<HandoffIntent>().notNull(),
  gate: text("gate").$type<HandoffGate>().notNull().default("none"),
  body: text("body").notNull(),
  refs: jsonb("refs").$type<HandoffRefs>().notNull(),
  status: text("status").$type<HandoffStatus>().notNull().default("open"),
  createdAt: createdAt(),
  closedAt: ts("closed_at"),
}, (t) => [
  index("handoff_from_task_idx").on(t.fromTaskId),
  index("handoff_from_run_idx").on(t.fromRunId),
  index("handoff_to_item_idx").on(t.toItemId),
]);

// Every status change, written in the same transaction by core.transition().

export const statusHistory = pgTable("status_history", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  entityKind: entityKind("entity_kind").notNull(),
  entityId: text("entity_id").notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  at: ts("at").notNull().defaultNow(),
  actor: text("actor").notNull(), // sync | agent:<stage> | human
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id),
}, (t) => [
  index("status_history_entity_idx").on(t.entityKind, t.entityId, t.at),
]);

// Refinement results, one version per agent run; the Vault note is rendered from this.

export const refinement = pgTable("refinement", {
  id: serial("id").primaryKey(),
  pbiId: integer("pbi_id").notNull().references(() => workItem.adoId),
  version: integer("version").notNull(),
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id),
  summary: text("summary").notNull(),
  scopeIn: jsonb("scope_in").$type<string[]>().notNull(),
  scopeOut: jsonb("scope_out").$type<string[]>().notNull(),
  acGaps: jsonb("ac_gaps").$type<{ gap: string; suggestion: string }[]>().notNull(),
  dependencies: jsonb("dependencies").$type<string[]>().notNull(),
  repos: jsonb("repos").$type<{ name: string; reason: string }[]>().notNull(),
  assumptions: jsonb("assumptions").$type<string[]>().notNull(),
  // Handoff to research: docs the agent chose (path + why) and every doc it actually read.
  relevantDocs: jsonb("relevant_docs").$type<{ path: string; why: string }[]>().notNull().default([]),
  docsRead: jsonb("docs_read").$type<string[]>().notNull().default([]),
  skills: jsonb("skills").$type<{ name: string; reason: string }[]>().notNull().default([]), // what this version recommended
  // Better Refinement's full result (sources, affected areas, test data, blockers, status); null for earlier refinements.
  details: jsonb("details").$type<object | null>(),
  // History: refinement's estimate in developer hours until record_estimate (2026-10-18) wrote pbi_estimate instead.
  estHours: numeric("est_hours"),
  estimateBasis: text("estimate_basis"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("refinement_pbi_version_uq").on(t.pbiId, t.version)]);

// Unverified findings an agent captured for the docs vault; the worker saves them through the VaultCapture module.

export const vaultCapture = pgTable("vault_capture", {
  id: serial("id").primaryKey(),
  runId: bigint("run_id", { mode: "number" }).notNull().references(() => agentRun.id),
  pbiId: integer("pbi_id").notNull().references(() => workItem.adoId),
  itemId: text("item_id").references(() => localItem.id),
  /** VaultCapture note name: kebab-case, project-prefixed, unique in the vault. */
  name: text("name").notNull(),
  title: text("title").notNull(),
  project: text("project").notNull(),
  target: text("target").notNull(),
  captured: jsonb("captured").$type<string[]>().notNull(),
  assumptions: jsonb("assumptions").$type<string[]>().notNull().default([]),
  toFill: jsonb("to_fill").$type<string[]>().notNull(),
  /** pending → created | appended | rejected (VaultCapture's result, written by the worker); created/appended → merged once gone from draft/. */
  status: text("status").notNull().default("pending"),
  errors: jsonb("errors").$type<string[]>().notNull().default([]),
  filePath: text("file_path"),
  createdAt: createdAt(),
}, (t) => [index("vault_capture_pbi_idx").on(t.pbiId)]);

// One design per run of the design agent; the latest version counts. Rendered into the Vault like the refinement.
// The est_* columns, complexity, confidence and estimate_basis are history: record_estimate writes pbi_estimate since 2026-10-18.

export const design = pgTable("design", {
  id: serial("id").primaryKey(),
  pbiId: integer("pbi_id").notNull().references(() => workItem.adoId),
  version: integer("version").notNull(),
  estHumanH: numeric("est_human_h"),
  estAgentH: numeric("est_agent_h"),
  complexity: smallint("complexity"),
  confidence: text("confidence"),
  riskCount: integer("risk_count").notNull().default(0),
  testCount: integer("test_count").notNull().default(0),
  approach: text("approach").notNull().default(""),
  alternatives: jsonb("alternatives").$type<DesignAlternative[]>().notNull().default([]),
  plan: jsonb("plan").$type<DesignPlanStep[]>().notNull().default([]),
  risks: jsonb("risks").$type<DesignRisk[]>().notNull().default([]),
  tests: jsonb("tests").$type<DesignTest[]>().notNull().default([]),
  assumptions: jsonb("assumptions").$type<string[]>().notNull().default([]),
  estimateBasis: text("estimate_basis").notNull().default(""),
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("design_pbi_version_uq").on(t.pbiId, t.version),
  check("design_complexity_ck", sql`${t.complexity} between 1 and 5`),
]);

// The planning agent's plan of a PBI, one version per write_plan (migration 20261029120000_PlanningSnapshots): the plan
// read from the worktree's .planning/ and the `gsd-tools planning inspect` snapshot it was read with (schema_version 1).
export const planningSnapshot = pgTable("planning_snapshot", {
  id: serial("id").primaryKey(),
  pbiId: integer("pbi_id").references(() => workItem.adoId),
  taskId: text("task_id").references(() => localItem.id), // a task without a PBI: exactly one of pbi_id and task_id is set
  version: integer("version").notNull(),
  schemaVersion: smallint("schema_version").notNull(),
  inspect: jsonb("inspect").$type<unknown>().notNull(),
  plan: jsonb("plan").$type<PlanContent>().notNull(),
  // The content hash of what the plan was made from, the PBI's (title, description, acceptance criteria) or the task's
  // (title, body, doneWhen); implementation compares it with the same now. Null on plans stored before it was kept. The
  // column keeps its name from when only PBIs had plans.
  pbiContentHash: text("pbi_content_hash"),
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("planning_snapshot_pbi_version_uq").on(t.pbiId, t.version),
  uniqueIndex("planning_snapshot_task_version_uq").on(t.taskId, t.version),
]);

// Each write_implementation stores a version of the PBI's implementation (wave 3, user decisions 2026-10-28/29): what
// was built on the PBI branch, read from .planning/ and git, with the `gsd-tools planning inspect` snapshot it was read
// from (schema_version 1 only) and the plan version it executed.
export const implementationSnapshot = pgTable("implementation_snapshot", {
  id: serial("id").primaryKey(),
  pbiId: integer("pbi_id").references(() => workItem.adoId),
  taskId: text("task_id").references(() => localItem.id), // a task without a PBI: exactly one of pbi_id and task_id is set
  version: integer("version").notNull(),
  schemaVersion: smallint("schema_version").notNull(),
  inspect: jsonb("inspect").$type<unknown>().notNull(),
  build: jsonb("build").$type<BuildContent>().notNull(),
  planVersion: integer("plan_version"),
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("implementation_snapshot_pbi_version_uq").on(t.pbiId, t.version),
  uniqueIndex("implementation_snapshot_task_version_uq").on(t.taskId, t.version),
]);

// Every estimate an agent recorded with record_estimate, one per run (user decision 2026-10-18); pages show a PBI's latest,
// from any agent. Human h = a developer without an agent; agent h = an agent implementing it (user decision 2026-10-02).
// Backfilled from design (both values) and refinement (human only, agent_hours null).
export const pbiEstimate = pgTable("pbi_estimate", {
  id: serial("id").primaryKey(),
  pbiId: integer("pbi_id").notNull().references(() => workItem.adoId),
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id, { onDelete: "set null" }),
  agent: text("agent").notNull(), // the agent id, e.g. better-refinement
  humanHours: numeric("human_hours").notNull(),
  agentHours: numeric("agent_hours"),
  userHours: numeric("user_hours"),
  stages: jsonb("stages").$type<EstimateStage[]>(),
  complexity: smallint("complexity"),
  confidence: text("confidence"), // high | medium | low
  basis: text("basis").notNull(),
  createdAt: createdAt(),
}, (t) => [
  index("pbi_estimate_pbi_idx").on(t.pbiId, t.createdAt),
  check("pbi_estimate_complexity_ck", sql`${t.complexity} between 1 and 5`),
]);

// The estimates agents recorded with record_estimate on a task without a PBI: the columns of pbi_estimate under the task.
// A task with a PBI writes pbi_estimate. Created by the EF migration TaskEstimates.
export const taskEstimate = pgTable("task_estimate", {
  id: serial("id").primaryKey(),
  taskId: text("task_id").notNull().references(() => localItem.id, { onDelete: "cascade" }),
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id, { onDelete: "set null" }),
  agent: text("agent").notNull(),
  humanHours: numeric("human_hours").notNull(),
  agentHours: numeric("agent_hours"),
  userHours: numeric("user_hours"),
  stages: jsonb("stages").$type<EstimateStage[]>(),
  complexity: smallint("complexity"),
  confidence: text("confidence"), // high | medium | low
  basis: text("basis").notNull(),
  createdAt: createdAt(),
}, (t) => [
  index("task_estimate_task_idx").on(t.taskId, t.createdAt),
  check("task_estimate_complexity_ck", sql`${t.complexity} between 1 and 5`),
]);

// A vault's saved schedule (the forecast PowerLoom computed and saved): one slot per stretch of a stage's agent or user time,
// of a PBI or of a task without one. Written only by PowerLoom. Created by the EF migration ScheduleSlots.
export const scheduleSlot = pgTable("schedule_slot", {
  id: serial("id").primaryKey(),
  vault: text("vault").notNull().references(() => vault.name, { onDelete: "cascade" }),
  pbiId: integer("pbi_id").references(() => workItem.adoId, { onDelete: "cascade" }),
  taskId: text("task_id").references(() => localItem.id, { onDelete: "cascade" }),
  stage: text("stage").notNull(),
  kind: text("kind").notNull(), // agent | user
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  boundStartsAt: ts("bound_starts_at").notNull(),
  boundEndsAt: ts("bound_ends_at").notNull(),
  locked: boolean("locked").notNull().default(false),
  savedAt: ts("saved_at").notNull(),
}, (t) => [
  index("schedule_slot_vault_idx").on(t.vault),
  index("schedule_slot_pbi_idx").on(t.pbiId),
  index("schedule_slot_task_idx").on(t.taskId),
  check("schedule_slot_item_ck", sql`(${t.pbiId} is null) <> (${t.taskId} is null)`),
  check("schedule_slot_kind_ck", sql`${t.kind} in ('agent', 'user')`),
]);

// Every save that changed a vault's schedule, with the calibration ratios it was computed with.
export const scheduleSave = pgTable("schedule_save", {
  id: serial("id").primaryKey(),
  vault: text("vault").notNull().references(() => vault.name, { onDelete: "cascade" }),
  savedAt: ts("saved_at").notNull(),
  actor: text("actor").notNull(),
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id, { onDelete: "set null" }),
  ratios: jsonb("ratios").notNull(),
}, (t) => [index("schedule_save_vault_idx").on(t.vault, t.savedAt)]);

// Daily sprint snapshot for burndown.

export const sprintSnapshot = pgTable("sprint_snapshot", {
  iterationPath: text("iteration_path").notNull(),
  takenOn: date("taken_on").notNull(),
  adoId: integer("ado_id").notNull(),
  adoState: text("ado_state").notNull(),
  effort: numeric("effort"),
  remainingWork: numeric("remaining_work"),
}, (t) => [primaryKey({ columns: [t.iterationPath, t.takenOn, t.adoId] })]);

// ADO state history (from /updates) for actual cycle time.

// PBIs deleted in PowerLoom (ADO untouched): sync skips them until the user syncs one by hand again (user decision 2026-10-02).
// Reviews deleted in PowerLoom (user decision 2026-10-06): the pull request check lists these PRs no more.
export const deletedPullRequest = pgTable("deleted_pull_request", {
  id: integer("id").primaryKey(), // ADO pull request id
  title: text("title").notNull(),
  deletedAt: ts("deleted_at").notNull().defaultNow(),
});

export const deletedPbi = pgTable("deleted_pbi", {
  adoId: integer("ado_id").primaryKey(),
  title: text("title").notNull(),
  deletedAt: ts("deleted_at").notNull().defaultNow(),
});

// PBIs brought in from a source (the mail sync; older rows: Outlook, a script): one row per source item, so a re-sent item isn't
// imported twice. An item with a failed PBI is imported again when re-sent.
export const pbiImport = pgTable("pbi_import", {
  id: serial("id").primaryKey(),
  source: text("source").notNull(),
  sourceRef: text("source_ref").notNull(),
  title: text("title"),
  sender: text("sender"),
  occurredAt: ts("occurred_at"),
  vault: vaultName(),
  results: jsonb("results").$type<PbiImportResult[]>().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("pbi_import_source_ref_uq").on(t.source, t.sourceRef),
  index("pbi_import_updated_idx").on(t.updatedAt),
]);

export const adoStateChange = pgTable("ado_state_change", {
  adoId: integer("ado_id").notNull(),
  rev: integer("rev").notNull(),
  fromState: text("from_state"),
  toState: text("to_state").notNull(),
  changedAt: ts("changed_at").notNull(),
}, (t) => [primaryKey({ columns: [t.adoId, t.rev] })]);

// Repo catalog per vault (user decision 2026-10-06) and repos a PBI touches. ADO repos come from the vault's sync; local
// ones (folders under the repos root) from Settings. `excluded` = not enabled: hidden from agents and the PBI repo choice.

export const repo = pgTable("repo", {
  id: text("id").primaryKey(), // ADO repository id, or local:<vault>:<folder>
  vault: vaultName(),
  kind: repoKind("kind").notNull().default("ado"),
  adoProject: text("ado_project").notNull(),
  name: text("name").notNull(),
  remoteUrl: text("remote_url").notNull(),
  defaultBranch: text("default_branch"),
  summary: text("summary"),
  excluded: boolean("excluded").notNull().default(false),
  syncedAt: ts("synced_at").notNull().defaultNow(),
});

export const pbiRepo = pgTable("pbi_repo", {
  pbiId: integer("pbi_id").notNull().references(() => workItem.adoId),
  repoId: text("repo_id").notNull().references(() => repo.id),
  source: repoSource("source").notNull(),
  questionId: text("question_id").references(() => localItem.id),
}, (t) => [primaryKey({ columns: [t.pbiId, t.repoId] })]);

// Azure DevOps Test Cases linked to a PBI (Tested By), as the test case tool last read them; the backend owns the table
// (migration TestCases). A case that tests several PBIs has a row per PBI.

export const testCase = pgTable("test_case", {
  pbiId: integer("pbi_id").notNull().references(() => workItem.adoId),
  adoId: integer("ado_id").notNull(),
  title: text("title").notNull(),
  state: text("state").notNull(),
  priority: integer("priority"),
  rev: integer("rev").notNull(),
  /** The steps as markdown (action, expected result), Shared Steps expanded in place. */
  stepsMd: text("steps_md").notNull(),
  parameters: text("parameters"),
  fetchedAt: ts("fetched_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.pbiId, t.adoId] })]);

// Files the user uploads for a PBI (e.g. a linked Confluence page), optionally answering a question or human task.
// The file and its extracted text live here so the nightly backup has them; the worker copies the file into the Vault.

export const attachment = pgTable("attachment", {
  id: serial("id").primaryKey(),
  pbiId: integer("pbi_id").references(() => workItem.adoId), // null for a file of a task no PBI is behind
  itemId: text("item_id").references(() => localItem.id),
  sourceUrl: text("source_url"), // the linked document whose content this is
  origin: attachmentOrigin("origin").notNull().default("upload"),
  sourceVersion: integer("source_version"), // the linked page's version when fetched (Confluence)
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  content: bytea("content").notNull(),
  text: text("text"), // null when agents can't read it (images)
  vaultPath: text("vault_path"),
  createdAt: createdAt(),
}, (t) => [index("attachment_pbi_idx").on(t.pbiId), index("attachment_item_idx").on(t.itemId)]);

// Earlier versions of skills edited in the web UI (the personal skills folder has no git history); newest last.

// Every saved version of an agent's prompt (user decision 2026-10-23: each edit is a new version); the definition holds
// the current text and version number.
export const agentPromptVersion = pgTable("agent_prompt_version", {
  id: serial("id").primaryKey(),
  agentId: text("agent_id").notNull(),
  version: integer("version").notNull(),
  text: text("text").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("agent_prompt_version_agent_version_uq").on(t.agentId, t.version)]);

export const skillRevision = pgTable("skill_revision", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  folder: text("folder").notNull(),
  content: text("content").notNull(), // the SKILL.md as it was before a save replaced it
  savedAt: createdAt(),
}, (t) => [index("skill_revision_name_idx").on(t.name, t.savedAt)]);

// Every docs-vault note the tech-writer wrote, per run (user decision 2026-10-02: the Vault page tells created from
// updated; the note's authors stamp keeps only the latest change).
export const vaultNoteWrite = pgTable("vault_note_write", {
  id: serial("id").primaryKey(),
  vault: vaultName(),
  path: text("path").notNull(), // relative to the vault root
  runId: bigint("run_id", { mode: "number" }).notNull(), // no foreign key: deleting a PBI deletes its runs, the vault keeps the note
  action: noteWriteAction("action").notNull(),
  writtenAt: ts("written_at").notNull().defaultNow(),
}, (t) => [index("vault_note_write_path_idx").on(t.path)]);

// Error log (user decision 2026-10-25): the warnings and errors PowerLoom's services logged, for chats and pages without
// Grafana. A repeat (same service, level, task and message but its numbers) is one row with a count; rows go after 14
// days and past 20,000 (the backend purges). Written by every service; the backend owns the table.
export const logEntry = pgTable("log_entry", {
  id: serial("id").primaryKey(),
  service: text("service").notNull(),
  level: text("level").$type<"warn" | "error">().notNull(),
  message: text("message").notNull(),
  fingerprint: text("fingerprint").notNull(),
  count: integer("count").notNull().default(1),
  firstAt: ts("first_at").notNull().defaultNow(),
  lastAt: ts("last_at").notNull().defaultNow(),
  runId: bigint("run_id", { mode: "number" }),
  taskId: text("task_id"),
  pbiId: integer("pbi_id"),
  vault: text("vault"),
}, (t) => [
  uniqueIndex("log_entry_fingerprint_uq").on(t.fingerprint),
  index("log_entry_last_at_idx").on(t.lastAt),
  index("log_entry_task_idx").on(t.taskId),
  index("log_entry_run_idx").on(t.runId),
]);

// Data access log (user decision 2026-10-13): one row per outside read an agent made through a tool (Read SQL, Read
// Azure, Confluence): who, where, the request, the outcome and counts; never the returned data. Written by the
// agent-runner; purged by PowerLoom's daily cleanup after Configuration's log retention.
export const dataAccess = pgTable("data_access", {
  id: serial("id").primaryKey(),
  vault: vaultName(),
  agentId: text("agent_id").notNull(),
  runId: bigint("run_id", { mode: "number" }), // no foreign key, like vault_note_write; null for a chat's CLI read
  taskId: text("task_id"),
  pbiId: integer("pbi_id"),
  tool: text("tool").notNull(),
  kind: text("kind").$type<DataAccessKind>().notNull(),
  resource: text("resource").notNull(), // the name Settings shows
  target: text("target").notNull(), // server/database, account, component, site
  request: text("request").notNull(), // the query, the filter, the queue, the link
  outcome: text("outcome").$type<DataAccessOutcome>().notNull(),
  reason: text("reason"),
  rows: integer("rows"),
  bytes: integer("bytes"),
  truncated: boolean("truncated").notNull().default(false),
  startedAt: ts("started_at").notNull(),
  durationMs: integer("duration_ms").notNull(),
}, (t) => [
  index("data_access_vault_started_idx").on(t.vault, t.startedAt),
  index("data_access_resource_started_idx").on(t.resource, t.startedAt),
  index("data_access_run_idx").on(t.runId),
]);

// One row per tool call of an agent run: tool, ok or error, duration and a short error text (at most 300 characters); never
// the call's inputs. Written by PowerLoom's API, once per run in a batch (PUT /api/agent-runs/{runId}/tool-calls); read here.
// The partial index serves failures per tool over a period; purged by PowerLoom's daily cleanup with the tool call log.
export const runToolCall = pgTable("run_tool_call", {
  id: bigint("id", { mode: "number" }).primaryKey(),
  vault: vaultName(),
  agentId: text("agent_id").notNull(),
  runId: bigint("run_id", { mode: "number" }).notNull(), // no foreign key, like data_access
  tool: text("tool").notNull(),
  ok: boolean("ok").notNull(),
  durationMs: integer("duration_ms").notNull(),
  error: text("error"),
  calledAt: ts("called_at").notNull(),
}, (t) => [
  index("run_tool_call_failed_tool_called_idx").on(t.tool, t.calledAt).where(sql`NOT ok`),
  index("run_tool_call_vault_called_idx").on(t.vault, t.calledAt),
  index("run_tool_call_run_idx").on(t.runId),
]);

// What an agent (or a chat, origin "chat") reported about a failure it met: the agent's view, beside the data access
// log's facts. Written at once by failure_report; purged with the data access log.
export const runFailureReport = pgTable("run_failure_report", {
  id: serial("id").primaryKey(),
  vault: vaultName(),
  origin: text("origin").$type<"run" | "chat">().notNull().default("run"),
  agentId: text("agent_id").notNull(),
  actor: text("actor"), // who reported, for a chat
  runId: bigint("run_id", { mode: "number" }), // no foreign key, like data_access
  taskId: text("task_id"),
  pbiId: integer("pbi_id"),
  kind: text("kind").$type<FailureKind>().notNull(),
  tool: text("tool"), // the tool that failed, as named
  target: text("target").notNull(), // host, connection or resource; never query text
  saw: text("saw").notNull(),
  workaround: text("workaround").$type<FailureWorkaround>().notNull(),
  instead: text("instead"),
  impact: text("impact").$type<FailureImpact>().notNull(),
  createdAt: createdAt(),
}, (t) => [
  index("run_failure_report_vault_created_idx").on(t.vault, t.createdAt),
  index("run_failure_report_kind_tool_created_idx").on(t.kind, t.tool, t.createdAt),
  index("run_failure_report_run_idx").on(t.runId),
]);

// Scheduled tasks (user decision 2026-10-03): PowerLoom ticks each row on its cron; a tick creates the task of its
// `task_type` (all rows since 2026-10-18) unless the schedule's last task still waits.
export const taskSchedule = pgTable("task_schedule", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  agentId: text("agent_id").notNull(),
  vault: vaultName(), // the vault the schedule maintains (user decision 2026-10-05: configured inside the vault)
  cron: text("cron").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}), // the task the tick creates (PowerLoom's TaskParams)
  taskType: text("task_type"), // a schedule by task type (user decision 2026-10-14): its agent id is "*", params hold the task
  lastRunAt: ts("last_run_at"),
  lastResult: text("last_result"), // what the last tick did: the task it created, or why none
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// PowerLoom Flow (design 2026-11-03): a reusable agent workflow, saved and run through the API (Flows feature). The
// definition is the canvas as packages/core's FlowDefinition schema parses it; every save bumps the version.
export const flow = pgTable("flow", {
  id: text("id").primaryKey(), // FL-nnn (reserve_item_id)
  vault: vaultName(),
  name: text("name").notNull(),
  version: integer("version").notNull().default(1),
  definition: jsonb("definition").$type<Record<string, unknown>>().notNull(), // core parses it with flowDefinitionSchema
  position: jsonb("position").$type<{ x: number; y: number }>(), // the group's place on the Flow workspace canvas; null until moved or saved there (not part of the definition)
  approval: text("approval").$type<"ask" | "auto">().notNull().default("ask"), // whether a person approves before the next step, for every execution of the flow (user decision 2026-11-09)
  trigger: text("trigger").$type<FlowTrigger>(), // the sync event that starts the flow (sync triggers, user decision 2026-11-09); null = by hand only
  triggerFilter: jsonb("trigger_filter").$type<MailTriggerFilter>(), // the trigger's own setting: for mail.new the sender (address or domain) and subject ("contains") filter; null = none
  description: text("description"), // the flow's one-line purpose (at most 200 characters), shown on the Flows list; null = none
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("flow_vault_name_key").on(t.vault, t.name),
  index("flow_vault_trigger_idx").on(t.vault, t.trigger).where(sql`${t.trigger} IS NOT NULL`),
]);

// One run of a flow for a PBI or a task, with the definition as it was when the run started. Phase 1 records it; the
// engine that creates the nodes' tasks (flow_execution_id, data.flowNode) is phase 2.
export const flowExecution = pgTable("flow_execution", {
  id: text("id").primaryKey(), // FX-nnn
  flowId: text("flow_id").notNull().references(() => flow.id, { onDelete: "cascade" }),
  flowVersion: integer("flow_version").notNull(),
  definition: jsonb("definition").$type<Record<string, unknown>>().notNull(),
  vault: vaultName(),
  targetKind: text("target_kind").$type<FlowTargetKind>().notNull(),
  pbiId: integer("pbi_id"),
  itemId: text("item_id"),
  targetPbiId: integer("target_pbi_id"), // what it holds while active (one active execution per PBI and per task, the backend writes both): its target's PBI
  targetItemId: text("target_item_id"), // and its target task
  triggerEventId: bigint("trigger_event_id", { mode: "number" }).references((): AnyPgColumn => flowTriggerEvent.id, { onDelete: "set null" }), // the sync event that started it; null for a run started by hand
  startedOverFrom: text("started_over_from").references((): AnyPgColumn => flowExecution.id, { onDelete: "set null" }), // the execution this one started over (any target); it carries no trigger event of its own
  status: text("status").$type<FlowExecutionStatus>().notNull(),
  error: text("error"),
  startedAt: ts("started_at").notNull().defaultNow(),
  finishedAt: ts("finished_at"),
}, (t) => [
  index("flow_execution_vault_started_idx").on(t.vault, t.startedAt.desc()),
  index("flow_execution_trigger_event_idx").on(t.triggerEventId).where(sql`${t.triggerEventId} IS NOT NULL`),
  index("flow_execution_started_over_from_idx").on(t.startedOverFrom).where(sql`${t.startedOverFrom} IS NOT NULL`),
  // One active flow execution per PBI and per task target (user rule 2026-11-12); active is any status but done, failed and cancelled.
  uniqueIndex("flow_execution_active_pbi_uidx").on(t.targetPbiId).where(sql`${t.targetPbiId} IS NOT NULL AND ${t.status} NOT IN ('done', 'failed', 'cancelled')`),
  uniqueIndex("flow_execution_active_item_uidx").on(t.targetItemId).where(sql`${t.targetItemId} IS NOT NULL AND ${t.status} NOT IN ('done', 'failed', 'cancelled')`),
]);

// What the syncs raised for the flows (user decision 2026-11-09): one row per vault, trigger and subject (a bug `adoId:content`,
// a PBI `adoId`, a PR `prId`, new comments `prId:threads:comments`), with what became of it; the executions it started
// carry its id. For `ado.newPbi` the rows are also the PBIs already seen. The backend writes it.
export const flowTriggerEvent = pgTable("flow_trigger_event", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  vault: vaultName(),
  trigger: text("trigger").$type<RecordedFlowTrigger>().notNull(),
  subjectKey: text("subject_key").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(), // the backend's SyncTriggerPayload
  outcome: text("outcome").$type<FlowTriggerOutcome>().notNull(),
  detail: text("detail"), // why no flow started, when none did
  raisedAt: ts("raised_at").notNull().defaultNow(),
  claimedAt: ts("claimed_at"), // when the message running the event's flows claimed it (outcome running); a claim never finished is taken again after five minutes
  waitingFor: text("waiting_for").references((): AnyPgColumn => flowExecution.id, { onDelete: "set null" }), // outcome waiting: the execution holding the event's PBI
  waitingSince: ts("waiting_since"), // since when it waits; it ends as failed after the backend's FlowTriggers:MaxWaitDays
}, (t) => [
  uniqueIndex("flow_trigger_event_subject_key").on(t.vault, t.trigger, t.subjectKey),
  index("flow_trigger_event_waiting_idx").on(t.waitingSince).where(sql`${t.outcome} = 'waiting'`),
]);

// A mail the mail sync has seen in a connected mailbox, once per mailbox and message id (plan AD). `eml` is the raw mail, kept only while
// a New mail event may need it for its task's attachments. The backend writes it.
export const mailMessage = pgTable("mail_message", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  vault: vaultName(),
  mailboxId: text("mailbox_id").notNull(),
  messageId: text("message_id").notNull(), // the provider's own id (Gmail id, Graph id, IMAP UIDVALIDITY:UID)
  fetchKey: text("fetch_key").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }),
  subject: text("subject").notNull(),
  sender: text("sender").notNull(),
  receivedAt: ts("received_at").notNull(),
  status: text("status").$type<"pending" | "handled" | "failed" | "skipped">().notNull(),
  attempts: integer("attempts").notNull(),
  error: text("error"),
  eml: bytea("eml"),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("mail_message_vault_mailbox_message_key").on(t.vault, t.mailboxId, t.messageId),
  index("mail_message_vault_created_idx").on(t.vault, t.createdAt),
]);

// The vault-review agent's decisions (user decision 2026-10-03): a decided note drops out of its list tools for a while,
// and for as long as the tech-writer task it asked for is open.
export const vaultReviewDecision = pgTable("vault_review_decision", {
  id: serial("id").primaryKey(),
  vault: text("vault").notNull(), // folder name under the vaults root, e.g. work-projects
  path: text("path").notNull(), // relative to the vault root
  recordId: text("record_id"), // a register record (WWW/KI/OQ id) in the note at `path`; null for a decision on the note
  action: vaultReviewAction("action").notNull(),
  reasons: text("reasons").notNull(),
  noteMtime: ts("note_mtime").notNull(), // the note's mtime when decided: a later change brings it back
  taskId: text("task_id"), // the tech-writer task an `actualize` created
  runId: bigint("run_id", { mode: "number" }).notNull(), // no foreign key, like vault_note_write
  decidedAt: ts("decided_at").notNull().defaultNow(),
}, (t) => [index("vault_review_decision_note_idx").on(t.vault, t.path)]);

// Code review (user decision 2026-10-02): the ADO pull requests the Settings user reviews, PowerLoom's review of each, and the
// review's comments with the user's answers. ADO is never written; comments live here only.

export const pullRequest = pgTable("pull_request", {
  id: integer("id").primaryKey(), // ADO pull request id
  repoId: text("repo_id").notNull(),
  repoName: text("repo_name").notNull(),
  title: text("title").notNull(),
  descriptionMd: text("description_md"),
  author: text("author"),
  sourceRef: text("source_ref").notNull(),
  targetRef: text("target_ref").notNull(),
  sourceCommit: text("source_commit").notNull(),
  targetCommit: text("target_commit"),
  iteration: integer("iteration").notNull().default(1), // ADO iterations = pushes; reviewed_iteration tells how many came since
  isDraft: boolean("is_draft").notNull().default(false),
  workItemIds: jsonb("work_item_ids").$type<number[]>().notNull().default([]),
  url: text("url").notNull(),
  vault: vaultName(),
  isListed: boolean("is_listed").notNull().default(true), // false once it left the user's active PRs (completed, abandoned, not a reviewer)
  origin: text("origin").notNull().default("sync"), // sync | user (an ADO PR added by its branch) | local (a branch review, no PR) | pc (a branch only on the PC; 2026-10-21)
  adoCreatedAt: ts("ado_created_at"),
  syncedAt: ts("synced_at").notNull().defaultNow(),
});

export const codeReview = pgTable("code_review", {
  prId: integer("pr_id").primaryKey().references(() => pullRequest.id),
  status: reviewStatus("status").notNull().default("active"),
  closedReason: text("closed_reason"),
  reviewedCommit: text("reviewed_commit"),
  reviewedIteration: integer("reviewed_iteration"),
  summaryMd: text("summary_md"),
  details: jsonb("details").$type<object | null>(), // Better Review's last result: mode, acceptance criteria, other reviewers, rules, tasks
  seenComments: jsonb("seen_comments").$type<string[] | null>(), // ADO comments ("thread:comment") the PR sync or a Better Review run already saw
  reviewedAt: ts("reviewed_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// What one review run concluded, kept per run so a review's versions stay readable (user decision 2026-10-21);
// code_review holds the latest. Written by Code review and Better Review (recordReviewVersion).
export const codeReviewVersion = pgTable("code_review_version", {
  id: serial("id").primaryKey(),
  prId: integer("pr_id").notNull().references(() => pullRequest.id),
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id, { onDelete: "set null" }),
  reviewedCommit: text("reviewed_commit").notNull(),
  reviewedIteration: integer("reviewed_iteration"),
  summaryMd: text("summary_md"), // null when the run gave no summary
  details: jsonb("details").$type<object | null>(), // Better Review's result after this run; null for Code review
  createdAt: createdAt(),
}, (t) => [
  index("code_review_version_pr_idx").on(t.prId, t.createdAt),
  uniqueIndex("code_review_version_run_uq").on(t.runId),
]);

// One source behind a result's claim, as the agents' Evidence: the read-log id, where that is for a reader, what it shows.
export interface ResultEvidence {
  source: string;
  ref: string;
  note: string;
  quote?: string;
}

// What one agent run produced, whatever the agent (user decision 2026-10-22): one result per run, kept as the task's
// history and rendered into the backlog vault under the task. Written by the shared write_result tool.
export const runResult = pgTable("run_result", {
  id: serial("id").primaryKey(),
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id, { onDelete: "set null" }),
  taskId: text("task_id").references(() => localItem.id, { onDelete: "set null" }),
  pbiId: integer("pbi_id").references(() => workItem.adoId, { onDelete: "set null" }), // null for a task without a PBI
  agent: text("agent").notNull(), // the agent id, e.g. better-research
  status: text("status").notNull(), // complete | partial | blocked; text, since a Postgres enum can't drop a value
  body: text("body").notNull(),
  data: jsonb("data").$type<object | null>(), // the structured result in the shape the agent's prompt asked for
  evidence: jsonb("evidence").$type<ResultEvidence[] | null>(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("run_result_run_uq").on(t.runId),
  index("run_result_task_idx").on(t.taskId, t.createdAt),
  index("run_result_pbi_idx").on(t.pbiId, t.createdAt),
]);

export const reviewComment = pgTable("review_comment", {
  id: text("id").primaryKey(), // RC-<prId>-<nnn>
  prId: integer("pr_id").notNull().references(() => pullRequest.id),
  runId: bigint("run_id", { mode: "number" }).references(() => agentRun.id),
  commit: text("commit").notNull(), // the PR commit the comment was made on; its lines and snippet are from it
  filePath: text("file_path").notNull(),
  startLine: integer("start_line").notNull(),
  endLine: integer("end_line").notNull(),
  severity: reviewSeverity("severity").notNull(),
  category: text("category"), // Better Review: business-logic, correctness, style, ...; null for Code review
  bodyMd: text("body_md").notNull(),
  codeSnippet: text("code_snippet").notNull(),
  snippetStartLine: integer("snippet_start_line").notNull(),
  status: reviewCommentStatus("status").notNull().default("open"),
  answerMd: text("answer_md"),
  answeredAt: ts("answered_at"),
  agentReplyMd: text("agent_reply_md"), // what the agent said about the answer on its next run
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("review_comment_pr_idx").on(t.prId, t.status)]);

// A work item a pull request comment links (the pull request sync records it): the review's fix task takes it with the open comments.
export const prCommentWorkItem = pgTable("pr_comment_work_item", {
  prId: integer("pr_id").notNull().references(() => pullRequest.id, { onDelete: "cascade" }),
  threadId: integer("thread_id").notNull(),
  commentId: integer("comment_id").notNull(),
  workItemId: integer("work_item_id").notNull().references((): AnyPgColumn => workItem.adoId, { onDelete: "cascade" }),
  pbiId: integer("pbi_id").notNull().references((): AnyPgColumn => workItem.adoId, { onDelete: "cascade" }), // the PR's parent PBI when the comment was synced
  givesParent: boolean("gives_parent").notNull(), // stored because of this comment: it stays under pbiId while ADO gives it no parent PowerLoom has
  createdAt: createdAt(),
}, (t) => [
  primaryKey({ columns: [t.prId, t.threadId, t.commentId, t.workItemId], name: "pr_comment_work_item_pkey" }),
  index("pr_comment_work_item_item_idx").on(t.workItemId),
  index("pr_comment_work_item_pbi_idx").on(t.pbiId),
]);

// A linked work item a review's fix task has: while the task is open, no other one takes it.
export const fixTaskWorkItem = pgTable("fix_task_work_item", {
  taskId: text("task_id").notNull().references((): AnyPgColumn => localItem.id, { onDelete: "cascade" }),
  workItemId: integer("work_item_id").notNull().references((): AnyPgColumn => workItem.adoId, { onDelete: "cascade" }),
}, (t) => [
  primaryKey({ columns: [t.taskId, t.workItemId], name: "fix_task_work_item_pkey" }),
  index("fix_task_work_item_item_idx").on(t.workItemId),
]);

// History of the removed Finish survey (user decision 2026-11-27): how the agents did and what it cost the user; nothing
// writes new rows.
export const pbiFeedback = pgTable("pbi_feedback", {
  id: serial("id").primaryKey(),
  pbiId: integer("pbi_id").notNull().references(() => workItem.adoId),
  rating: smallint("rating").notNull(), // agent performance, 1–10
  effortHours: numeric("effort_hours").notNull(), // the user's own time on the PBI
  wwwRecordId: integer("www_record_id").references(() => wwwRecord.id), // set when "what went wrong" was filled
  createdAt: createdAt(),
}, (t) => [index("pbi_feedback_pbi_idx").on(t.pbiId)]);

// WWW records PowerLoom appends to a vault's www-log.md (the www-record skill's format). The worker writes them, since only it
// writes vaults; recordId is the log's WWW-nnn once written.
export const wwwRecord = pgTable("www_record", {
  id: serial("id").primaryKey(),
  vault: text("vault").notNull(), // vault folder under the vaults root
  project: text("project").notNull(),
  title: text("title").notNull(),
  kind: text("kind").notNull(), // complaint | notice
  planned: text("planned").notNull(),
  happened: text("happened").notNull(),
  fault: text("fault").notNull(), // Human | Agent
  rootCause: text("root_cause"),
  resolution: text("resolution"),
  preventiveAction: text("preventive_action"),
  assumptions: text("assumptions"),
  source: text("source").notNull(), // what created it, e.g. "PBI-34881 finish"
  workContext: jsonb("work_context"),
  recordId: text("record_id"),
  writtenAt: ts("written_at"),
  error: text("error"),
  createdAt: createdAt(),
});

// A problem report a flow's Report desk node received (the backend's table): only the columns the report desk's write uses are mapped.
export const receivedProblemReport = pgTable("received_problem_report", {
  id: uuid("id").primaryKey(),
  status: text("status").notNull(), // refused | received | proposed | approved | dismissed
  taskId: text("task_id"),
  proposal: jsonb("proposal"),
  replyText: text("reply_text"),
});

export const guideAsset = pgTable("guide_asset", {
  id: uuid("id").primaryKey(),
  taskId: text("task_id").notNull().references(() => localItem.id, { onDelete: "restrict" }),
  vault: text("vault").notNull().references(() => vault.name, { onDelete: "restrict" }),
  name: text("name").notNull(), sha256: text("sha256").notNull(), mediaType: text("media_type").notNull().default("image/png"), content: bytea("content").notNull(), createdAt: createdAt(),
}, t => [index("guide_asset_task_idx").on(t.taskId)]);
