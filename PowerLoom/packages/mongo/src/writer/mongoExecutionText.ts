import type { MongoExecution } from "./models/MongoExecution";
import type { MongoOperationResult } from "./models/MongoOperationResult";

const SHOWN_IDS = 20;

/** What the agent is told about a run: per operation the counts (and the ids an insert gave), then whether it was kept. */
export function mongoExecutionText(execution: MongoExecution): string {
  const lines = execution.operations.map((result, index) => `${index + 1}. ${result.op} on ${result.collection}: ${countsOf(result)}${idsOf(result)}`);
  const end = execution.committed ? `Committed in ${execution.database}.` : `Dry run: rolled back, nothing was changed in ${execution.database}.`;

  return [...lines, end].join("\n");
}

function countsOf(result: MongoOperationResult): string {
  const counts = [["inserted", result.inserted], ["matched", result.matched], ["modified", result.modified], ["deleted", result.deleted]] as const;

  return counts.filter(([, count]) => count !== undefined).map(([name, count]) => `${count} ${name}`).join(", ");
}

function idsOf(result: MongoOperationResult): string {
  const ids = result.insertedIds ?? [];
  const more = (result.inserted ?? 0) > SHOWN_IDS ? `, … ${(result.inserted ?? 0) - SHOWN_IDS} more` : "";

  return ids.length === 0 ? "" : ` (ids ${ids.slice(0, SHOWN_IDS).join(", ")}${more})`;
}
