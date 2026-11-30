import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { capabilityOf } from "./capabilityGroups";
import { toolSourceLabel } from "./toolSourceNames";
import { EVERY_AGENT, SEEN_IN_CALLS_ONLY } from "./toolCatalog";

const ACTIONS_SOURCE = "PowerLoom commands";

describe("capabilityOf", () => {
  it("groups a grant's tools by the grant's label", () => {
    assert.equal(capabilityOf({ name: "sql_query", source: "Read SQL (SQL Server)" }), "data");
    assert.equal(capabilityOf({ name: "sql_local_backup", source: "Local SQL (provision and back up)" }), "data");
    assert.equal(capabilityOf({ name: "servicebus_peek", source: "Read Azure" }), "azure");
    assert.equal(capabilityOf({ name: "read_work_item", source: "Azure DevOps (read)" }), "azureDevOps");
    assert.equal(capabilityOf({ name: "read_pull_request", source: "Azure DevOps (read)" }), "azureDevOps");
    assert.equal(capabilityOf({ name: "read_pr_threads", source: "Azure DevOps (read)" }), "azureDevOps");
    assert.equal(capabilityOf({ name: "read_test_cases", source: "Azure DevOps (read)" }), "azureDevOps");
    assert.equal(capabilityOf({ name: "github_push", source: "GitHub (write)" }), "github");
    assert.equal(capabilityOf({ name: "github_issues", source: "GitHub (read)" }), "github");
    assert.equal(capabilityOf({ name: "record_estimate", source: "Give estimates" }), "work");
    assert.equal(capabilityOf({ name: "read_file", source: "Read repositories" }), "code");
    assert.equal(capabilityOf({ name: "add_review_comment", source: "Review pull requests" }), "code");
    assert.equal(capabilityOf({ name: "read_confluence_page", source: "Confluence (read)" }), "confluence");
    assert.equal(capabilityOf({ name: "drive_search", source: "Google Drive (read)" }), "drive");
    assert.equal(capabilityOf({ name: "write_note", source: "Write vault notes" }), "vault");
    assert.equal(capabilityOf({ name: "list_links", source: "Review a vault" }), "vault");
    assert.equal(capabilityOf({ name: "read_code_rules", source: "Read code rules" }), "vault");
    assert.equal(capabilityOf({ name: "browser_open", source: "Browser (recorded)" }), "browser");
    assert.equal(capabilityOf({ name: "search_web", source: "PowerLoom web (search and read pages)" }), "web");
    assert.equal(capabilityOf({ name: "start_stack", source: "DevHub (run services)" }), "devhub");
    assert.equal(capabilityOf({ name: "stack_logs", source: "DevHub (run services)" }), "devhub");
    assert.equal(capabilityOf({ name: "read_file", source: "Sandbox (run commands)" }), "sandbox");
    assert.equal(capabilityOf({ name: "apply_patch", source: "Sandbox (run commands)" }), "sandbox");
    assert.equal(capabilityOf({ name: "http_request", source: "Browser (recorded)" }), "browser");
    assert.equal(capabilityOf({ name: "bug_report", source: "Report bugs" }), "work");
  });

  it("splits PowerLoom's own actions by name", () => {
    assert.equal(capabilityOf({ name: "task_create", source: ACTIONS_SOURCE }), "work");
    assert.equal(capabilityOf({ name: "task_edit", source: ACTIONS_SOURCE }), "work");
    assert.equal(capabilityOf({ name: "flow_run", source: ACTIONS_SOURCE }), "work");
    assert.equal(capabilityOf({ name: "vault_notes", source: ACTIONS_SOURCE }), "vault");
    assert.equal(capabilityOf({ name: "register_add", source: ACTIONS_SOURCE }), "vault");
    assert.equal(capabilityOf({ name: "fact_propose", source: ACTIONS_SOURCE }), "vault");
    assert.equal(capabilityOf({ name: "finding_submit", source: ACTIONS_SOURCE }), "vault");
    assert.equal(capabilityOf({ name: "www_create", source: ACTIONS_SOURCE }), "vault");
    assert.equal(capabilityOf({ name: "failure_reports", source: ACTIONS_SOURCE }), "diagnostics");
    assert.equal(capabilityOf({ name: "bug_report", source: ACTIONS_SOURCE }), "work");
    assert.equal(capabilityOf({ name: "sandbox_save_settings", source: ACTIONS_SOURCE }), "sandbox");
    assert.equal(capabilityOf({ name: "pbi_read", source: ACTIONS_SOURCE }), "work");
    assert.equal(capabilityOf({ name: "pbi_get", source: ACTIONS_SOURCE }), "work");
    assert.equal(capabilityOf({ name: "item_close", source: ACTIONS_SOURCE }), "work");
    assert.equal(capabilityOf({ name: "testcase_list", source: ACTIONS_SOURCE }), "work");
    assert.equal(capabilityOf({ name: "ref_read", source: ACTIONS_SOURCE }), "work");
    assert.equal(capabilityOf({ name: "codeRules_read", source: ACTIONS_SOURCE }), "vault");
    assert.equal(capabilityOf({ name: "pullRequests_sync", source: ACTIONS_SOURCE }), "code");
  });

  it("groups the tools every agent has by name", () => {
    assert.equal(capabilityOf({ name: "hand_off", source: EVERY_AGENT }), "work");
    assert.equal(capabilityOf({ name: "write_result", source: EVERY_AGENT }), "work");
    assert.equal(capabilityOf({ name: "read_doc", source: EVERY_AGENT }), "vault");
    assert.equal(capabilityOf({ name: "read_pbi", source: EVERY_AGENT }), "work");
    assert.equal(capabilityOf({ name: "read_attachment", source: EVERY_AGENT }), "work");
    assert.equal(capabilityOf({ name: "read_ref", source: EVERY_AGENT }), "work");
    assert.equal(capabilityOf({ name: "write_fix_result", source: EVERY_AGENT }), "work");
    assert.equal(capabilityOf({ name: "record_finding", source: EVERY_AGENT }), "vault");
    assert.equal(capabilityOf({ name: "report_failure", source: EVERY_AGENT }), "diagnostics");
    assert.equal(capabilityOf({ name: "list_repos", source: EVERY_AGENT }), "code");
    assert.equal(capabilityOf({ name: "request_document", source: EVERY_AGENT }), "work");
    assert.equal(capabilityOf({ name: "fetch_document", source: EVERY_AGENT }), "work");
    assert.equal(capabilityOf({ name: "save_document_notes", source: EVERY_AGENT }), "work");
    assert.equal(capabilityOf({ name: "azure_storage_list", source: SEEN_IN_CALLS_ONLY }), "azure");
  });

  it("puts every tool of the Azure integration in azure by its source, but the Mongo tools in data", () => {
    assert.equal(capabilityOf({ name: "applicationinsights_recommendation_list", source: "Read Azure" }), "azure");
    assert.equal(capabilityOf({ name: "monitor_workspace_log_query", source: "Read Azure" }), "azure");
    assert.equal(capabilityOf({ name: "group_list", source: "Read Azure" }), "azure");
    assert.equal(capabilityOf({ name: "cosmos_database_container_item_query", source: "Read Azure" }), "azure");
    assert.equal(capabilityOf({ name: "mongo_find", source: "Read Azure" }), "data");
    assert.equal(capabilityOf({ name: "query_work_items", source: "Azure DevOps (read)" }), "azureDevOps");
  });

  it("puts DevHub's secret names in devhub, though the browser grant gives them", () => {
    assert.equal(capabilityOf({ name: "list_secret_names", source: "Browser (recorded)" }), "devhub");
    assert.equal(capabilityOf({ name: "http_request", source: "Browser (recorded)" }), "browser");
  });

  it("puts a grant's tool seen in calls only in its group by its name", () => {
    assert.equal(capabilityOf({ name: "search_confluence", source: SEEN_IN_CALLS_ONLY }), "confluence");
    assert.equal(capabilityOf({ name: "drive_read", source: SEEN_IN_CALLS_ONLY }), "drive");
    assert.equal(capabilityOf({ name: "update_comment", source: SEEN_IN_CALLS_ONLY }), "code");
  });

  it("puts an Azure MCP tool seen in calls only in azure by its name", () => {
    assert.equal(capabilityOf({ name: "monitor_workspace_list", source: SEEN_IN_CALLS_ONLY }), "azure");
    assert.equal(capabilityOf({ name: "applicationinsights_recommendation_list", source: SEEN_IN_CALLS_ONLY }), "azure");
    assert.equal(capabilityOf({ name: "group_list", source: SEEN_IN_CALLS_ONLY }), "azure");
    assert.equal(capabilityOf({ name: "subscription_list", source: SEEN_IN_CALLS_ONLY }), "azure");
  });

  it("puts PowerLoom's own logs, traces and performance in diagnostics, not data", () => {
    assert.equal(capabilityOf({ name: "performance_read", source: ACTIONS_SOURCE }), "diagnostics");
    assert.equal(capabilityOf({ name: "telemetry_logs", source: ACTIONS_SOURCE }), "diagnostics");
    assert.equal(capabilityOf({ name: "traces_list", source: ACTIONS_SOURCE }), "diagnostics");
    assert.equal(capabilityOf({ name: "trace_get", source: ACTIONS_SOURCE }), "diagnostics");
    assert.equal(capabilityOf({ name: "logs_read", source: SEEN_IN_CALLS_ONLY }), "diagnostics");
    assert.equal(capabilityOf({ name: "run_events", source: ACTIONS_SOURCE }), "work");
  });

  it("puts every tool of an owned grant in actions, whatever its name says", () => {
    const actions = [{ key: "writeRefinement", label: "Write refinements", owner: "better-refinement", ownerName: "Refinement" }];

    assert.equal(capabilityOf({ name: "write_refinement", source: "Write refinements" }, actions), "actions");
    assert.equal(capabilityOf({ name: "write_research_result", source: "writeRefinement" }, actions), "actions");
    assert.equal(capabilityOf({ name: "write_refinement", source: "Write refinements" }), "work");
  });

  it("keeps the vault tools an owned grant lists in vault, and the owner's own outputs in actions", () => {
    const actions = [
      { key: "reviewVault", label: "Review a vault", owner: "vault-review", ownerName: "Vault review" },
      { key: "writeNotes", label: "Write vault notes", owner: "tech-writer", ownerName: "Tech-writer" },
    ];
    const upkeep = ["list_due_facts", "list_invalid_links", "list_stale_notes", "list_unlinked_notes", "request_actualization", "fix_link", "keep_note", "keep_record", "remove_note", "fact_holds", "fact_stale", "fact_unchecked", "list_links", "list_backlinks", "register_close", "vault_notes"];

    for (const name of upkeep) {
      assert.equal(capabilityOf({ name, source: "Review a vault" }, actions), "vault", name);
    }

    assert.equal(capabilityOf({ name: "vault_registers", source: "Write vault notes" }, actions), "vault");
    assert.equal(capabilityOf({ name: "write_note", source: "Write vault notes" }, actions), "actions");
    assert.equal(capabilityOf({ name: "record_finding", source: "Write vault notes" }, actions), "actions");
    assert.equal(capabilityOf({ name: "write_review_summary", source: "Review a vault" }, actions), "actions");
  });

  it("puts a user action's tool in custom actions, whatever its name says, also when only seen in calls", () => {
    assert.equal(capabilityOf({ name: "custom_sql-report", source: "Custom actions" }), "custom");
    assert.equal(capabilityOf({ name: "custom_task_sync", source: SEEN_IN_CALLS_ONLY }), "custom");
  });

  it("names the built-ins' source as PowerLoom actions on the pages, keeping the stored value", () => {
    assert.deepEqual([ACTIONS_SOURCE, toolSourceLabel(ACTIONS_SOURCE), toolSourceLabel("Custom actions")], ["PowerLoom commands", "PowerLoom actions", "Custom actions"]);
  });

  it("groups the CLIs' own tools as built-in and the management commands as administration", () => {
    assert.equal(capabilityOf({ name: "Bash", source: SEEN_IN_CALLS_ONLY }), "builtin");
    assert.equal(capabilityOf({ name: "WebFetch", source: SEEN_IN_CALLS_ONLY }), "builtin");
    assert.equal(capabilityOf({ name: "update_plan", source: SEEN_IN_CALLS_ONLY }), "builtin");
    assert.equal(capabilityOf({ name: "agent_create", source: ACTIONS_SOURCE }), "admin");
    assert.equal(capabilityOf({ name: "deadletter_replay", source: ACTIONS_SOURCE }), "admin");
    assert.equal(capabilityOf({ name: "skill_get", source: "Skills" }), "admin");
    assert.equal(capabilityOf({ name: "usage_summary", source: ACTIONS_SOURCE }), "admin");
    assert.equal(capabilityOf({ name: "agent_update", source: ACTIONS_SOURCE }), "admin");
    assert.equal(capabilityOf({ name: "search_docs", source: EVERY_AGENT }), "vault");
    assert.equal(capabilityOf({ name: "plan_update", source: "Coordinator tools" }), "work");
  });

  it("puts the session tools in work, not administration", () => {
    for (const name of ["start_agent", "send_to_agent", "agent_status", "stop_agent"]) {
      assert.equal(capabilityOf({ name, source: "Agents it may start" }), "work");
    }
  });

  // The live shape: every agent's stored offer still lists the replaced use_skill under the source "Skills", and a period without calls gives it no kind.
  it("puts the replaced use_skill in actions whatever its source and kind", () => {
    assert.equal(capabilityOf({ name: "use_skill", source: "Skills" }), "actions");
    assert.equal(capabilityOf({ name: "use_skill", source: "Skills", kind: null }), "actions");
    assert.equal(capabilityOf({ name: "use_skill", source: SEEN_IN_CALLS_ONLY, kind: "skills" }), "actions");
    assert.equal(capabilityOf({ name: "use_skill", source: EVERY_AGENT }), "actions");
  });

  it("puts a tool that fits no group in other", () => {
    assert.equal(capabilityOf({ name: "mystery_tool", source: ACTIONS_SOURCE }), "other");
    assert.equal(capabilityOf({ name: "repository_lookup", source: "Skills" }), "other");
  });

  it("puts Codex's sub-agent call in built-in", () => {
    assert.equal(capabilityOf({ name: "codex_collab_tool_call", source: "Built-in (Codex)" }), "builtin");
    assert.equal(capabilityOf({ name: "codex_collab_tool_call", source: SEEN_IN_CALLS_ONLY, kind: "other" }), "builtin");
  });

  it("puts a name seen only in the access log in the group of its kind", () => {
    const seen = (name: string, kind: string) => capabilityOf({ name, source: SEEN_IN_CALLS_ONLY, kind });

    assert.equal(seen("use_skill", "skills"), "actions");
    assert.equal(seen("cleanup", "cleanup"), "admin");
    assert.equal(seen("some_query", "sql"), "data");
    assert.equal(seen("some_read", "ado"), "azureDevOps");
    assert.equal(seen("mystery", "other"), "other");
    assert.equal(seen("mystery", "internal"), "other");
  });

  it("lets the source and the name win over the kind", () => {
    assert.equal(capabilityOf({ name: "read_pr_threads", source: "Azure DevOps (read)", kind: "docs" }), "azureDevOps");
    assert.equal(capabilityOf({ name: "task_create", source: SEEN_IN_CALLS_ONLY, kind: "docs" }), "work");
  });
});
