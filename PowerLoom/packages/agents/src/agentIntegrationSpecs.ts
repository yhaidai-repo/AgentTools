import type { AgentIntegrationSpec } from "@agenttools/config";
import { CONFLUENCE_INTEGRATION } from "./confluenceTools";
import { AZURE_INTEGRATION_SPECS } from "./azure/azureIntegrations";
import { READ_REPOS_INTEGRATION } from "./repos/openRepos";
import { DEVHUB_INTEGRATION } from "./devHubTools";
import { BROWSER_INTEGRATION } from "./browser/browserToolset";
import { SANDBOX_FILES_INTEGRATION, SANDBOX_INTEGRATION } from "./sandbox/sandboxTools";
import { INSPECTION_REPORT_INTEGRATION } from "./inspection/InspectionWriter";
import { ONLY_GRANTED_INTEGRATION } from "./toolset/onlyGranted";
import { ADO_INTEGRATION } from "./ado/adoTools";
import { LOCAL_MONGO_SPEC } from "./localMongo/localMongoIntegration";
import { SQL_LOCAL_ADMIN_INTEGRATION } from "./sqlLocal/sqlLocalIntegration";
import { LOCAL_SQL_INTEGRATION, READ_SQL_INTEGRATION } from "./sqlTools";
import { GITHUB_READ_INTEGRATION } from "./github/githubReadTools";
import { GITHUB_WRITE_INTEGRATION } from "./github/githubWriteTools";
import { GOOGLE_DRIVE_INTEGRATION } from "./googleDrive/googleDriveTools";
import { POWERLOOM_WEB_INTEGRATION } from "./webSearch/powerloomWebIntegration";
import { ESTIMATE_INTEGRATION } from "./estimate/estimateTool";
import { SCHEDULE_INTEGRATION } from "./workSchedule/scheduleIntegration";
import { REPORT_BUGS_INTEGRATION } from "./reportBug/reportBugsIntegration";
import { REPLY_TO_MAIL_INTEGRATION } from "./mailReply/replyToMailIntegration";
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
import { READ_CODE_RULES_INTEGRATION } from "./codeRules/readCodeRulesIntegration";
import { READ_TEST_SUITE_INTEGRATION } from "./testSuite/readTestSuiteIntegration";
import { WRITE_TEST_SUITE_INTEGRATION } from "./testSuite/writeTestSuiteIntegration";
import { COORDINATOR_TOOLS_INTEGRATION } from "./coordinator/coordinatorTools";
import { COORDINATOR_REVIEWS_INTEGRATION } from "./coordinator/reviews/coordinatorReviewTools";

