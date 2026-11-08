import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NO_OPERATIONS_SAVED, effectiveOperations, type OperationsView } from "@powerloom/core";
import { capacityFields, confluenceFields, localSqlMemoryFields, retentionFields } from "./operationFields";

function viewOf(saved: Partial<OperationsView["saved"]>, env: Record<string, string | undefined> = {}): OperationsView {
  const settings = { ...NO_OPERATIONS_SAVED, ...saved };

  return { saved: settings, effective: effectiveOperations(settings, env) };
}

describe("the global setting fields", () => {
  it("show the saved value, and the .env default as what applies while none is saved", () => {
    const [parallel, idle] = capacityFields(viewOf({ maxParallelRuns: 2 }, { MCP_IDLE_MINUTES: "10" }));

    assert.deepEqual([parallel.value, parallel.fallback, parallel.min, parallel.max], [2, 2, 1, 4]);
    assert.deepEqual([idle.value, idle.fallback], [null, 10]);
  });

  it("name the settings the command saves, one field each", () => {
    const view = viewOf({});
    const names = [capacityFields(view), retentionFields(view), confluenceFields(view), localSqlMemoryFields(view)].flat().map((field) => field.name);

    assert.deepEqual(names, ["maxParallelRuns", "mcpIdleMinutes", "toolCallRetentionDays", "dataAccessRetentionDays", "confluenceSite", "confluenceEmail", "sqlLocalMemoryMb"]);
  });

  it("say the parallel runs hint's limit and that running tasks are never stopped", () => {
    const [parallel] = capacityFields(viewOf({}));

    assert.match(parallel.hint, /1 to 4 tasks/);
    assert.match(parallel.hint, /never stops a running task/);
  });
});
