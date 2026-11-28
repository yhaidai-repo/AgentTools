import type { components } from "@powerloom/client";

export type ApproveReportRequest = components["schemas"]["ApproveReportRequest"];

const RECORD_TYPES = ["issue", "question", "www", "duplicate", "none"];

// What `duplicateOf` may hold (ReportApprovalRules), as an input's pattern; the spaces around it are trimmed before sending.
export const RECORD_ID_PATTERN = "\\s*(KI|OQ|WWW)-[0-9]+\\s*";

// The approve call's body from the proposal form: only the fields of the chosen type go in, so a field filled in for
// another type before switching doesn't leak into the record. The reply is left out when the author approves without one.
export function buildApproveRequest(form: FormData, withReply: boolean): ApproveReportRequest {
  const type = typeOf(form);
  const reply = withReply ? text(form, "reply") : "";

  return { record: { type, title: text(form, "title"), text: text(form, "text"), ...typeFields(type, form) }, reply: reply === "" ? null : reply };
}

export function buildReplyRequest(form: FormData): { reply: string } {
  return { reply: text(form, "reply") };
}

function typeFields(type: string, form: FormData): Record<string, unknown> {
  if (type === "question") {
    return { default: lines(form, "default"), options: lines(form, "options") };
  }

  if (type === "www") {
    return { fault: text(form, "fault"), planned: text(form, "planned"), happened: text(form, "happened") };
  }

  if (type === "duplicate") {
    return { duplicateOf: text(form, "duplicateOf") };
  }

  return {};
}

function typeOf(form: FormData): string {
  const type = text(form, "type");

  return RECORD_TYPES.includes(type) ? type : "none";
}

function text(form: FormData, name: string): string {
  const value = form.get(name);

  return typeof value === "string" ? value.trim() : "";
}

function lines(form: FormData, name: string): string[] {
  const value = form.get(name);

  return typeof value === "string" ? value.split("\n").map((line) => line.trim()).filter((line) => line !== "") : [];
}
