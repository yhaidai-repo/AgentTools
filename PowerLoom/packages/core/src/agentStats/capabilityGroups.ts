import type { CapabilityGroup } from "../models/CapabilityGroup";
import type { CapabilityKey } from "../models/CapabilityKey";
import type { OwnedAction } from "../models/OwnedAction";
import { USER_ACTION_TOOL_PREFIX } from "../userActions/userActionToolName";
import { actionOf } from "./ownedActions";

// The Tools tab's capability groups in their own order (user decision 2026-11-11; "Diagnostics", "Azure" and the vault,
// work item and environment splits 2026-11-14); "Actions" (2026-11-12) holds the tools of owned grants, and like "Other" shows only when it has tools.
export const CAPABILITY_GROUPS: CapabilityGroup[] = [
  { key: "code", name: "Code and repos", purpose: "Read repositories and review pull requests." },
  { key: "vault", name: "Vault", purpose: "PowerLoom's vault notes, registers, facts, findings, WWW records, code rules and test cases." },
  { key: "confluence", name: "Confluence", purpose: "Read and search Confluence." },
  { key: "drive", name: "Google Drive", purpose: "Read and search Google Drive." },
  { key: "data", name: "Data", purpose: "SQL and Mongo." },
  { key: "azure", name: "Azure", purpose: "Read Azure as you: App Insights, Log Analytics, metrics, Cosmos DB, Service Bus." },
  { key: "browser", name: "Browser", purpose: "Drive a real browser: open pages, click, fill forms and record what they show." },
  { key: "web", name: "PowerLoom web", purpose: "Search the public web through SearXNG, PowerLoom's own search, and read the pages it finds." },
  { key: "work", name: "Work", purpose: "PowerLoom's work: PBIs and bugs, their tasks, and the flows that run them." },
  { key: "azureDevOps", name: "Azure DevOps", purpose: "Read work items, pull requests, threads and test cases in Azure DevOps." },
  { key: "github", name: "GitHub", purpose: "Read GitHub issues, pull requests and checks." },
  { key: "sandbox", name: "Sandbox", purpose: "Run commands and edit files in the run's isolated sandbox." },
  { key: "devhub", name: "DevHub", purpose: "Start, check and stop local service stacks through DevHub, and its secret names." },
  { key: "diagnostics", name: "Diagnostics", purpose: "Read PowerLoom's own logs, traces and performance, and report its failures." },
  { key: "admin", name: "Administration", purpose: "Manage agents, skills, settings, dead letters and usage, and chat sessions." },
  { key: "builtin", name: "Built-in", purpose: "The coding CLIs' own tools (shell, files, web, sub-agents), held by the agents whose capabilities grant them." },
  { key: "custom", name: "Custom actions", purpose: "The vaults' own actions, offered where an agent's Config grants them." },
  { key: "actions", name: "Actions", purpose: "Tools that belong to one agent's work; always on for that agent" },
  { key: "other", name: "Other", purpose: "Tools that fit no group." },
];

// A grant names what it reaches (its label on the Config page), so its tools go by the label. Azure DevOps before
// Azure, and Report bugs before the repos ("report" holds "repo").
const SOURCE_RULES: [RegExp, CapabilityKey][] = [
  [/azure devops/i, "azureDevOps"],
  [/github/i, "github"],
  [/estimate|report bugs/i, "work"],
  [/\bsql\b|mongo/i, "data"],
  [/azure|cosmos|service bus/i, "azure"],
  [/repositor|\brepos?\b|pull request/i, "code"],
  [/confluence/i, "confluence"],
  [/google drive/i, "drive"],
  [/vault|code rules/i, "vault"],
  [/powerloom web/i, "web"],
  [/browser/i, "browser"],
  [/devhub/i, "devhub"],
  [/sandbox/i, "sandbox"],
];

// What is only seen in the access log (no definition, no offer) goes by the kind its rows were logged with.
const KIND_GROUPS: Record<string, CapabilityKey> = {
  sql: "data",
  mongo: "data",
  azure: "azure",
  cosmos: "azure",
  serviceBus: "azure",
  confluence: "confluence",
  googleDrive: "drive",
  browser: "browser",
  ado: "azureDevOps",
  github: "github",
  sandbox: "sandbox",
  localStack: "devhub",
  repo: "code",
  docs: "vault",
  web: "web",
  skills: "actions",
  cleanup: "admin",
};

// Tools whose service differs from the grant that gives them go by name, whatever their source: the Read Azure source
// gives the Mongo tools, which go with the other databases, and the browser grant lists DevHub's secret names. A user
// action's tool carries its prefix, so it keeps its group when it is only seen in calls.
export const BUILT_IN_TOOLS = ["Bash", "BashOutput", "KillShell", "Read", "Write", "Edit", "Glob", "Grep", "NotebookEdit", "WebFetch", "WebSearch", "TodoWrite", "Agent", "ExitPlanMode", "Skill", "ToolSearch", "SlashCommand", "shell", "local_shell", "web_search", "update_plan", "codex_collab_tool_call"];

// A tool that action replaced (use_skill, now skill_get) stays in every agent's stored offer until the agent runs again, under the
// source "Skills" and without calls in the period, so neither its source, its name nor its kind places it: it goes by its name.
const OFFERED_FORMER_TOOLS = ["use_skill"];

