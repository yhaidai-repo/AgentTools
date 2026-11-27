import type { localItem } from "@powerloom/db";
import type { SessionOrigin } from "./models/SessionOrigin";

type ItemRow = typeof localItem.$inferSelect;

export const SESSION_KIND = "agent session";

/** The task row a worker's tools are built over: it is never written (an agent session makes no task), and carries only what
 *  the tools read: the caller's vault and PBI (its repos and files), a title and the message. */
export function sessionTask(origin: SessionOrigin, worker: string, message: string): ItemRow {
  const now = new Date();

  return {
    id: `agent-session-of-run-${origin.parentRunId}`,
    kind: SESSION_KIND,
    pbiId: origin.pbiId,
    flowExecutionId: null,
    parentId: null,
    title: `Agent session with ${origin.askerLabel}`,
    status: "in-progress",
    priority: null,
    assignee: `agent:${worker}`,
    body: message,
    data: null,
    resolution: null,
    heldBy: [],
    handedOnAt: null,
    attempts: 0,
    startOver: false,
    createdByRun: origin.parentRunId,
    vaultPath: null,
    vault: origin.vault,
    createdAt: now,
    updatedAt: now,
    closedAt: null,
  };
}
