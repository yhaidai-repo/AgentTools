import type { CapabilityGroup } from "../models/CapabilityGroup";
import type { CapabilityKey } from "../models/CapabilityKey";
import type { OwnedAction } from "../models/OwnedAction";
import { actionOf } from "./ownedActions";

// The Tools tab's capability groups in their own order (user decision 2026-11-11); "Actions" (2026-11-12) holds the
// tools of owned grants, and like "Other" shows only when it has tools.
export const CAPABILITY_GROUPS: CapabilityGroup[] = [
  { key: "code", name: "Code and repos", purpose: "Read repositories and review pull requests." },
  { key: "docs", name: "Docs and vault", purpose: "Read and write vault notes, registers, Confluence and Google Drive." },
  { key: "data", name: "Data", purpose: "SQL, Azure incl. Cosmos and Service Bus, Mongo." },
  { key: "browser", name: "Browser", purpose: "Open pages, search the web and read what they show." },
  { key: "workItems", name: "Work items", purpose: "Azure DevOps, GitHub." },
  { key: "environments", name: "Environments", purpose: "DevHub, sandbox." },
  { key: "tasks", name: "Tasks and flows", purpose: "Create, hand off and follow tasks and flows." },
  { key: "findings", name: "Findings", purpose: "Record findings, what went wrong and failures." },
  { key: "actions", name: "Actions", purpose: "Tools that belong to one agent's work; always on for that agent" },
  { key: "other", name: "Other", purpose: "Tools that fit no group." },
];

// A grant names what it reaches (its label on the Config page), so its tools go by the label. Azure DevOps before
// Azure, and Report bugs before the repos ("report" holds "repo").
const SOURCE_RULES: [RegExp, CapabilityKey][] = [
  [/azure devops|github|estimate/i, "workItems"],
  [/report bugs/i, "findings"],
  [/\bsql\b|azure|cosmos|mongo|service bus/i, "data"],
  [/repositor|\brepos?\b|pull request/i, "code"],
  [/confluence|google drive|vault/i, "docs"],
  [/browser|powerloom web/i, "browser"],
  [/devhub|sandbox/i, "environments"],
];

// The sources that give many kinds of tools (every agent, the PowerLoom commands, a writer grant): their tools go by
// name, the first group whose word starts the name. A command's tool is its name with "_" for "." (task.create →
// task_create). run_command and request_document come before the tasks' "run" and "request".
const NAME_WORDS: [string, CapabilityKey][] = [
  ...words("environments", "run_command"),
  ...words("docs", "request_document"),
  ...words("tasks", "task", "flow", "hand_off", "create_task", "create_research_task", "create_question", "request", "run", "schedule", "result", "write_result", "write_plan", "write_implementation", "write_refinement"),
  ...words("docs", "fetch_document", "save_document_notes", "powerloom_vault", "vault", "register", "fact", "doc", "read_doc", "read_code_rules", "search_vault", "read_note", "write_note", "list_notes", "list_links", "list_backlinks", "list_invalid_links", "list_stale_notes", "list_unlinked_notes", "fix_link", "keep_record", "close_record", "list_register", "list_open_records", "write_demonstration", "write_support_guide", "add_guide_image", "approve_guide_image", "render_demonstration_gif"),
  ...words("findings", "record_finding", "report_failure", "finding", "www", "failure", "bug"),
  ...words("workItems", "read_attachment", "query_work_items", "read_work_item", "pbi", "get_pbi", "read_pbi", "item", "testcase", "github", "ado"),
  ...words("code", "list_repos", "read_file", "list_pull_requests", "read_pull_request", "read_pr_threads", "get_pr_diff", "add_review_comment", "write_review_summary", "assess_reviewer_comment", "repo", "review"),
  ...words("data", "sql", "mongo", "servicebus", "azure", "cosmos", "telemetry", "trace", "traces", "performance", "logs"),
  ...words("browser", "search_web", "read_web_page", "http_request", "browser"),
  ...words("environments", "list_services", "list_secret_names", "exec_command", "write_stdin", "stack", "start_stack", "stop_stack", "sandbox"),
];

/** The capability group of a tool: "actions" when an owned grant gives it, else by the grant that gives it, else by its
 *  name; "other" when none says. */
export function capabilityOf(tool: { name: string; source: string }, actions: OwnedAction[] = []): CapabilityKey {
  if (actionOf(tool, actions)) {
    return "actions";
  }

  return groupOfSource(tool.source) ?? groupOfName(tool.name) ?? "other";
}

function groupOfSource(source: string): CapabilityKey | undefined {
  return SOURCE_RULES.find(([pattern]) => pattern.test(source))?.[1];
}

function groupOfName(name: string): CapabilityKey | undefined {
  return NAME_WORDS.find(([word]) => startsWithWord(name, word))?.[1];
}

function startsWithWord(name: string, word: string): boolean {
  return name === word || name.startsWith(`${word}_`);
}

function words(group: CapabilityKey, ...names: string[]): [string, CapabilityKey][] {
  return names.map((name) => [name, group]);
}
