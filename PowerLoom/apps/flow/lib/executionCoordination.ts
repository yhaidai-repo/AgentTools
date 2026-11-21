import type { UsageStore } from "@agenttools/usage";
import type { PowerLoomDb } from "@powerloom/db";
import type { ExecutionCoordinationGroup } from "@/models/ExecutionCoordinationGroup";
import type { RunView } from "./views";

export async function loadExecutionCoordination(db: PowerLoomDb, usage: UsageStore, runs: readonly RunView[]): Promise<ExecutionCoordinationGroup[]> {
  return [];
}
