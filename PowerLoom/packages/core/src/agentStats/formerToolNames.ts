// Run tools an action replaced whose earlier calls the new tool takes as they are (but for the fields a tool rewrites
// itself, `replayHandler`). Only a continued run's replay reads this: no agent is offered a former name.
export const FORMER_TOOL_NAMES: ReadonlyMap<string, string> = new Map([
  ["close_record", "register_close"],
  ["create_task", "task_create"],
  ["list_notes", "vault_notes"],
  ["list_open_records", "vault_registers"],
  ["list_register", "vault_registers"],
  ["list_skills", "skill_list"],
  ["read_code_rules", "codeRules_read"],
  ["read_note", "read_doc"],
  ["read_pbi", "pbi_read"],
  ["read_ref", "ref_read"],
  ["report_failure", "failure_report"],
  ["search_vault", "search_docs"],
  ["use_skill", "skill_get"],
]);