const NAMES_BEFORE_SOURCE: [string, CapabilityKey][] = [...words("custom", USER_ACTION_TOOL_PREFIX), ...words("data", "mongo"), ...words("builtin", ...BUILT_IN_TOOLS), ...words("devhub", "list_secret_names"), ...words("actions", ...OFFERED_FORMER_TOOLS)];

// The vault's tools that an owned grant lists (Review a vault, Write vault notes) without being that agent's own output:
// the registers and notes readers chats have too, and the review's upkeep tools. They stay in Vault, whatever grant lists them
// (user request 2026-12-01); the agent's own outputs (write_note, record_finding, write_review_summary) stay in Actions.
const VAULT_TOOLS_OF_OWNED_GRANTS = words("vault", "vault_registers", "vault_notes", "register_close", "list_links", "list_backlinks", "list_due_facts", "list_invalid_links", "list_stale_notes", "list_unlinked_notes", "request_actualization", "fix_link", "keep_note", "keep_record", "remove_note", "fact_holds", "fact_stale", "fact_unchecked");

// The sources that give many kinds of tools (every agent, the PowerLoom actions, a writer grant): their tools go by
// name, the first group whose word starts the name. An action's tool is its name with "_" for "." (task.create →
// task_create). run_command and request_document come before the tasks' "run" and "request".
const NAME_WORDS: [string, CapabilityKey][] = [
  ...words("sandbox", "run_command"),
  ...words("work", "request_document"),
  ...words("work", "task", "flow", "hand_off", "create_task", "create_research_task", "create_question", "request", "run", "schedule", "workSchedule", "result", "write_result", "write_plan", "plan_mode", "write_implementation", "write_refinement", "write_fix_result", "write_research_result", "write_test_report", "execution_budget", "plan_update", "record_decision", "resolve_item", "start_agent", "send_to_agent", "agent_status", "stop_agent"),
  ...words("vault", "powerloom_vault", "vault", "register", "fact", "doc", "read_doc", "list_docs", "search_docs", "read_code_rules", "write_note", "list_links", "list_backlinks", "list_due_facts", "list_invalid_links", "list_stale_notes", "list_unlinked_notes", "request_actualization", "fix_link", "keep_note", "keep_record", "remove_note", "list_register", "write_demonstration", "write_support_guide", "add_guide_image", "approve_guide_image", "render_demonstration_gif", "record_finding", "finding", "www", "codeRules", "testSuite"),
  ...words("confluence", "read_confluence_page", "search_confluence"),
  ...words("drive", "drive"),
  ...words("work", "read_attachment", "pbi", "get_pbi", "read_pbi", "item", "testcase", "record_estimate", "estimates_calibration", "fetch_document", "save_document_notes", "bug", "read_ref", "ref"),
  ...words("azureDevOps", "query_work_items", "read_work_item", "list_pull_requests", "read_pull_request", "read_pr_threads", "read_test_cases", "ado"),
  ...words("github", "github"),
  ...words("code", "list_repos", "read_file", "get_pr_diff", "add_review_comment", "write_review_summary", "assess_reviewer_comment", "update_comment", "repo", "review", "pullRequests"),
  ...words("data", "sql", "mongo"),
  ...words("azure", "azure", "cosmos", "servicebus", "monitor", "applicationinsights", "group", "subscription"),
  ...words("diagnostics", "logs", "telemetry", "trace", "traces", "performance", "report_failure", "failure", "tool_calls", "access_list", "problem"),
  ...words("admin", "agent", "deadletter", "skill", "settings", "operations", "sensitive", "workHours", "usage", "status", "actions_list", "chat_open", "cleanup_run", "mail_reply"),
  ...words("web", "search_web", "read_web_page"),
  ...words("browser", "http_request", "browser"),
  ...words("sandbox", "exec_command", "write_stdin", "apply_patch", "edit_file", "write_file", "sandbox"),
  ...words("devhub", "list_services", "list_secret_names", "stack", "start_stack", "stop_stack", "start_service", "stop_service", "restart_service", "switch_dependency"),
];

/** The capability group of a tool: "vault" for the vault tools an owned grant lists (VAULT_TOOLS_OF_OWNED_GRANTS), "actions" when another owned grant gives it, else by the grant that gives it, else by its
 *  name (NAMES_BEFORE_SOURCE first); "other" when none says. */
export function capabilityOf(tool: { name: string; source: string; kind?: string | null }, actions: OwnedAction[] = []): CapabilityKey {
  const pinned = groupOfName(tool.name, VAULT_TOOLS_OF_OWNED_GRANTS);

  if (pinned) {
    return pinned;
  }

  if (actionOf(tool, actions)) {
    return "actions";
  }

  return groupOfName(tool.name, NAMES_BEFORE_SOURCE) ?? groupOfSource(tool.source) ?? groupOfName(tool.name, NAME_WORDS) ?? groupOfKind(tool.kind) ?? "other";
}

function groupOfKind(kind: string | null | undefined): CapabilityKey | undefined {
  return kind ? KIND_GROUPS[kind] : undefined;
}

function groupOfSource(source: string): CapabilityKey | undefined {
  return SOURCE_RULES.find(([pattern]) => pattern.test(source))?.[1];
}

function groupOfName(name: string, nameWords: [string, CapabilityKey][]): CapabilityKey | undefined {
  return nameWords.find(([word]) => startsWithWord(name, word))?.[1];
}

function startsWithWord(name: string, word: string): boolean {
  return name === word || name.startsWith(`${word}_`);
}

function words(group: CapabilityKey, ...names: string[]): [string, CapabilityKey][] {
  return names.map((name) => [name, group]);
}
