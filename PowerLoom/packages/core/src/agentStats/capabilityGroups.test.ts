import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { capabilityOf } from "./capabilityGroups";
import { EVERY_AGENT, SEEN_IN_CALLS_ONLY } from "./toolCatalog";

const COMMANDS = "PowerLoom commands";

describe("capabilityOf", () => {
  it("groups a grant's tools by the grant's label", () => {
    assert.equal(capabilityOf({ name: "sql_query", source: "Read SQL (SQL Server)" }), "data");
    assert.equal(capabilityOf({ name: "sql_local_backup", source: "Local SQL (provision and back up)" }), "data");
    assert.equal(capabilityOf({ name: "servicebus_peek", source: "Read Azure" }), "azure");
    assert.equal(capabilityOf({ name: "read_work_item", source: "Azure DevOps (read)" }), "workItems");
    assert.equal(capabilityOf({ name: "github_push", source: "GitHub (write)" }), "workItems");
    assert.equal(capabilityOf({ name: "read_file", source: "Read repositories" }), "code");
    assert.equal(capabilityOf({ name: "add_review_comment", source: "Review pull requests (Better Review)" }), "code");
    assert.equal(capabilityOf({ name: "read_confluence_page", source: "Confluence (read)" }), "docs");
    assert.equal(capabilityOf({ name: "write_note", source: "Write vault notes" }), "docs");
    assert.equal(capabilityOf({ name: "browser_open", source: "Browser (recorded)" }), "browser");
    assert.equal(capabilityOf({ name: "search_web", source: "PowerLoom web (search and read pages)" }), "browser");
    assert.equal(capabilityOf({ name: "start_stack", source: "DevHub (run services)" }), "environments");
    assert.equal(capabilityOf({ name: "read_file", source: "Sandbox (run commands)" }), "environments");
    assert.equal(capabilityOf({ name: "bug_report", source: "Report bugs" }), "findings");
  });

  it("splits PowerLoom's own commands by name", () => {
    assert.equal(capabilityOf({ name: "task_create", source: COMMANDS }), "tasks");
    assert.equal(capabilityOf({ name: "task_notes_save", source: COMMANDS }), "tasks");
    assert.equal(capabilityOf({ name: "flow_run", source: COMMANDS }), "tasks");
    assert.equal(capabilityOf({ name: "vault_notes", source: COMMANDS }), "docs");
    assert.equal(capabilityOf({ name: "register_add", source: COMMANDS }), "docs");
    assert.equal(capabilityOf({ name: "finding_submit", source: COMMANDS }), "findings");
    assert.equal(capabilityOf({ name: "www_create", source: COMMANDS }), "findings");
    assert.equal(capabilityOf({ name: "failure_reports", source: COMMANDS }), "findings");
    assert.equal(capabilityOf({ name: "pbi_read", source: COMMANDS }), "workItems");
  });

  it("groups the tools every agent has by name", () => {
    assert.equal(capabilityOf({ name: "hand_off", source: EVERY_AGENT }), "tasks");
    assert.equal(capabilityOf({ name: "write_result", source: EVERY_AGENT }), "tasks");
    assert.equal(capabilityOf({ name: "read_doc", source: EVERY_AGENT }), "docs");
    assert.equal(capabilityOf({ name: "report_failure", source: EVERY_AGENT }), "findings");
    assert.equal(capabilityOf({ name: "list_repos", source: EVERY_AGENT }), "code");
    assert.equal(capabilityOf({ name: "request_document", source: EVERY_AGENT }), "docs");
    assert.equal(capabilityOf({ name: "azure_storage_list", source: SEEN_IN_CALLS_ONLY }), "azure");
  });

  it("puts every tool of the Azure integration in azure by its source, but the Mongo tools in data", () => {
    assert.equal(capabilityOf({ name: "applicationinsights_recommendation_list", source: "Read Azure" }), "azure");
    assert.equal(capabilityOf({ name: "monitor_workspace_log_query", source: "Read Azure" }), "azure");
    assert.equal(capabilityOf({ name: "group_list", source: "Read Azure" }), "azure");
    assert.equal(capabilityOf({ name: "cosmos_database_container_item_query", source: "Read Azure" }), "azure");
    assert.equal(capabilityOf({ name: "mongo_find", source: "Read Azure" }), "data");
    assert.equal(capabilityOf({ name: "query_work_items", source: "Azure DevOps (read)" }), "workItems");
  });

  it("puts an Azure MCP tool seen in calls only in azure by its name", () => {
    assert.equal(capabilityOf({ name: "monitor_workspace_list", source: SEEN_IN_CALLS_ONLY }), "azure");
    assert.equal(capabilityOf({ name: "applicationinsights_recommendation_list", source: SEEN_IN_CALLS_ONLY }), "azure");
    assert.equal(capabilityOf({ name: "group_list", source: SEEN_IN_CALLS_ONLY }), "azure");
    assert.equal(capabilityOf({ name: "subscription_list", source: SEEN_IN_CALLS_ONLY }), "azure");
  });

  it("puts PowerLoom's own logs, traces and performance in diagnostics, not data", () => {
    assert.equal(capabilityOf({ name: "performance_read", source: COMMANDS }), "diagnostics");
    assert.equal(capabilityOf({ name: "telemetry_logs", source: COMMANDS }), "diagnostics");
    assert.equal(capabilityOf({ name: "traces_list", source: COMMANDS }), "diagnostics");
    assert.equal(capabilityOf({ name: "trace_get", source: COMMANDS }), "diagnostics");
    assert.equal(capabilityOf({ name: "logs_read", source: SEEN_IN_CALLS_ONLY }), "diagnostics");
    assert.equal(capabilityOf({ name: "run_events", source: COMMANDS }), "tasks");
  });

  it("puts every tool of an owned grant in actions, whatever its name says", () => {
    const actions = [{ key: "writeRefinement", label: "Write refinements", owner: "better-refinement", ownerName: "Better Refinement" }];

    assert.equal(capabilityOf({ name: "write_refinement", source: "Write refinements" }, actions), "actions");
    assert.equal(capabilityOf({ name: "fix_link", source: "writeRefinement" }, actions), "actions");
    assert.equal(capabilityOf({ name: "write_refinement", source: "Write refinements" }), "tasks");
  });

  it("puts a tool that fits no group in other", () => {
    assert.equal(capabilityOf({ name: "settings_get", source: COMMANDS }), "other");
    assert.equal(capabilityOf({ name: "repository_lookup", source: "Skills" }), "other");
  });
});
