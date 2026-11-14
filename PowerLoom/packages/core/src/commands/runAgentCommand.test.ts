import assert from "node:assert/strict";
import { it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import { runAgentCommand } from "./runAgentCommand";

function contextRecording(calls: [string, string | undefined][]): CommandContext {
  return {
    agents: { get: async (id: string) => (id === "implementation" ? { id } : null) },
    powerloom: { runAgent: async (id: string, taskId?: string) => { calls.push([id, taskId]); return { ok: true, value: { agentId: id, openTasks: 1, message: "ok" } }; } },
  } as unknown as CommandContext;
}

it("runs the agent's open tasks, or only the task it is given", async () => {
  const calls: [string, string | undefined][] = [];

  assert.ok((await runAgentCommand.run(contextRecording(calls), { id: "implementation" })).ok);
  assert.ok((await runAgentCommand.run(contextRecording(calls), { id: "implementation", taskId: "XT-7-001" })).ok);
  assert.deepEqual(calls, [["implementation", undefined], ["implementation", "XT-7-001"]]);
});

it("refuses an agent that isn't configured and a blank task id", async () => {
  const calls: [string, string | undefined][] = [];

  assert.equal((await runAgentCommand.run(contextRecording(calls), { id: "missing" })).ok, false);
  assert.equal(runAgentCommand.input.safeParse({ id: "implementation", taskId: " " }).success, false);
  assert.deepEqual(calls, []);
});
