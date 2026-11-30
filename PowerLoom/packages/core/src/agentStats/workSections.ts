import type { WorkSection } from "../models/WorkSection";

// The Work group's tool list in three sections, in this order (user decision 2026-11-30).
export const WORK_SECTIONS: WorkSection[] = [
  { key: "pbis", title: "PBIs and bugs" },
  { key: "tasks", title: "Tasks" },
  { key: "flows", title: "Flows and coordination" },
];

const PBI_SOURCE = /estimate|report bugs/i;

const PBI_NAMES = ["pbi", "get_pbi", "read_pbi", "read_attachment", "request_document", "fetch_document", "save_document_notes", "bug", "bug_report", "record_estimate", "estimates_calibration", "schedule", "workSchedule", "testcase", "read_ref", "ref"];

const FLOW_NAMES = ["flow", "execution_budget", "plan_update", "record_decision", "resolve_item", "start_agent", "send_to_agent", "agent_status", "stop_agent"];

/** The section of a Work tool, by its name, else by its source; a tool that fits no section is a task's. */
export function workSectionOf(tool: { name: string; source: string }): WorkSection["key"] {
  if (FLOW_NAMES.some((word) => startsWithWord(tool.name, word))) {
    return "flows";
  }

  const isPbiTool = PBI_NAMES.some((word) => startsWithWord(tool.name, word)) || PBI_SOURCE.test(tool.source);

  return isPbiTool ? "pbis" : "tasks";
}

function startsWithWord(name: string, word: string): boolean {
  return name === word || name.startsWith(`${word}_`);
}
