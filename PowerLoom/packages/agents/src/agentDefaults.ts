import { DEMONSTRATION_LABEL } from "@powerloom/core";
import type { AgentDefinition, AgentOptionSpec, AgentsGlobal } from "@agenttools/config";
import { DEFAULT_SUB_AGENT_MAX_TURNS } from "@agenttools/runtime";
import { CONFLUENCE_INTEGRATION } from "./confluenceTools";
import { COORDINATOR_TOOLS_INTEGRATION } from "./coordinator/coordinatorTools";
import { COORDINATOR_REVIEWS_INTEGRATION } from "./coordinator/reviews/coordinatorReviewTools";
import { AZURE_ACCESS_INTEGRATION, AZURE_INTEGRATIONS, READ_COSMOS_INTEGRATION, READ_MONGO_INTEGRATION, READ_SERVICE_BUS_INTEGRATION } from "./azure/azureIntegrations";
import { CHAT_AGENT_ID } from "./chat/models/ChatPrincipal";
import { READ_REPOS_INTEGRATION } from "./repos/openRepos";
import { DEVHUB_INTEGRATION } from "./devHubTools";
import { BROWSER_INTEGRATION } from "./browser/browserToolset";
import { RECORDING_OPTIONS } from "./browser/recordingSettings";
import { SANDBOX_FILES_INTEGRATION, SANDBOX_INTEGRATION } from "./sandbox/sandboxTools";
import { INSPECTION_REPORT_INTEGRATION } from "./inspection/InspectionWriter";
import { ONLY_GRANTED_INTEGRATION } from "./toolset/onlyGranted";
import { ADO_INTEGRATION } from "./ado/adoTools";
import { LOCAL_MONGO_INTEGRATION } from "./localMongo/localMongoIntegration";
import { LOCAL_SQL_INTEGRATION, READ_SQL_INTEGRATION } from "./sqlTools";
import { GITHUB_READ_INTEGRATION } from "./github/githubReadTools";
import { GOOGLE_DRIVE_INTEGRATION } from "./googleDrive/googleDriveTools";
import { POWERLOOM_WEB_INTEGRATION } from "./webSearch/powerloomWebIntegration";
import { ESTIMATE_INTEGRATION } from "./estimate/estimateTool";
import { SCHEDULE_INTEGRATION } from "./workSchedule/scheduleIntegration";
import { REPORT_BUGS_INTEGRATION } from "./reportBug/reportBugsIntegration";
import { RESEARCH_RESULT_INTEGRATION } from "./betterResearch/ResearchResultWriter";
import { WRITE_NOTES_INTEGRATION } from "./techWriter/TechWriterWriter";
import { VAULT_REVIEW_INTEGRATION } from "./vaultReview/VaultReviewWriter";
import { WRITE_PLAN_INTEGRATION } from "./planning/PlanWriter";
import { WRITE_IMPLEMENTATION_INTEGRATION } from "./implementation/ImplementationWriter";
import { WRITE_REFINEMENT_INTEGRATION } from "./betterRefinement/RefinementWriter";
import { BETTER_REVIEW_INTEGRATION } from "./betterReview/BetterReviewWriter";
import { REVIEW_CHECKS_INTEGRATION } from "./reviewChecks/reviewChecksGrant";
import { READ_LOCAL_BRANCHES_INTEGRATION } from "./betterReview/readLocalBranchesGrant";
import { READ_PC_CHECKOUTS_INTEGRATION } from "./pcCheckouts/readPcCheckoutsGrant";
import { DEMONSTRATION_INTEGRATION } from "./demonstration/DemonstrationWriter";
import { AUTOTEST_INTEGRATION } from "./autotest/AutotestWriter";
import { AUTOTEST_OPTIONS, withoutAutotestOptions } from "./autotest/autotestOptions";
import { READ_TEST_SUITE_INTEGRATION } from "./testSuite/readTestSuiteIntegration";
import { WRITE_TEST_SUITE_INTEGRATION } from "./testSuite/writeTestSuiteIntegration";
import { READ_CODE_RULES_INTEGRATION } from "./codeRules/readCodeRulesIntegration";
import { INTEGRATIONS } from "./agentIntegrationSpecs";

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




