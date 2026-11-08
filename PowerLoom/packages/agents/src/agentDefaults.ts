import { DEMONSTRATION_LABEL } from "@powerloom/core";
import type { AgentDefinition, AgentIntegrationSpec, AgentOptionSpec, AgentsGlobal } from "@agenttools/config";
import { CONFLUENCE_INTEGRATION } from "./confluenceTools";
import { AZURE_ACCESS_INTEGRATION, AZURE_INTEGRATIONS, AZURE_INTEGRATION_SPECS, READ_COSMOS_INTEGRATION, READ_MONGO_INTEGRATION, READ_SERVICE_BUS_INTEGRATION } from "./azure/azureIntegrations";
import { CHAT_AGENT_ID } from "./chat/models/ChatPrincipal";
import { READ_REPOS_INTEGRATION } from "./repos/openRepos";
import { DEVHUB_INTEGRATION } from "./devHubTools";
import { BROWSER_INTEGRATION } from "./browser/browserToolset";
import { SANDBOX_INTEGRATION } from "./sandbox/sandboxTools";
import { ADO_INTEGRATION } from "./ado/adoTools";
import { SQL_LOCAL_ADMIN_INTEGRATION } from "./sqlLocal/sqlLocalIntegration";
import { LOCAL_SQL_INTEGRATION, READ_SQL_INTEGRATION } from "./sqlTools";
import { SQL_SNAPSHOT_INTEGRATION } from "./sqlSnapshot/sqlSnapshotTools";
import { GITHUB_READ_INTEGRATION } from "./github/githubReadTools";
import { GITHUB_WRITE_INTEGRATION } from "./github/githubWriteTools";
import { GOOGLE_DRIVE_INTEGRATION } from "./googleDrive/googleDriveTools";
import { POWERLOOM_WEB_INTEGRATION } from "./webSearch/powerloomWebIntegration";
import { ESTIMATE_INTEGRATION } from "./estimate/estimateTool";
import { RESEARCH_RESULT_INTEGRATION } from "./betterResearch/ResearchResultWriter";
import { WRITE_NOTES_INTEGRATION } from "./techWriter/TechWriterWriter";
import { VAULT_REVIEW_INTEGRATION } from "./vaultReview/VaultReviewWriter";
import { WRITE_PLAN_INTEGRATION } from "./planning/PlanWriter";
import { WRITE_IMPLEMENTATION_INTEGRATION } from "./implementation/ImplementationWriter";
import { WRITE_REFINEMENT_INTEGRATION } from "./betterRefinement/RefinementWriter";
import { CODE_REVIEW_INTEGRATION } from "./codeReview/ReviewWriter";
import { BETTER_REVIEW_INTEGRATION } from "./betterReview/BetterReviewWriter";
import { DEMONSTRATION_INTEGRATION } from "./demonstration/DemonstrationWriter";
import { AUTOTEST_INTEGRATION } from "./autotest/AutotestWriter";
import { LIVE_TEST_INTEGRATION } from "./liveTest/liveTestTools";

// PowerLoom's agents with the values the user approved; AgentConfig keeps what clients saved and only fills gaps.
export const GLOBAL_DEFAULTS: AgentsGlobal = { paused: false, pausedUntil: null, dailyBudgetUsd: 10 };

// What each option does, shown next to its field in the web UI. Keys are the ones the stage code reads (numberOption).
function batchSizeOption(unit: string): AgentOptionSpec {
  return {
    key: "batchSize",
    label: `${unit} per scheduled run`,
    description: `Most ${unit.toLowerCase()} the dispatcher starts per scheduled run; the rest wait for the next one. Higher = faster throughput, more tokens per hour.`,
    min: 1,
    max: 20,
  };
}




// The caps on create_task (chaining v2), shared by every agent that has it.
const TASK_CREATION_OPTIONS: AgentOptionSpec[] = [
  {
    key: "maxDepth",
    label: "Task chain depth",
    description: "How deep a chain of agent-created tasks may go. A task the agent creates gets its own depth + 1; at the limit it hands the gap to the user instead.",
    min: 1,
    max: 6,
  },
  {
    key: "maxTasksPerRun",
    label: "Agent tasks per run",
    description: "Most tasks one run may create for agents; tasks for the user are never capped.",
    min: 1,
    max: 10,
  },
  {
    key: "maxTasksPerPbi",
    label: "Agent tasks per PBI",
    description: "Most tasks agents may create for agents on one PBI over its life. At the cap the agent must ask the user what is still open: the work may be going in circles.",
    min: 1,
    max: 50,
  },
];

