import type { ExecutionView } from "@/lib/views";

/** One execution in a flow's list on the Executions canvas: only what the pager needs. */
export interface ExecutionEntry {
  id: string;
  status: ExecutionView["status"];
  startedAt: string;
}