// The caps on task_create (chaining v2), shared by every agent that has it.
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

// What the shared toolset reads on every agent (user decision 2026-10-14): task_create's caps and open_repo's.
const TOOLSET_OPTIONS: AgentOptionSpec[] = [
  ...TASK_CREATION_OPTIONS,
  {
    key: "subAgentMaxTurns",
    label: "Turns per sub-agent",
    description: `Most turns each sub-agent of a run may take; they don't count against the run's max turns. A sub-agent over it is refused further tool calls and hands back what it has; the run's budget and time limit still cover all of them together. Default ${DEFAULT_SUB_AGENT_MAX_TURNS}.`,
    min: 1,
    max: 2000,
    default: DEFAULT_SUB_AGENT_MAX_TURNS,
  },
  {
    key: "maxToolCalls",
    label: "Tool calls per run (Codex)",
    description: "Most tool calls (shell, file and PowerLoom tools) a Codex run may make before it stops as at its turn limit; Codex counts its turns in messages, so this is what stops a run that only calls tools. Only the main agent's calls count: sub-agents' calls don't. Claude runs ignore it. Default 1500.",
    min: 50,
    max: 20000,
  },
  {
    key: "maxOpenedRepos",
    label: "Repos opened per run",
    description: "Most repos of the catalog one run may add with open_repo beyond the ones attached to its task; a clone of a big repo takes minutes.",
    min: 0,
    max: 20,
  },
  {
    key: "maxAgentSessionsPerRun",
    label: "Messages to agents per run",
    description: "Most messages one run may send to other agents live (start_agent and send_to_agent together); only for an agent that may start sessions with others. Default 5.",
    min: 1,
    max: 20,
    default: 5,
  },
  {
    key: "agentSessionBudgetUsd",
    label: "Dollars per agent message",
    description: "Most dollars one message to another agent may cost (never more than that agent's own per-run budget or what the asking run has left); it is counted in the asking run's budget. Default 0.5.",
    min: 0.05,
    max: 20,
    default: 0.5,
    step: 0.05,
  },
  {
    key: "agentSessionMaxTurns",
    label: "Turns per agent message",
    description: "Most turns one message to another agent may take (never more than that agent's own limit). Default 12.",
    min: 1,
    max: 100,
    default: 12,
  },
  {
    key: "agentSessionTimeoutMinutes",
    label: "Minutes per agent message",
    description: "How long one message to another agent may take, waited for or not (never more than that agent's own time limit); then it is stopped and the asking run gets a result that says it timed out. Default 5.",
    min: 1,
    max: 60,
    default: 5,
  },
];

// What a person's task step may only name through source powerloom: the keys and labels of the toolset's options.
export const TOOLSET_OPTION_NAMES: string[] = TOOLSET_OPTIONS.flatMap((spec) => [spec.key, spec.label]);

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

const BETTER_REVIEW_OPTIONS: AgentOptionSpec[] = [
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
    key: "checkCommandTimeoutMinutes",
    label: "Check command time (minutes)",
    description: "Longest one check command of the repo (its build or analyzer) may run in the review's sandbox before it is skipped. Only with the Run compiler and analyzer checks grant.",
    min: 1,
    max: 30,
  },
  {
    key: "checkTotalMinutes",
    label: "All checks time (minutes)",
    description: "Longest the review's checks may take together, copying the code, restoring packages and running every command; checks not started by then are skipped. Keep it inside the agent's run time limit.",
    min: 1,
    max: 60,
  },
  {
    key: "maxCheckFindings",
    label: "Check findings reported",
    description: "Most warnings and errors the PR adds that the review lists (errors first); the rest are counted.",
    min: 1,
    max: 200,
  },
  {
    key: "maxCheckFiles",
    label: "Changed files given to a check",
    description: "Most changed files passed to a check command that takes the changed files ({files}); the rest are not checked.",
    min: 1,
    max: 1000,
  },
  {
    key: "repoRefreshMinutes",
    label: "Repo refresh (minutes)",
    description: "The cached repo's default branch is fetched again only when its last fetch is older than this; the PR's own branches are always fetched.",
    min: 1,
    max: 1440,
  },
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
    key: "maxFactsPerRun",
    label: "Facts re-checked per run",
    description: "Most facts one run re-checks (re-dates, marks Stale or leaves unchecked); only facts past their re-check date are offered, the rest of them wait for the next review task.",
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