// What the shared toolset reads on every agent (user decision 2026-10-14): create_task's caps and open_repo's.
const TOOLSET_OPTIONS: AgentOptionSpec[] = [
  ...TASK_CREATION_OPTIONS,
  {
    key: "maxOpenedRepos",
    label: "Repos opened per run",
    description: "Most repos of the catalog one run may add with open_repo beyond the ones attached to its task; a clone of a big repo takes minutes.",
    min: 0,
    max: 20,
  },
];

// An agent's own options first, then the toolset's it doesn't declare itself.
function withToolsetOptions(specs: AgentOptionSpec[]): AgentOptionSpec[] {
  const declared = new Set(specs.map((spec) => spec.key));

  return [...specs, ...TOOLSET_OPTIONS.filter((spec) => !declared.has(spec.key))];
}

const BETTER_RESEARCH_OPTIONS: AgentOptionSpec[] = [
  batchSizeOption("Tasks"),
  {
    key: "maxFailures",
    label: "Failures before blocking a task",
    description: "After this many failed runs, the research task is set to blocked and no longer picked.",
    min: 1,
    max: 10,
  },
  ...TASK_CREATION_OPTIONS,
  {
    key: "repoRefreshMinutes",
    label: "Repo refresh (minutes)",
    description: "A cached repo is fetched again only when its last fetch is older than this. Lower = fresher code, more git traffic.",
    min: 1,
    max: 1440,
  },
];

const BETTER_REFINEMENT_OPTIONS: AgentOptionSpec[] = [
  batchSizeOption("PBIs"),
  {
    key: "maxFailures",
    label: "Failures before skipping a PBI",
    description: "After this many failed runs on one PBI, refinement stops picking it until you prepare it again in the Backlog.",
    min: 1,
    max: 10,
  },
  ...TASK_CREATION_OPTIONS,
  {
    key: "repoRefreshMinutes",
    label: "Repo refresh (minutes)",
    description: "A cached repo is fetched again only when its last fetch is older than this. Lower = fresher code, more git traffic.",
    min: 1,
    max: 1440,
  },
];

const PLANNING_OPTIONS: AgentOptionSpec[] = [
  batchSizeOption("PBIs"),
  {
    key: "maxFailures",
    label: "Failures before blocking a planning task",
    description: "After this many failed runs, the planning task is set to blocked and no longer picked.",
    min: 1,
    max: 10,
  },
  {
    key: "repoRefreshMinutes",
    label: "Repo refresh (minutes)",
    description: "A cached repo is fetched again only when its last fetch is older than this. Lower = fresher code, more git traffic.",
    min: 1,
    max: 1440,
  },
];

const IMPLEMENTATION_OPTIONS: AgentOptionSpec[] = [
  batchSizeOption("PBIs"),
  {
    key: "maxFailures",
    label: "Failures before blocking an implementation task",
    description: "After this many failed runs, the implementation task is set to blocked and no longer picked.",
    min: 1,
    max: 10,
  },
  {
    key: "repoRefreshMinutes",
    label: "Repo refresh (minutes)",
    description: "A cached repo is fetched again only when its last fetch is older than this. Lower = fresher code, more git traffic.",
    min: 1,
    max: 1440,
  },
];

const TECH_WRITER_OPTIONS: AgentOptionSpec[] = [
  batchSizeOption("Drafts"),
  {
    key: "maxFailures",
    label: "Failures before blocking a draft's task",
    description: "After this many failed runs, the draft's tech-writer task is set to blocked and no longer picked.",
    min: 1,
    max: 10,
  },
  {
    key: "repoRefreshMinutes",
    label: "Repo refresh (minutes)",
    description: "A cached repo is fetched again only when its last fetch is older than this.",
    min: 1,
    max: 1440,
  },
];

const CODE_REVIEW_OPTIONS: AgentOptionSpec[] = [
  batchSizeOption("Reviews"),
  {
    key: "maxFailures",
    label: "Failures before blocking a review task",
    description: "After this many failed runs, the review task is set to blocked; Rerun on the review page queues a new one.",
    min: 1,
    max: 10,
  },
  {
    key: "maxDiffLines",
    label: "Changed lines reviewed per run",
    description: "Most changed lines one review covers, largest files first; the rest are listed as not reviewed in the summary. Higher = fuller reviews of big PRs, more tokens.",
    min: 200,
    max: 20000,
  },
  {
    key: "repoRefreshMinutes",
    label: "Repo refresh (minutes)",
    description: "The cached repo's default branch is fetched again only when its last fetch is older than this; the PR's own branches are always fetched.",
    min: 1,
    max: 1440,
  },
];

