import { PERMISSION_APPROVE_OPTION, PERMISSION_FIELD } from "@powerloom/core";
import { localItem } from "@powerloom/db";
import { sql } from "drizzle-orm";
import type { PermissionDecision } from "./models/PermissionDecision";
import type { PermissionRow } from "./models/PermissionRow";

const PERSON = "human";

const OPEN_STATUSES = ["open", "in-progress"];

/** What a query reads of a permission question to decide it: only the stored form answer counts, never the title or the answer's text. */
export const PERMISSION_COLUMNS = {
  status: localItem.status,
  answeredBy: sql<string | null>`${localItem.data}->'answer'->>'by'`,
  choice: sql<string | null>`${localItem.data}->'answer'->'values'->>${PERMISSION_FIELD}::text`,
};

// Approved only by a person's own choice of Approve; a dismissal, a deletion or any other close refuses.
export function permissionDecisionOf({ status, answeredBy, choice }: PermissionRow): PermissionDecision {
  if (OPEN_STATUSES.includes(status)) {
    return "open";
  }

  const isApproved = status === "answered" && answeredBy === PERSON && choice === PERMISSION_APPROVE_OPTION;

  return isApproved ? "approved" : "rejected";
}