export const AGENT_DEFAULTS: AgentDefinition[] = [
  {
    id: "better-refinement",
    label: "Refinement",
    description: "Makes a PBI or a task developable: collects all its information, checks repos and affected areas in the code, test data, dependencies and blockers, and creates the tasks that close the gaps. Reads Azure DevOps only when it has the tools.",
    enabled: false,
    schedule: "15 * * * *",
    model: { provider: "anthropic", model: "claude-opus-5-5" },
    limits: { maxTurns: 60, timeoutMinutes: 20 },
    budgets: { perRunUsd: 2, dailyUsd: 5 },
    capabilities: { webAccess: true, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: true, [SCHEDULE_INTEGRATION]: true, [WRITE_REFINEMENT_INTEGRATION]: true, [POWERLOOM_WEB_INTEGRATION]: true } },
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
    label: "Research",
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
    capabilities: { webAccess: false, readCode: true, shell: true, subAgents: true, editCode: true, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: true, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: true, [SCHEDULE_INTEGRATION]: true, [SANDBOX_INTEGRATION]: true, [WRITE_PLAN_INTEGRATION]: true, [READ_CODE_RULES_INTEGRATION]: true } },
    skills: ["powerloom-planning-checklist"],
    options: { batchSize: 1, maxFailures: 3, maxDepth: 3, maxTasksPerRun: 5, maxTasksPerPbi: 15, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(PLANNING_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: ["implement"],
    handles: ["planning", "design"],
    waitFor: ["humanItems", "linkedDocuments", "drafts", "otherAgentTasks"],
  },
  // Wave 3 (user decisions 2026-10-28/29): takes the `implement` task the planning agent hands on behind its review. It reads
  // the review first; an approved plan is executed by GSD on the PBI branch in the run's worktree (its commits folded into
  // one `#<id> <summary>` commit when the run ends, never pushed, no ship step), checked with verify-work, and handed over as the run's approval says: to review (auto) or to a person to review,
  // push and open the pull request (ask, and outside a flow after the review). Opus 5.5 at effort high orchestrates; executors and verifiers get their models per run from
  // .planning/config.json (implementationSeed). Builds and tests run in the sandbox, hence its grant.
  {
    id: "implementation",
    label: "Implementation",
    description: "Builds the approved plan of one PBI, or of a task without a PBI, with GSD on the work's branch: executes each phase wave by wave, verifies the work, and hands over the branch, its commits folded into one `#<id> <summary>` commit: on approval auto to review (or the flow's required next step; outside a flow a person still publishes after the review), on ask, with a ready pull request description, to a person to review, push and open the PR. Plan review changes go back to planning.",
    enabled: true,
    schedule: "15 */2 * * *",
    model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" },
    limits: { maxTurns: 400, timeoutMinutes: 180 },
    budgets: { perRunUsd: 40, dailyUsd: 80 },
    capabilities: { webAccess: false, readCode: true, shell: true, subAgents: true, editCode: true, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: false, [SANDBOX_INTEGRATION]: true, [WRITE_IMPLEMENTATION_INTEGRATION]: true, [READ_CODE_RULES_INTEGRATION]: true } },
    skills: ["powerloom-implementation-checklist"],
    options: { batchSize: 1, maxFailures: 3, maxDepth: 3, maxTasksPerRun: 5, maxTasksPerPbi: 15, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(IMPLEMENTATION_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: ["planning", "review"],
    handles: ["implement", "fix"],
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
  // Azure DevOps (read) is on so it reads the other reviewers' threads; task_create hands open questions to research.
  {
    id: "better-review",
    label: "Review",
    description: "Reviews one pull request against its PBIs' goals and acceptance criteria, the business logic and the repo's own style; follows the repo's and the vault's global code rules, weighs the other reviewers' comments, learns decisions and lessons into them, asks research when unsure, and after fixes reviews only what changed since its last review. Never writes to ADO.",
    enabled: false,
    schedule: "*/15 * * * *",
    model: { provider: "anthropic", model: "claude-opus-5-5" },
    limits: { maxTurns: 80, timeoutMinutes: 30 },
    budgets: { perRunUsd: 4, dailyUsd: 20 },
    capabilities: { webAccess: false, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: true, [ESTIMATE_INTEGRATION]: false, [BETTER_REVIEW_INTEGRATION]: true, [REVIEW_CHECKS_INTEGRATION]: false, [READ_LOCAL_BRANCHES_INTEGRATION]: false, [READ_PC_CHECKOUTS_INTEGRATION]: false, [READ_CODE_RULES_INTEGRATION]: true } },
    skills: ["powerloom-code-review"],
    options: { batchSize: 3, maxFailures: 2, maxDiffLines: 3000, checkCommandTimeoutMinutes: 5, checkTotalMinutes: 12, maxCheckFindings: 30, maxCheckFiles: 200, maxDepth: 2, maxTasksPerRun: 3, maxTasksPerPbi: 15, repoRefreshMinutes: 30 },
    optionSpecs: withToolsetOptions(BETTER_REVIEW_OPTIONS),
    integrationSpecs: INTEGRATIONS,
    canAssign: ["research"],
    handles: ["review"],
    waitFor: [],
  },
  // Picks up vault-review tasks: a schedule's (one per vault, daily) or one the user creates (task type since 2026-10-18). It looks
  // once a day (user decision 2026-11-30), so batchSize covers the task of every vault: with 1 the second vault's task waited a day.
  {
    id: "vault-review",
    label: "Vault review",
    description: "Reviews the vaults chosen in Settings. It creates its tasks daily at 21:00 and takes them up at 21:15: decides stale and unlinked notes (keep, remove to .trash, actualize via the tech-writer), fixes invalid links, closes WWW/KI/OQ records the vault already settles or repeats, and re-checks the facts whose re-check date has passed.",
    enabled: true,
    schedule: "15 21 * * *", // 15 minutes after each vault's review schedule creates its task (21:00 in the vault's Work hours time zone); read in the vaults' zone (VaultReviewTime)
    model: { provider: "anthropic", model: "claude-sonnet-5" },
    limits: { maxTurns: 40, timeoutMinutes: 15 },
    budgets: { perRunUsd: 5, dailyUsd: 30 },
    capabilities: { webAccess: false, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: false, [ESTIMATE_INTEGRATION]: false, [VAULT_REVIEW_INTEGRATION]: true } },
    skills: ["powerloom-vault-review", "powerloom-documentation"],
    options: { batchSize: 5, maxFailures: 3, staleDays: 15, maxNotesPerRun: 10, maxLinkFixesPerRun: 30, maxRecordsPerRun: 15, maxFactsPerRun: 10, repoRefreshMinutes: 30 },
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
    capabilities: { webAccess: false, integrations: { [READ_REPOS_INTEGRATION]: false, [CONFLUENCE_INTEGRATION]: true, [READ_SQL_INTEGRATION]: true, [LOCAL_SQL_INTEGRATION]: false, [LOCAL_MONGO_INTEGRATION]: false, [GOOGLE_DRIVE_INTEGRATION]: true, [GITHUB_READ_INTEGRATION]: true, [AZURE_ACCESS_INTEGRATION]: true, [READ_COSMOS_INTEGRATION]: true, [READ_MONGO_INTEGRATION]: true, [READ_SERVICE_BUS_INTEGRATION]: true, [DEVHUB_INTEGRATION]: false, [ADO_INTEGRATION]: true, [ESTIMATE_INTEGRATION]: false } },
    skills: [],
    options: {},
    optionSpecs: [],
    integrationSpecs: INTEGRATIONS,
    canAssign: [],
    handles: [],
    waitFor: [],
  },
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
    capabilities: { webAccess: false, integrations: { [READ_REPOS_INTEGRATION]: true, [CONFLUENCE_INTEGRATION]: false, [READ_SQL_INTEGRATION]: false, ...AZURE_INTEGRATIONS, [DEVHUB_INTEGRATION]: true, [BROWSER_INTEGRATION]: true, [ADO_INTEGRATION]: true, [ESTIMATE_INTEGRATION]: false, [REPORT_BUGS_INTEGRATION]: true, [AUTOTEST_INTEGRATION]: true, [READ_PC_CHECKOUTS_INTEGRATION]: false, [READ_TEST_SUITE_INTEGRATION]: true, [WRITE_TEST_SUITE_INTEGRATION]: true } },
    skills: ["powerloom-autotest-checklist"],
    options: { batchSize: 1, maxFailures: 3, maxDepth: 3, maxTasksPerRun: 8, maxTasksPerPbi: 20, repoRefreshMinutes: 30, maxRegressionCasesPerRun: 12 },
    optionSpecs: withToolsetOptions([...BETTER_RESEARCH_OPTIONS, ...RECORDING_OPTIONS, ...AUTOTEST_OPTIONS]),
    integrationSpecs: INTEGRATIONS,
    canAssign: ["research", "refinement"],
    handles: ["test"],
    waitFor: ["linkedDocuments"],
  },
];