const BETTER_REVIEW_OPTIONS: AgentOptionSpec[] = [
  ...CODE_REVIEW_OPTIONS,
  ...TASK_CREATION_OPTIONS,
];

const VAULT_REVIEW_OPTIONS: AgentOptionSpec[] = [
  batchSizeOption("Review tasks"),
  {
    key: "maxFailures",
    label: "Failures before blocking a review task",
    description: "After this many failed runs, the review task is set to blocked; its schedule creates no new one while it waits.",
    min: 1,
    max: 10,
  },
  {
    key: "staleDays",
    label: "Review period (days)",
    description: "One period for both: a note nobody read or searched this long is offered as stale (counts only once the usage log is this old), and a note or record the agent decided on stays out of its lists this long, unless it changes.",
    min: 7,
    max: 365,
  },
  {
    key: "maxNotesPerRun",
    label: "Decisions per run",
    description: "Most notes one run keeps, removes or sends to the tech-writer; the rest wait for the next review task.",
    min: 1,
    max: 50,
  },
  {
    key: "maxLinkFixesPerRun",
    label: "Link fixes per run",
    description: "Most links one run repoints or drops.",
    min: 1,
    max: 200,
  },
  {
    key: "maxRecordsPerRun",
    label: "Register records per run",
    description: "Most open WWW/KI/OQ records one run closes or keeps; the rest wait for the next review task.",
    min: 1,
    max: 100,
  },
  {
    key: "repoRefreshMinutes",
    label: "Repo refresh (minutes)",
    description: "A cached repo is fetched again only when its last fetch is older than this.",
    min: 1,
    max: 1440,
  },
];

