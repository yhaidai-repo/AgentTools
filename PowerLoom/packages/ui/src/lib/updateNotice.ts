import type { UpdateStatus } from "@powerloom/core";
import type { UpdateNotice } from "../models/UpdateNotice";
import type { UpdateNoticeInput } from "../models/UpdateNoticeInput";

// A restart during an update takes a few minutes; past this, the popup says PowerLoom isn't answering.
const UNREACHABLE_AFTER_MS = 10 * 60_000;
// One failed check (a short network outage) says nothing; checks failing for an hour do.
const CHECK_FAILING_AFTER_MS = 60 * 60_000;

// A PowerLoom that stops answering while this page watches an update is restarting; otherwise the last status it sent
// stays shown. `laterCommit` / `laterProblem`: what Later was clicked for; a newer release commit or problem shows again.
export function updateNotice(input: UpdateNoticeInput): UpdateNotice {
  if (input.unreachableSinceMs !== null && input.sawUpdate) {
    return restartNotice(input.nowMs - input.unreachableSinceMs);
  }

  const { status } = input;

  if (!status) {
    return { kind: "hidden" };
  }

  switch (status.phase) {
    case "requested":
      return { kind: "requested", checkedAt: status.checkedAt, checkProblem: status.checkProblem };
    case "updating":
      return { kind: "updating", runsInProgress: status.runsInProgress };
    case "failed":
      return isPutOff(status, input.laterCommit) ? { kind: "hidden" } : { kind: "failed", message: status.message, newChoices: status.newChoices ?? [] };
    default:
      return idleNotice(status, input);
  }
}

// What minimising or closing a notice holds for: its kind and what it is about (the release, the failure's message, when the
// checks began failing), so a newer release or a new problem shows open again, while one update's stages each stay closed
// until the next stage.
export function noticeKey(notice: UpdateNotice): string {
  switch (notice.kind) {
    case "available":
      return `available:${notice.latestCommit ?? ""}`;
    case "failed":
    case "updated":
      return `${notice.kind}:${notice.message ?? ""}`;
    case "check-failing":
      return `check-failing:${notice.since}`;
    default:
      return notice.kind;
  }
}

// The popup asks more often while an update goes on.
export function isUpdateActive(notice: UpdateNotice): boolean {
  return notice.kind === "requested" || notice.kind === "updating" || notice.kind === "restarting" || notice.kind === "unreachable";
}

function restartNotice(awayMs: number): UpdateNotice {
  return awayMs >= UNREACHABLE_AFTER_MS ? { kind: "unreachable" } : { kind: "restarting" };
}

function idleNotice(status: UpdateStatus, input: UpdateNoticeInput): UpdateNotice {
  if (input.sawUpdate) {
    return { kind: "updated", message: status.message, replacedEdits: status.replacedEdits ?? [] };
  }

  if (status.available && !isPutOff(status, input.laterCommit)) {
    return { kind: "available", latestCommit: status.latestCommit, latestVersion: status.latestVersion ?? null, releaseNotes: status.releaseNotes ?? [], newChoices: status.newChoices ?? [] };
  }

  return checkFailingNotice(status, input) ?? { kind: "hidden" };
}

function isPutOff(status: UpdateStatus, laterCommit: string | null): boolean {
  return laterCommit !== null && laterCommit === status.latestCommit;
}

function checkFailingNotice(status: UpdateStatus, input: UpdateNoticeInput): UpdateNotice | null {
  const { checkProblem: problem, checkProblemSince: since } = status;

  if (!problem || !since || since === input.laterProblem) {
    return null;
  }

  return input.nowMs - Date.parse(since) >= CHECK_FAILING_AFTER_MS ? { kind: "check-failing", problem, since } : null;
}
