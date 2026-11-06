import type { FlowScheduleDraft } from "@/app/actions";

/** The schedule form's fields: a new schedule or a flow's schedule being edited. */
export interface ScheduleForm {
  id: number | null;
  name: string;
  cron: string;
  enabled: boolean;
  description: string;
  acceptanceCriteria: string;
  pbi: string | null;
  repos: string[];
}

export function draftOf(flowId: string, form: ScheduleForm): FlowScheduleDraft {
  return { id: form.id, flowId, name: form.name, cron: form.cron, enabled: form.enabled, description: form.description, acceptanceCriteria: form.acceptanceCriteria, pbi: form.pbi, repos: form.repos };
}
