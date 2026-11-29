import type { RecordedFlowTrigger } from "@powerloom/db";
import type { FlowStartedBy } from "./models/FlowStartedBy";

/** The recorded event an execution started from (flow_trigger_event). */
export interface FlowStartEvent {
  trigger: RecordedFlowTrigger;
  subjectKey: string;
  payload: Record<string, unknown>;
}

// What an event was about, for "Started by: New bug 12345": the bugs of a batch, a new PBI or ADO Task by its id, a pull request by its id, a draft by its name.
export function startedByOf(event: FlowStartEvent | null): FlowStartedBy | null {
  return event === null ? null : { trigger: event.trigger, subject: subjectOf(event) };
}

function subjectOf(event: FlowStartEvent): string {
  if (event.trigger === "ado.newBug") return bugIdsOf(event.payload).join(", ") || String(event.payload.pbiId ?? event.subjectKey);
  if (event.trigger === "mail.new") return mailSubjectOf(event.payload) ?? event.subjectKey;
  if (event.trigger === "vault.newDraft") return draftNameOf(event.payload) ?? event.subjectKey;
  if (event.trigger === "schedule") return titleOf(event.payload) ?? event.subjectKey;
  if (event.trigger === "pr.assigned" || event.trigger === "pr.newComment") return String(event.payload.prId ?? event.subjectKey);

  return event.subjectKey;
}

function mailSubjectOf(payload: Record<string, unknown>): string | null {
  const subject = (payload.mail as { subject?: unknown } | null | undefined)?.subject;

  return typeof subject === "string" && subject.trim() !== "" ? subject.trim() : null;
}

function titleOf(payload: Record<string, unknown>): string | null {
  return typeof payload.title === "string" && payload.title.trim() !== "" ? payload.title.trim() : null;
}

function draftNameOf(payload: Record<string, unknown>): string | null {
  const name = (payload.draft as { name?: unknown } | null | undefined)?.name;

  return typeof name === "string" && name.trim() !== "" ? name.trim() : null;
}

function bugIdsOf(payload: Record<string, unknown>): number[] {
  const bugs = Array.isArray(payload.bugs) ? (payload.bugs as { adoId?: unknown }[]) : [];

  return bugs.map((bug) => Number(bug.adoId)).filter((id) => Number.isInteger(id));
}
