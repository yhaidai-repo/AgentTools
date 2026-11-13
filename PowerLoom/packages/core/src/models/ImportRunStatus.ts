import type { ImportSourceStatus } from "./ImportSourceStatus";

// The mail sync's last look at its sources (the connected mailboxes).
export interface ImportRunStatus {
  /** True once the mail sync has read a mailbox. */
  configured: boolean;
  checkedAt: string;
  sources: ImportSourceStatus[];
}