// Same source defaults as Autotest; stored configuration remains authoritative after deployment.
const guideBase = withoutAutotestOptions(AGENT_DEFAULTS.find(agent => agent.id === "autotest")!);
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

// The quarantine worker (coordinator plan, Inspector): looks inside a suspicious file in a sandbox with no network and reports in a fixed form. Its grants are the sandbox for
// files alone and write_result's report form, nothing else; after the first start it is an ordinary agent the user edits in Configuration. Run it with agent_run or a flow node, or
// let an agent with agent sessions start it. Nothing schedules it. Its one task type is its own, `inspection`: it never takes a task of a kind another agent handles.
AGENT_DEFAULTS.push({
  id: "inspector",
  label: "Inspector",
  description: "Looks inside a suspicious file (an archive or document from a PBI, a task or a mail) in a sandbox with no network, never runs it, and reports its type, contents, a verdict and the evidence in a fixed form that other agents read as untrusted data.",
  enabled: true,
  schedule: null,
  model: { provider: "anthropic", model: "claude-sonnet-5" },
  limits: { maxTurns: 30, timeoutMinutes: 15 },
  budgets: { perRunUsd: 0.5, dailyUsd: 3 },
  capabilities: { webAccess: false, integrations: { [SANDBOX_FILES_INTEGRATION]: true, [INSPECTION_REPORT_INTEGRATION]: true, [ONLY_GRANTED_INTEGRATION]: true } },
  skills: [],
  options: { maxDepth: 1, maxTasksPerRun: 1, maxTasksPerPbi: 1 },
  optionSpecs: withToolsetOptions([]),
  integrationSpecs: INTEGRATIONS,
  canAssign: [],
  handles: ["inspection"],
  waitFor: [],
});

