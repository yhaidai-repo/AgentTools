import type { ExecutionView } from "@/lib/views";

/** One execution in a flow's list on the Executions page: only what the older tab needs. */
export interface ExecutionEntry {
  id: string;
  status: ExecutionView["status"];
  startedAt: string;
}