// Outside systems PowerLoom can give an agent tools for, and PowerLoom's own grants; each one is switched on per agent in
// its Config (user decision 2026-10-02). An agent-specific output tool carries its owner: always on there, offered to no other
// agent (user decision 2026-10-28).
const INTEGRATIONS: AgentIntegrationSpec[] = [
  {
    key: READ_REPOS_INTEGRATION,
    label: "Read repositories",
    description: "The agent may read the code of the repositories attached to its task (the PBI's, the schedule's, the PR's, the docs project's), as far as they are enabled in Settings. Code review needs it.",
  },
  {
    key: CONFLUENCE_INTEGRATION,
    label: "Confluence (read)",
    description: "The agent may read and search Confluence pages during its runs.",
  },
  {
    key: READ_SQL_INTEGRATION,
    label: "Read SQL (SQL Server)",
    description: "The agent may run read-only queries on the vault's Read SQL connections (Settings) during its runs. Whatever a query returns goes to the model provider.",
  },
  {
    key: LOCAL_SQL_INTEGRATION,
    label: "Local SQL (change a local SQL Server)",
    description: "The agent may change the vault's Local SQL databases (Settings): scripts of INSERT, UPDATE, DELETE, DDL and EXEC in one transaction, with a dry run, on a SQL Server on this PC only; it reads them with sql_query, sql_describe and sql_databases too. Off for every agent until you grant it: grant it only to an agent that is meant to write.",
  },
  {
    key: SQL_LOCAL_ADMIN_INTEGRATION,
    label: "Local SQL (provision and back up)",
    description: "The agent may start local SQL Server containers for the vault, register them as Local SQL connections, load a SQL snapshot into one, back databases up, restore, reset to the template and remove servers (sql_local_* tools; they need the sandbox service), claim a server and see who works on it so that several agents share one without replacing each other's data, and read the journal of what agents did to them. Needs Local SQL switched on in Settings. Off for every agent until you grant it: grant it only to an agent that is meant to manage local databases.",
  },
  {
    key: SQL_SNAPSHOT_INTEGRATION,
    label: "SQL snapshots (export to the vault)",
    description: "The agent may plan and export a snapshot of a database on the vault's Read SQL connections (the full schema, and the rows a manifest in the vault keeps, with secret columns scrubbed on the server) into the vault's .sql-snapshots folder. It reads with Read SQL's guards and writes only that folder. Needs a Read SQL connection.",
  },
  {
    key: GITHUB_READ_INTEGRATION,
    label: "GitHub (read)",
    description: "The agent may read the vault's GitHub repos' pull requests (with their reviews and comments), issues and CI checks during its runs (Settings → Repositories → GitHub). The code itself is Read repositories.",
  },
  {
    key: GITHUB_WRITE_INTEGRATION,
    label: "GitHub (write)",
    description: "The agent may change a GitHub repo on a branch of its own (powerloom/<task>-r<run>, from the default branch): write and commit files, push that branch and open a draft pull request. It never pushes another branch, never forces a push and never merges. The GitHub token needs Contents and Pull requests: Read and write.",
  },
  {
    key: GOOGLE_DRIVE_INTEGRATION,
    label: "Google Drive (read)",
    description: "The agent may search and read files in the Google Drive folders the vault shares with agents (Settings → Data access) during its runs. Whatever it reads goes to the model provider.",
  },
  {
    key: POWERLOOM_WEB_INTEGRATION,
    label: "PowerLoom web (search and read pages)",
    description: "The agent may search the web with search_web (PowerLoom's SearXNG, while Settings → Data access → Web search is on) and read public pages with read_web_page, PDFs and Office files too. Separate from Web access, the model provider's own search and fetch. Queries and pages go to the model provider.",
  },
  ...AZURE_INTEGRATION_SPECS,
  {
    key: DEVHUB_INTEGRATION,
    label: "DevHub (run services)",
    description: "The agent may start, inspect and stop a chain of the vault's services on the Windows host (Settings → DevHub) during its runs, e.g. a web app with the services it calls, for a test. One stack at a time; it stops when the run or chat session that started it ends.",
  },
  {
    key: BROWSER_INTEGRATION,
    label: "Browser (recorded)",
    description: "The agent may drive PowerLoom's headless browser (video, trace and screenshots per case) and send API calls with http_request, only to the vault's browser origins (Settings → Data access → Browser). Secrets are typed or filled in from DevHub without the agent seeing them. Pages go to the model provider. Agents saved with DevHub on keep the browser too.",
  },
  {
    key: SANDBOX_INTEGRATION,
    label: "Sandbox (run commands)",
    description: "The agent may run commands in an isolated Linux container of its own during its runs: its repos copied in, builds, tests, grep, scripts and git on that copy, with file edits. The container has no network and none of PowerLoom's sign-ins; nothing in it leaves it, and it is removed when the run ends. Needs Read repositories, and the sandbox service (SANDBOX_URL).",
  },
  {
    key: ADO_INTEGRATION,
    label: "Azure DevOps (read)",
    description: "The agent may read Azure DevOps with the vault's PAT (Settings → Azure DevOps): any work item with its links and comments, WIQL queries, pull requests with their reviewers, changed files and comment threads, and its PBI's Test Cases (Tested By), which are saved to the PBI as TC-<id> for later agents and chats. Pull requests need the PAT's Code (Read) scope.",
  },
  // Refinement must estimate, planning may (user decision 2026-10-18, design's grant moved to planning 2026-10-29).
  {
    key: ESTIMATE_INTEGRATION,
    label: "Give estimates",
    description: "The agent may record an estimate of its PBI with record_estimate: hours for a developer without an agent and hours for an agent implementing it. The PBI shows the latest estimate from any agent. Refinement agents must give one when this is on.",
  },
  // An agent-specific output tool belongs to the system agent that owns it (user decisions 2026-10-28 and 2026-10-29,
  // replacing 2026-10-22: granted like readers): always on there, offered to no other agent.
  {
    key: RESEARCH_RESULT_INTEGRATION,
    owner: "better-research",
    label: "Write research results",
    description: "The agent may answer its task with write_research_result: a research result item (RR) on the PBI or task, with findings, evidence and the next steps; earlier results of the task are superseded and the task is closed.",
  },
  {
    key: WRITE_NOTES_INTEGRATION,
    owner: "tech-writer",
    label: "Write vault notes",
    description: "The agent may write notes in its task's vault with write_note and record findings for the vault registers: a draft merged into the docs vault, a note actualized in place, or a docs request. The vault's AGENTS.md joins its instructions.",
  },
  {
    key: VAULT_REVIEW_INTEGRATION,
    owner: "vault-review",
    label: "Review a vault",
    description: "The agent may review its task's vault: list its stale and unlinked notes, dead links and open records, decide each (keep, remove, actualize; fix; close), and write the review summary. The decisions are applied when the run succeeds.",
  },
  {
    key: WRITE_PLAN_INTEGRATION,
    owner: "planning",
    label: "Write plans",
    description: "The agent plans its PBI, or its task when it has no PBI, with GSD in the work's worktree and stores the plan with write_plan (decisions, requirements coverage, plans by wave with tasks, the plan checker's verdict, risks and tests), or names the questions that stop it. A plan goes to a person for review; the implementation task waits behind that review.",
  },
  {
    key: WRITE_IMPLEMENTATION_INTEGRATION,
    owner: "implementation",
    label: "Write implementations",
    description: "The agent builds the approved plan of its PBI, or of its task when it has no PBI, with GSD on the work's branch in its worktree, one local commit per task, never pushed, and stores what it built with write_implementation (plans done, commits, deviations, checkpoints, the verification matrix, open UAT items). A person gets the branch to review, push and open the pull request; review changes go back to planning.",
  },
  {
    key: WRITE_REFINEMENT_INTEGRATION,
    owner: "better-refinement",
    label: "Write refinements",
    description: "The agent may refine its PBI with write_refinement (summary, scope, gaps, dependencies, repos, blockers, skills) after record_estimate when estimates are granted; the first message carries the PBI as refinement reads it. The readiness gates read the latest refinement.",
  },
  {
    key: CODE_REVIEW_INTEGRATION,
    owner: "code-review",
    label: "Review code (comments and summary)",
    description: "The agent reviews its task's pull request: the PR is checked out for the repo tools, its diff is in the first message, and add_review_comment, update_comment and write_review_summary record the review. Needs Read repositories.",
  },
  {
    key: BETTER_REVIEW_INTEGRATION,
    owner: "better-review",
    label: "Review pull requests (Better Review)",
    description: "The agent reviews its task's pull request against its PBIs, the repo's review rules and the other reviewers' threads, with follow-ups anchored to the last reviewed commit; the PR is checked out for the repo tools. Needs Read repositories.",
  },
  {
    key: DEMONSTRATION_INTEGRATION,
    owner: "demonstration",
    label: "Write demonstration guides",
    description: "Observes local or remote workflows, saves inspected screenshots and versioned guide packages, and prepares a Confluence publication handoff. Does not publish pages.",
  },
  {
    key: AUTOTEST_INTEGRATION,
    owner: "autotest",
    label: "Write test reports",
    description: "The agent proves its PBI's acceptance criteria: the test cases, plan and previous report are in the first message; write_test_report and report_bug record what it found. A report that waits for an answer sends the task back to open.",
  },
  // PowerLoom testing itself (owner, 2026-10-25): the commands against the running system, guarded to the run's own data.
  {
    key: LIVE_TEST_INTEGRATION,
    label: "PowerLoom tools (live test)",
    description: "The agent may call PowerLoom's commands against the live system: every read, on every vault, also the ones other grants gate (sql_databases, sql_describe and sql_query on every Read SQL connection, SELECT only and logged; logs_read, the services' logs; settings_get, never a secret), and the writes a test needs (create a PBI, bug, task, schedule or agent, change and delete them). It may change only what it created in the run, never starts agent runs, enables an agent or writes real vaults (so no pbi_prepare: it queues a refinement task a real agent would take), and makes tasks only of a type no enabled agent takes. Everything it created is removed when the run ends, by the generic runner (the one every agent runs on today) and by nothing else: after a crash, a restart or a deploy in the middle of a run nothing sweeps what it left, so look for [selftest] data then.",
  },
];

