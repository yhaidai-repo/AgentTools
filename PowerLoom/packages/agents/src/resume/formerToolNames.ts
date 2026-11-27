// Run tools an action replaced whose earlier calls the new tool takes as they are (but for the fields a tool rewrites
// itself, `replayHandler`). Only a continued run's replay reads this: no agent is offered a former name.
export const FORMER_TOOL_NAMES: ReadonlyMap<string, string> = new Map([
  ["create_task", "task_create"],
  ["list_register", "vault_registers"],
  ["list_skills", "skill_list"],
  ["read_code_rules", "codeRules_read"],
  ["read_pbi", "pbi_read"],
  ["read_ref", "ref_read"],
  ["report_failure", "failure_report"],
  ["use_skill", "skill_get"],
]);
