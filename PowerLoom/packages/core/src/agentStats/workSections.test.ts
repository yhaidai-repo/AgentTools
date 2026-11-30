import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CAPABILITY_GROUPS } from "./capabilityGroups";
import { WORK_SECTIONS, workSectionOf } from "./workSections";

const ACTIONS_SOURCE = "PowerLoom commands";

describe("workSectionOf", () => {
  it("lists the sections in order", () => {
    assert.deepEqual(WORK_SECTIONS.map((section) => section.title), ["PBIs and bugs", "Tasks", "Flows and coordination"]);
  });

  it("puts PBI, attachment, document, bug, estimate and schedule tools under PBIs and bugs", () => {
    for (const name of ["pbi_get", "read_attachment", "fetch_document", "bug_report", "record_estimate", "schedule_list", "workSchedule_read"]) {
      assert.equal(workSectionOf({ name, source: ACTIONS_SOURCE }), "pbis", name);
    }
  });

  it("puts a tool from the estimate or bug grants under PBIs and bugs whatever its name", () => {
    assert.equal(workSectionOf({ name: "mystery", source: "Give estimates" }), "pbis");
  });

  it("puts task, hand-off, item and result tools under Tasks, and a tool that fits no section too", () => {
    for (const name of ["task_create", "hand_off", "item_close", "write_result", "create_question", "mystery"]) {
      assert.equal(workSectionOf({ name, source: ACTIONS_SOURCE }), "tasks", name);
    }
  });

  it("puts flow, coordination and session tools under Flows and coordination", () => {
    for (const name of ["flow_run", "flow_executions", "resolve_item", "plan_update", "record_decision", "execution_budget", "start_agent", "send_to_agent", "agent_status", "stop_agent"]) {
      assert.equal(workSectionOf({ name, source: ACTIONS_SOURCE }), "flows", name);
    }
  });
});

describe("the capability group names", () => {
  it("are short enough for the list and the cut-off ones are renamed", () => {
    const names = CAPABILITY_GROUPS.map((group) => group.name);

    assert.ok(names.includes("Administration") && names.includes("Built-in") && names.includes("Work"));
    assert.ok(names.every((name) => name.length <= 20), names.join());
  });
});