export const AGENT_DEFAULTS: AgentDefinition[] = [
  {
    id: "better-refinement",
    label: "Better Refinement",
    description: "Makes a PBI or a task developable: collects all its information, checks repos and affected areas in the code, test data, dependencies and blockers, and creates the tasks that close the gaps. Reads Azure DevOps only when it has the tools.",
    enabled: false,
    schedule: "15 * * * *",
    model: { provider: "anthropic", model: "claude-opus-5-5" },
    limits: { maxTurns: 60, timeoutMinutes: 20 },
    budgets: { perRunUsd: 2, dailyUsd: 5 },
    capabilities: { webAccess: true, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: true, [WRITE_REFINEMENT_INTEGRATION]: true, [POWERLOOM_WEB_INTEGRATION]: true } },
    skills: ["powerloom-refinement-checklist"],
    options: { batchSize: 2, maxFailures: 3, maxDepth: 3, maxTasksPerRun: 5, maxTasksPerPbi: 15, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(BETTER_REFINEMENT_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: ["research", "planning", "docs"],
    handles: ["refinement"],
    // Its tasks name their dependencies, and the documents it needs are linked to the PBI (user decision 2026-10-13).
    waitFor: ["linkedDocuments"],
  },
  {
    id: "better-research",
    label: "Better Research",
    description: "Answers one question with evidence: why a bug happens, how something works, whether something exists, or which options a spike has; decides who works next.",
    enabled: false,
    schedule: "45 * * * *",
    model: { provider: "anthropic", model: "claude-opus-5-5" },
    limits: { maxTurns: 80, timeoutMinutes: 30 },
    budgets: { perRunUsd: 2, dailyUsd: 5 },
    capabilities: { webAccess: true, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: false, [RESEARCH_RESULT_INTEGRATION]: true, [POWERLOOM_WEB_INTEGRATION]: true } },
    skills: ["powerloom-research-checklist"],
    options: { batchSize: 2, maxFailures: 3, maxDepth: 3, maxTasksPerRun: 5, maxTasksPerPbi: 15, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(BETTER_RESEARCH_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: ["research", "planning"],
    handles: ["research"],
    // Its tasks name their dependencies (dependsOn), so it doesn't wait for every open question on the PBI; a draft only
    // adds docs, and a stuck merge would hold it forever (user decision 2026-10-13).
    waitFor: ["linkedDocuments"],
  },
  // Replaces design (user decision 2026-10-28): it takes the planning tasks, and the design tasks created before it, and plans them with GSD in the PBI's worktree,
  // read-only on code. Opus 5.5 at effort high orchestrates; GSD's sub-agents get their models from the run's
  // .planning/config.json (planningSeed). A plan-phase takes 20+ minutes per phase (spike 2026-10-28), hence the limits.
  {
    id: "planning",
    label: "Planning",
    description: "Plans one PBI, or a task without a PBI, with GSD in the work's worktree from the PBI's refinement and research, or the task's description: decisions, requirements coverage, plans by wave with tasks, checked by the plan checker. Answers GSD's questions from the work's context with evidence and asks a person what it can't; the plan goes to a person for review, then to implementation.",
    enabled: true,
    schedule: "45 */2 * * *",
    model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" },
    limits: { maxTurns: 300, timeoutMinutes: 120 },
    budgets: { perRunUsd: 30, dailyUsd: 60 },
    capabilities: { webAccess: false, readCode: true, shell: true, subAgents: true, editCode: true, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: true, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: true, [SANDBOX_INTEGRATION]: true, [WRITE_PLAN_INTEGRATION]: true } },
    skills: ["powerloom-planning-checklist"],
    options: { batchSize: 1, maxFailures: 3, maxDepth: 3, maxTasksPerRun: 5, maxTasksPerPbi: 15, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(PLANNING_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: ["implement"],
    handles: ["planning", "design"],
    waitFor: ["humanItems", "linkedDocuments", "drafts", "otherAgentTasks"],
  },
  // Wave 3 (user decisions 2026-10-28/29): takes the `implement` task the planning agent hands on behind its review. It reads
  // the review first; an approved plan is executed by GSD on the PBI branch in the run's worktree (one local commit per
  // task, never pushed, no ship step), checked with verify-work, and handed to a person to review, push and open the pull
  // request. Opus 5.5 at effort high orchestrates; executors and verifiers get their models per run from
  // .planning/config.json (implementationSeed). Builds and tests run in the sandbox, hence its grant.
  {
    id: "implementation",
    label: "Implementation",
    description: "Builds the approved plan of one PBI, or of a task without a PBI, with GSD on the work's branch: executes each phase wave by wave with one local commit per task, verifies the work, and hands the branch with a ready pull request description to a person to review, push and open the PR. Review changes go back to planning.",
    enabled: true,
    schedule: "15 */2 * * *",
    model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" },
    limits: { maxTurns: 400, timeoutMinutes: 180 },
    budgets: { perRunUsd: 40, dailyUsd: 80 },
    capabilities: { webAccess: false, readCode: true, shell: true, subAgents: true, editCode: true, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: false, [SANDBOX_INTEGRATION]: true, [WRITE_IMPLEMENTATION_INTEGRATION]: true } },
    skills: ["powerloom-implementation-checklist"],
    options: { batchSize: 1, maxFailures: 3, maxDepth: 3, maxTasksPerRun: 5, maxTasksPerPbi: 15, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(IMPLEMENTATION_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: ["planning"],
    handles: ["implement"],
    waitFor: ["humanItems", "linkedDocuments", "otherAgentTasks"],
  },
  {
    id: "tech-writer",
    label: "Tech-writer",
    description: "Moves one vault draft per task into the docs vault: verifies it against the code, merges it into its target, deletes the draft; findings go to the user.",
    enabled: true,
    schedule: "15 */2 * * *",
    model: { provider: "anthropic", model: "claude-sonnet-5" },
    limits: { maxTurns: 40, timeoutMinutes: 15 },
    budgets: { perRunUsd: 1, dailyUsd: 3 },
    capabilities: { webAccess: false, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: false, [WRITE_NOTES_INTEGRATION]: true } },
    skills: ["powerloom-tech-writer", "powerloom-documentation"],
    options: { batchSize: 3, maxFailures: 3, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(TECH_WRITER_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: [],
    handles: ["docs"],
    waitFor: [],
  },
  // Off until the user turns it on (assumption, 2026-10-02): the first pull-requests run queues a review for every open PR.
  {
    id: "code-review",
    label: "Code review",
    description: "Reviews one pull request you review in ADO: comments on files and lines with the code, a summary; reads your answers on reruns. Never writes to ADO.",
    enabled: false,
    schedule: "*/15 * * * *",
    model: { provider: "anthropic", model: "claude-opus-5-5" },
    limits: { maxTurns: 60, timeoutMinutes: 20 },
    budgets: { perRunUsd: 3, dailyUsd: 15 },
    capabilities: { webAccess: false, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: false, [CODE_REVIEW_INTEGRATION]: true } },
    skills: ["powerloom-code-review"],
    options: { batchSize: 3, maxFailures: 2, maxDiffLines: 3000, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(CODE_REVIEW_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: [],
    handles: ["review"],
    waitFor: [],
  },
  // Takes the same review tasks as Code review (user decision 2026-10-16: a new agent; switch one off and the other on).
  // Azure DevOps (read) is on so it reads the other reviewers' threads; create_task hands open questions to research.
  {
    id: "better-review",
    label: "Better Review",
    description: "Reviews one pull request against its PBIs' goals and acceptance criteria, the business logic and the repo's own style; follows the repo's review rules, weighs the other reviewers' comments, learns decisions and lessons into the rules, asks research when unsure, and after fixes reviews only what changed since its last review. Never writes to ADO.",
    enabled: false,
    schedule: "*/15 * * * *",
    model: { provider: "anthropic", model: "claude-opus-5-5" },
    limits: { maxTurns: 80, timeoutMinutes: 30 },
    budgets: { perRunUsd: 4, dailyUsd: 20 },
    capabilities: { webAccess: false, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: true, [ESTIMATE_INTEGRATION]: false, [BETTER_REVIEW_INTEGRATION]: true } },
    skills: ["powerloom-code-review"],
    options: { batchSize: 3, maxFailures: 2, maxDiffLines: 3000, maxDepth: 2, maxTasksPerRun: 3, maxTasksPerPbi: 15, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(BETTER_REVIEW_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: ["research"],
    handles: ["review"],
    waitFor: [],
  },
  // Picks up vault-review tasks: a schedule's (one waits at a time) or one the user creates (task type since 2026-10-18).
  {
    id: "vault-review",
    label: "Vault review",
    description: "Reviews the vaults chosen in Settings: decides stale and unlinked notes (keep, remove to .trash, actualize via the tech-writer), fixes invalid links, and closes WWW/KI/OQ records the vault already settles or repeats.",
    enabled: true,
    schedule: "15 6 * * 1,4", // 15 minutes after the vault's review schedule creates its task (Monday and Thursday 06:00)
    model: { provider: "anthropic", model: "claude-sonnet-5" },
    limits: { maxTurns: 40, timeoutMinutes: 15 },
    budgets: { perRunUsd: 1, dailyUsd: 3 },
    capabilities: { webAccess: false, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: false, [VAULT_REVIEW_INTEGRATION]: true } },
    skills: ["powerloom-vault-review", "powerloom-documentation"],
    options: { batchSize: 1, maxFailures: 3, staleDays: 15, maxNotesPerRun: 10, maxLinkFixesPerRun: 30, maxRecordsPerRun: 15, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(VAULT_REVIEW_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: [],
    handles: ["vault-review"],
    waitFor: [],
  },
  // The MCP server's principal (design powerloom-mcp, 2026-10-23): what a Claude chat may read is granted here like any
  // agent's tools. PowerLoom's commands it always has; it never runs tasks (no schedule, no task types).
  {
    id: CHAT_AGENT_ID,
    label: "Chat (MCP)",
    description: "A Claude chat connected through the PowerLoom MCP server. Its reading tools (vault docs, Confluence, Read SQL, Read Azure, Azure DevOps, DevHub) are what this Config grants; PowerLoom's commands it always has. It runs no tasks; its sessions show as runs.",
    enabled: true,
    schedule: null,
    model: { provider: "anthropic", model: "claude-opus-5-5" },
    limits: { maxTurns: 1, timeoutMinutes: 1 },
    budgets: { perRunUsd: 0, dailyUsd: 0 },
    capabilities: { webAccess: false, integrations: { [READ_REPOS_INTEGRATION]: false, [CONFLUENCE_INTEGRATION]: true, [READ_SQL_INTEGRATION]: true, [LOCAL_SQL_INTEGRATION]: false, [GOOGLE_DRIVE_INTEGRATION]: true, [GITHUB_READ_INTEGRATION]: true, [AZURE_ACCESS_INTEGRATION]: true, [READ_COSMOS_INTEGRATION]: true, [READ_MONGO_INTEGRATION]: true, [READ_SERVICE_BUS_INTEGRATION]: true, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: true, [ESTIMATE_INTEGRATION]: false } },
    skills: [],
    options: {},
    optionSpecs: [],
    integrationSpecs: INTEGRATIONS,
    canAssign: [],
    handles: [],
    waitFor: [],
  },
  // Turns each recorded meeting (MT-…, from tools/audio-capture) into notes in its vault and the follow-ups it asked for;
  // off until the user turns it on (user decision 2026-10-14, stage 4 of the audio capture design).
  {
    id: "autotest",
    label: "Autotest",
    description: "Proves the acceptance criteria of a PBI or a task end to end: validates the test cases it can read or writes its own, plans the cases, runs them on a local stack with a recorded browser, reports verdicts and bugs.",
    enabled: false,
    schedule: "15 * * * *",
    model: { provider: "anthropic", model: "claude-opus-5-5" },
    limits: { maxTurns: 120, timeoutMinutes: 45 },
    budgets: { perRunUsd: 10, dailyUsd: 20 },
    // DevHub (the stack), the browser and the ADO test cases are its job (user decisions 2026-10-20, 2026-10-30).
    capabilities: { webAccess: false, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: true, [BROWSER_INTEGRATION]: true, [ADO_INTEGRATION]: true, [ESTIMATE_INTEGRATION]: false, [AUTOTEST_INTEGRATION]: true } },
    skills: ["powerloom-autotest-checklist"],
    options: { batchSize: 1, maxFailures: 3, maxDepth: 3, maxTasksPerRun: 8, maxTasksPerPbi: 20, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(BETTER_RESEARCH_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: ["research", "refinement"],
    handles: ["test"],
    waitFor: ["linkedDocuments"],
  },
];

// Same source defaults as Autotest; stored configuration remains authoritative after deployment.
const guideBase = AGENT_DEFAULTS.find(agent => agent.id === "autotest")!;
AGENT_DEFAULTS.push({
  ...guideBase,
  id: "demonstration", label: DEMONSTRATION_LABEL,
  description: "Writes demonstration guides from observed local or remote workflows, with inspected screenshots and a portable Confluence publication handoff.",
  enabled: false, schedule: null,
  model: { ...guideBase.model }, limits: { ...guideBase.limits }, budgets: { ...guideBase.budgets },
  capabilities: { webAccess: false, integrations: {
    [READ_REPOS_INTEGRATION]: true, [DEVHUB_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: true,
    [ADO_INTEGRATION]: true, [DEMONSTRATION_INTEGRATION]: true,
  } },
  skills: ["powerloom-demonstration"], handles: ["demonstration"],
  options: { ...guideBase.options }, canAssign: ["research", "refinement"], waitFor: ["linkedDocuments"],
});
