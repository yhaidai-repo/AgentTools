/**
 * The inputs a user action's script may set on each built-in it may invoke, as reviewed (2026-11-27): none of them can
 * point outside the action's vault. An id given here names something kept inside that vault (a register record).
 * Add a name only after checking the same of it; one that can point elsewhere goes into the entry's withoutInputs.
 */
export const REVIEWED_INPUTS: Record<string, string[]> = {
  "pbi.list": ["limit", "search", "status", "vault"],
  "pbi.create": ["acceptanceCriteriaMd", "descriptionMd", "priority", "title", "type", "vault"],
  "task.list": ["kind", "limit", "period", "status", "vault"],
  "review.list": ["limit", "status", "vault"],
  "schedule.list": ["vault"],
  "flow.list": ["vault"],
  "flow.executions": ["limit", "vault"],
  "run.list": ["agent", "limit", "outcome", "period", "vault"],
  "tool.calls": ["agent", "limit", "outcome", "period", "tool", "vault"],
  "usage.summary": ["period", "vault"],
  "estimates.calibration": ["vault"],
  "access.list": ["agent", "kind", "limit", "period", "vault"],
  "failure.reports": ["agent", "limit", "period", "vault"],
  "failure.report": ["impact", "instead", "kind", "saw", "target", "tool", "vault", "workaround"],
  "agent.list": ["period", "vault"],
  "agent.global": [],
  "agent.framework": ["version"],
  "skill.list": [],
  "skill.get": ["name"],
  "vault.notes": ["limit", "period", "search", "vault", "writtenByPowerLoom"],
  "vault.usage": ["agent", "limit", "period", "vault"],
  "vault.registers": ["kind", "openOnly", "vault"],
  "vault.trash": ["vault"],
  "vault.trashRestore": ["path", "vault"],
  "vault.trashDelete": ["path", "vault"],
  "register.add": ["checkedIn", "default", "kind", "options", "project", "recheckDays", "text", "title", "vault"],
  "register.close": ["decision", "duplicateOf", "duplicateOf.id", "duplicateOf.path", "id", "path", "status", "vault"],
  "www.create": ["assumptions", "fault", "happened", "kind", "planned", "preventiveAction", "project", "resolution", "rootCause", "source", "title", "vault"],
  "fact.propose": ["checkedIn", "claim", "kind", "project", "recheckDays", "vault"],
  "codeRules.check": ["repo", "skill", "vault"],
  "codeRules.read": ["category", "path", "repos", "vault"],
  "settings.get": ["vault"],
};