// The switches Config offers every agent (and the owned ones of the system agents): see AGENT_DEFAULTS for who has which on.
// Outside systems PowerLoom can give an agent tools for, and PowerLoom's own grants; each one is switched on per agent in
// its Config (user decision 2026-10-02). An agent-specific output tool carries its owner: always on there, offered to no other
// agent (user decision 2026-10-28).
export const INTEGRATIONS: AgentIntegrationSpec[] = [
  {
    key: READ_REPOS_INTEGRATION,
    label: "Read repositories",
    description: "The agent may read the code of the repositories attached to its task (the PBI's, the schedule's, the PR's, the docs project's), as far as they are enabled in Settings. The review agent needs it.",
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
    description: "The agent may start local SQL Server containers for the vault, register them as Local SQL connections, publish a loopback port of this PC on one (localhost,port) for programs running on the PC, load a SQL snapshot into one, back databases up, restore, reset to the template and remove servers (sql_local_* tools; they need the sandbox service), claim a server and see who works on it so that several agents share one without replacing each other's data, and read the journal of what agents did to them. It also plans and exports snapshots (sql_snapshot_plan, sql_snapshot_export) of a database on the vault's Read SQL connections (the full schema, and the rows a manifest in the vault keeps, with secret columns scrubbed on the server) into the vault's .sql-snapshots folder, reading with Read SQL's guards and writing only that folder; that part needs a Read SQL connection. The provisioning tools need Local SQL switched on in Settings. Off for every agent until you grant it: grant it only to an agent that is meant to manage local databases.",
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
    description: "The agent may search and read files in the Google Drive folders the vault shares with agents (Configuration → Data → Google Drive) during its runs. Whatever it reads goes to the model provider.",
  },
  {
    key: POWERLOOM_WEB_INTEGRATION,
    label: "PowerLoom web (search and read pages)",
    description: "The agent may search the web with search_web (PowerLoom's SearXNG, while Configuration → Agents → Web search is on) and read public pages with read_web_page, PDFs and Office files too. Separate from Web access, the model provider's own search and fetch. Queries and pages go to the model provider.",
  },
  ...AZURE_INTEGRATION_SPECS,
  LOCAL_MONGO_SPEC,
  {
    key: DEVHUB_INTEGRATION,
    label: "DevHub (run services)",
    description: "The agent may start, inspect and stop a chain of the vault's services on the Windows host (Settings → DevHub) during its runs, e.g. a web app with the services it calls, for a test. One stack at a time; it stops when the run or chat session that started it ends.",
  },
  {
    key: BROWSER_INTEGRATION,
    label: "Browser (recorded)",
    description: "The agent may drive PowerLoom's headless browser (video, trace and screenshots per case) and send API calls with http_request, only to the vault's browser origins (Configuration → Agents → Browser). Secrets are typed or filled in from DevHub without the agent seeing them. Pages go to the model provider. Agents saved with DevHub on keep the browser too.",
  },
  {
    key: SANDBOX_INTEGRATION,
    label: "Sandbox (run commands)",
    description: "The agent may run commands in an isolated Linux container of its own during its runs: its repos copied in, builds, tests, grep, scripts and git on that copy, with file edits. The container has no network and none of PowerLoom's sign-ins; nothing in it leaves it, and it is removed when the run ends. Needs Read repositories, and the sandbox service (SANDBOX_URL).",
  },
  {
    key: ONLY_GRANTED_INTEGRATION,
    label: "Only granted tools (quarantine)",
    description: "The agent gets only the tools its grants give, plus write_result: none of the tools every agent has (reading docs and references, hand-off, facts, vault captures, failure reports, web documents). For an agent that reads hostile files, so that nothing in a file can steer it into a trusted channel. Off for every other agent.",
  },
  {
    key: SANDBOX_FILES_INTEGRATION,
    label: "Sandbox (files only, no network)",
    description: "The agent may open an empty sandbox with no repo and no network at all, copy an attachment into it and look inside with run_command (file, unzip -l, 7z l, tar -tvf, strings, xxd, exiftool, sha256sum). It gets no restore, no sync, no shells and no edit tools, so nothing in it can reach a package host or a feed. Unused when Sandbox (run commands) is granted too. Needs the sandbox service (SANDBOX_URL).",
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
  {
    key: SCHEDULE_INTEGRATION,
    label: "Plan the schedule",
    description: "The agent may read, forecast and save the work schedule of its task's vault (workSchedule_read, workSchedule_forecast, workSchedule_save): when each open PBI and task with an estimate gets done. Forecasting saves the estimate the run already recorded. It follows the powerloom-scheduling skill: a run set to approve automatically saves, any other asks you to apply or reject first.",
  },
  {
    key: REPORT_BUGS_INTEGRATION,
    label: "Report bugs",
    description: "The agent may report a bug it proved with bug_report: a PowerLoom bug under its PBI, linked to its task and run, that publishes the New bug event for the flows (the same path as the bug_report tool of chats). No Management task is made; a bug found by a task of a flow execution is that execution's and publishes no event. On a task without a PBI the bug is a task for you.",
  },
  {
    key: REPLY_TO_MAIL_INTEGRATION,
    label: "Reply to mail",
    description: "The agent may reply with mail_reply to the sender of the mail its task came from (a task a New mail flow made), from the mailbox that received it and only to a trusted address, one reply per mail. A run set to approve automatically sends at once; any other sends nothing and asks you with a task to edit and send the reply.",
  },
  {
    key: READ_CODE_RULES_INTEGRATION,
    label: "Read code rules",
    description: "The agent may read the vault's code rules with codeRules_read: the active rules of the repos it works on and the vault's global ones, by category, with examples; narrowed by category or by a file's path. The review, planning and implementation agents have it on by default and read the rules before they review, plan or code; give it to any other agent that works on code.",
  },
  {
    key: READ_TEST_SUITE_INTEGRATION,
    label: "Read test cases",
    description: "The agent may read the vault's saved test cases with testSuite_read: the features of the repos it tests with their counts, and the cases of the features it asks for (title, criterion, source, steps, expected result, status, last result and version), so it reuses a saved case instead of planning it again. Autotest has it on by default and also gets the repo's features in its first message; give it to any other agent that tests.",
  },
  {
    key: WRITE_TEST_SUITE_INTEGRATION,
    label: "Write test cases",
    description: "The agent may write the vault's saved test cases without running them: testSuite_add saves a case as a Draft marked as written by an agent, testSuite_update edits a case's text with a reason, and testSuite_retire takes a case out of use with a reason. Only the repos its run tests. Approving a Draft stays yours (Reviews → Test cases, or a chat), and regression runs replay only Active cases. Autotest has it on by default; give it to any other agent that writes test cases.",
  },
  // Coordinator tools are a grant of their own: starting agents (Agents it may start) and a skill's instructions are separate.
  {
    key: COORDINATOR_TOOLS_INTEGRATION,
    label: "Coordinator tools",
    description: "The agent may read the budget its run works within with execution_budget: its run's turns (approximate) and budget, its own and the shared daily budget (spent, reserved by runs in progress, limit, remaining) and the runner's free parallel slots. It sees budgets and changes none of them; the limits stay enforced as before. It may also keep records with its task: record_decision (what it decided, why, and whether it is an assumption taken without a person) and plan_update (a checklist of the work). The run page and the flow execution page show them, and the task's later runs read them. Starting agents (Agents it may start) and a coordinator skill's instructions are separate: switch those on apart.",
  },
  // The Coordinator's code-review tools are a grant of their own, apart from its tools and its skill (user decision 2026-11-30).
  {
    key: COORDINATOR_REVIEWS_INTEGRATION,
    label: "Coordinator reviews",
    description: "The agent, as the Coordinator of a flow execution, may read the code reviews of its PBI or work branch with review_read (each review's comments by severity, file, line and status, and the work items its comments link), answer a review comment in the person's place with review_answerComment (stored in PowerLoom, never posted to Azure DevOps), and start the review's fix task with review_fix: one task for the open comments, which is its worker task (its task waits for it and reads its result; an Ask flow asks the user to approve the fix agent first). Only reviews whose pull request links the execution's PBI or is on its work branch; any other is refused. Each answer and each fix task is kept in its decision log.",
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
    description: "The agent may write notes in its task's vault with write_note and record findings for the vault registers: a draft merged into the docs vault, a note actualized in place, or a docs request. The vault's AGENTS.md and the \"Vault notes PowerLoom reads\" section of its POWERLOOM.md join its instructions.",
  },
  {
    key: VAULT_REVIEW_INTEGRATION,
    owner: "vault-review",
    label: "Review a vault",
    description: "The agent may review its task's vault: list its stale and unlinked notes, dead links and open records, decide each (keep, remove, actualize; fix; close), and write the review summary. It lists records with vault_registers and notes with vault_notes, and closes a record with register_close on the vault's own evidence, the same tools chats use. The decisions are applied when the run succeeds.",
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
    description: "The agent builds the approved plan of its PBI, or of its task when it has no PBI, with GSD on the work's branch in its worktree, its commits folded into one local commit `#<id> <summary>` when the run ends, never pushed, and stores what it built with write_implementation (plans done, commits, deviations, checkpoints, the verification matrix, open UAT items). A person gets the branch to review, push and open the pull request; review changes go back to planning. It also takes a review's fix task (type fix): the PR's open comments on its source branch, one local commit `#<id> <summary>` per run, never pushed, reported with write_fix_result.",
  },
  {
    key: WRITE_REFINEMENT_INTEGRATION,
    owner: "better-refinement",
    label: "Write refinements",
    description: "The agent may refine its PBI with write_refinement (summary, scope, gaps, dependencies, repos, blockers, skills) after record_estimate when estimates are granted; the first message carries the PBI as refinement reads it. The readiness gates read the latest refinement.",
  },
  {
    key: BETTER_REVIEW_INTEGRATION,
    owner: "better-review",
    label: "Review pull requests",
    description: "The agent reviews its task's pull request against its PBIs, the repo's and the vault's global code rules (it writes new ones and suggested replies) and the other reviewers' threads, with follow-ups anchored to the last reviewed commit; the PR is checked out for the repo tools. Needs Read repositories.",
  },
  {
    key: REVIEW_CHECKS_INTEGRATION,
    label: "Run compiler and analyzer checks (Review)",
    description: "A review runs the repo's check commands (Settings → Repositories: its review checks, else its build command) in a sandbox of its own on the PR's code and on its merge base, and reports only the warnings and errors the PR adds, in the first message and in the summary. The sandbox has no network; its packages are restored from the merge base's files, never the PR's. A check that fails or times out is skipped, never a block. Needs Read repositories and the sandbox service (SANDBOX_URL); not the Sandbox grant. Off until you grant it.",
  },
  {
    key: READ_LOCAL_BRANCHES_INTEGRATION,
    label: "Read unpushed branches (Review)",
    description: "A review whose task names no pull request (a flow's review of a PBI) reviews the PBI's work branch as PowerLoom has it, even when it was never pushed: the branch is read in PowerLoom's own clone of the repo, the local copy when it has commits the remote lacks (a warning says so when the two diverged), against the base the work was built from. It is shown in Reviews as \"PowerLoom (not pushed)\"; findings stay in PowerLoom and nothing is posted to Azure DevOps. Needs Read repositories. Off until you grant it.",
  },
  {
    key: READ_PC_CHECKOUTS_INTEGRATION,
    label: "Read PC checkouts (Review, Autotest)",
    description: "Branches and edits in checkouts on this PC, read-only. A review of a PBI's work branch, and Autotest's build of a branch, also read the uncommitted edits of PowerLoom's own worktree of the branch, and the checkout the task names by its PC path (New task → PC checkout, or task_create's pcCheckout) inside the PC's repos folder: its branch is fetched from the read-only repos mount, never written, reset or checked out there. The copy whose commits include the other's is read (a warning when they diverged); uncommitted edits are read as a snapshot commit that leaves out files that look like secrets and files git ignores. Autotest builds a person's checkout through DevHub as before. Needs Read repositories (and REPOS_HOST_ROOT for the runner). Off until you grant it.",
  },
  {
    key: DEMONSTRATION_INTEGRATION,
    owner: "demonstration",
    label: "Write demonstration guides",
    description: "Observes local or remote workflows, saves inspected screenshots and versioned guide packages, and prepares a Confluence publication handoff. Does not publish pages.",
  },
  {
    key: INSPECTION_REPORT_INTEGRATION,
    owner: "inspector",
    label: "Write inspection reports",
    description: "write_result takes a fixed report form (file name and sha256, detected type, a capped contents list, a verdict of Looks safe, Suspicious, Dangerous or Can't tell, counts, at most 5 short evidence lines and a one-line summary) and refuses anything that does not fit. Readers get the report as untrusted data.",
  },
  {
    key: AUTOTEST_INTEGRATION,
    owner: "autotest",
    label: "Write test reports",
    description: "The agent proves its PBI's acceptance criteria: the test cases, plan and previous report are in the first message; write_test_report and bug_report record what it found. A report that waits for an answer sends the task back to open.",
  },
];
