import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NO_OPERATIONS_SAVED, operationsViewOf, type OperationsView } from "@powerloom/core";
import { capacityFields, localSqlMemoryFields } from "./operationFields";

function viewOf(saved: Partial<OperationsView["saved"]>, env: Record<string, string | undefined> = {}): OperationsView {
  const settings = { ...NO_OPERATIONS_SAVED, ...saved };

  return operationsViewOf(settings, env);
}

describe("the global setting fields", () => {
  it("show the saved value, and the .env default as what applies while none is saved", () => {
    const [parallel, idle] = capacityFields(viewOf({ maxParallelRuns: 2 }, { MCP_IDLE_MINUTES: "10" }));

    assert.deepEqual([parallel.value, parallel.min, parallel.max], [2, 1, 4]);
    assert.deepEqual([idle.value, idle.fallback], [null, 10]);
  });

  it("never make a saved value the fallback: clearing the field goes back to the .env default", () => {
    const saved = { maxParallelRuns: 2, mcpIdleMinutes: 5, providerLimitFallbackMinutes: 20, sqlLocalMemoryMb: 8192 };
    const env = { RUNNER_MAX_PARALLEL_RUNS: "3", MCP_IDLE_MINUTES: "10", PROVIDER_LIMIT_FALLBACK_MINUTES: "90", SQL_LOCAL_MEMORY_MB: "6144" };
    const view = viewOf(saved, env);
    const fields = [capacityFields(view), localSqlMemoryFields(view)].flat();

    assert.deepEqual(fields.map((field) => field.fallback), [3, 10, 90, 6144]);
    assert.deepEqual(fields.map((field) => field.value), [2, 5, 20, 8192]);
  });

  it("name the settings the command saves, one field each", () => {
    const view = viewOf({});
    const names = [capacityFields(view), localSqlMemoryFields(view)].flat().map((field) => field.name);

    assert.deepEqual(names, ["maxParallelRuns", "mcpIdleMinutes", "providerLimitFallbackMinutes", "sqlLocalMemoryMb"]);
  });

  it("say the parallel runs hint's limit and that running tasks are never stopped", () => {
    const [parallel] = capacityFields(viewOf({}));

    assert.match(parallel.hint, /1 to 4 tasks/);
    assert.match(parallel.hint, /never stops a running task/);
  });
});