// The shipped Coordinator (coordinator plan, stage 3b): its coordination grants (the Coordinator tools, the Coordinator reviews and the powerloom-coordination skill) and a
// list of read-only workers it may start, and no code, sandbox, browser or database write tools. After the first start it is an ordinary agent:
// the user changes whom it may start in Configuration. It takes tasks of its own type, "coordination"; nothing schedules it.
AGENT_DEFAULTS.push({
  id: "coordinator",
  label: "Coordinator",
  description: "Splits a goal into pieces, briefs other agents (in live sessions or as tasks), checks their answers against the task and reports the result, within its budget and the agents it may start; in an orchestrated flow, the agents connected to it.",
  enabled: true,
  schedule: null,
  model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" },
  limits: { maxTurns: 100, timeoutMinutes: 90 },
  budgets: { perRunUsd: 15, dailyUsd: 30 },
  capabilities: { webAccess: false, integrations: { [COORDINATOR_TOOLS_INTEGRATION]: true, [COORDINATOR_REVIEWS_INTEGRATION]: true, [SCHEDULE_INTEGRATION]: true } },
  skills: ["powerloom-coordination", "powerloom-scheduling"],
  options: { maxDepth: 3, maxTasksPerRun: 5, maxTasksPerPbi: 15, maxAgentSessionsPerRun: 10, agentSessionBudgetUsd: 2, agentSessionMaxTurns: 40, agentSessionTimeoutMinutes: 15 },
  optionSpecs: withToolsetOptions([]),
  integrationSpecs: INTEGRATIONS,
  canAssign: [],
  canStartAgents: ["better-research", "inspector"],
  handles: ["coordination"],
  waitFor: [],
});
