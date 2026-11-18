import type { MongoSeedCollectionResult } from "./models/MongoSeedCollectionResult";
import type { MongoSeedExecution } from "./models/MongoSeedExecution";

const MB = 1024 * 1024;

/** What the agent is told about a copy: per collection its status, documents and size, then how the call ended. */
export function mongoSeedText(execution: MongoSeedExecution): string {
  const lines = execution.collections.map((result, index) => `${index + 1}. ${result.collection}: ${lineOf(result)}`);

  return [...lines, endOf(execution)].join("\n");
}

function lineOf(result: MongoSeedCollectionResult): string {
  const size = `${result.documents} documents, ${sizeOf(result.bytes)}`;
  const extras = [result.replaced === undefined ? "" : `${result.replaced} existing documents ${result.status === "would copy" ? "would be" : "were"} removed first`, result.indexes === undefined ? "" : `${result.indexes} indexes`].filter((part) => part !== "");

  return [result.status === "skipped" || result.status === "failed" || result.status === "stopped" ? `${result.status}` : `${result.status} ${size}`, ...extras, result.note ?? ""].filter((part) => part !== "").join("; ");
}

function endOf(execution: MongoSeedExecution): string {
  const from = `${execution.sourceDatabase} to ${execution.targetDatabase}`;
  const total = execution.collections.reduce((sum, result) => sum + result.documents, 0);

  if (execution.stoppedBy) {
    return `Stopped early (${execution.stoppedBy}): the collections above that say copied are complete and kept; none was left half written. ${total} documents copied ${from}.`;
  }

  return execution.dryRun ? `Dry run: nothing was written to ${execution.targetDatabase}; ${total} documents would be copied ${from}.` : `Copied ${total} documents ${from}.`;
}

function sizeOf(bytes: number): string {
  return bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}
