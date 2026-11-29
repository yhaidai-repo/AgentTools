import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { ThreadEvent } from "@openai/codex-sdk";
import type { AgentEvent } from "../../models/AgentEvent";
import type { ToolDefinition } from "../../models/ToolDefinition";
import { CodexSdkRuntime } from "./CodexSdkRuntime";
import { CodexSubAgentCap } from "./CodexSubAgentCap";
import type { CodexClientFactory } from "./models/CodexClientFactory";

const usage = { input_tokens: 10, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: 1, reasoning_output_tokens: 0 };

// The `_meta` CLI 0.164.0 sends with a tool call: the calling thread, and the model reply (`itemId`) the call belongs to.
function metaOf(thread: "main" | string, reply: number) {
  const source = thread === "main" ? "user" : "subagent";

  return { callId: `exec-${thread}-${reply}`, itemId: `ctc-${thread}-${reply}`, "x-codex-turn-metadata": { thread_id: thread, thread_source: source } };
}

// Runs a run whose fake CLI makes the given tool calls on the run's own tool server, then completes its turn.
async function runCalling(calls: ReturnType<typeof metaOf>[], limits: { maxTurns: number; subAgentMaxTurns: number; maxToolCalls?: number }) {
  const home = await mkdtemp(join(tmpdir(), "codex-sub-agent-test-"));
  const outcomes: boolean[] = [];
  let handled = 0;
  const note: ToolDefinition = { name: "note", description: "Note", input: {}, handler: async () => { handled += 1; return { text: "noted" }; } };
  const factory: CodexClientFactory = (options) => {
    const server = (options.config!.mcp_servers as { agent: { url: string; http_headers: Record<string, string> } }).agent;
    const thread = {
      async runStreamed() {
        return { events: events() };
      },
    };

    async function* events(): AsyncIterable<ThreadEvent> {
      const client = new Client({ name: "fake-cli", version: "1" });

      await client.connect(new StreamableHTTPClientTransport(new URL(server.url), { requestInit: { headers: server.http_headers } }));

      for (const _meta of calls) {
        outcomes.push((await client.callTool({ name: "note", arguments: {}, _meta })).isError === true);
      }

      await client.close();
      yield { type: "thread.started", thread_id: "main" };
      yield { type: "item.completed", item: { id: "message", type: "agent_message", text: "done" } };
      yield { type: "turn.completed", usage };
    }

    return { startThread: () => thread, resumeThread: () => thread };
  };
  const emitted: AgentEvent[] = [];

  try {
    const request = { runId: "run-1", model: { provider: "openai-codex", model: "model-test", effort: "high" as const }, systemPrompt: "system", firstMessage: "hello", tools: [note], limits: { ...limits, timeoutMs: 5000 } };

    for await (const event of new CodexSdkRuntime({ codexHome: home }, factory).run(request)) {
      emitted.push(event);
    }

    return { outcomes, handled, events: emitted };
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

test("refuses a sub-agent's calls past its cap, without running them, and leaves the other threads alone", async () => {
  const calls = [metaOf("a", 1), metaOf("a", 2), metaOf("a", 3), metaOf("b", 1), metaOf("main", 1), metaOf("main", 2), metaOf("main", 3)];
  const { outcomes, handled, events } = await runCalling(calls, { maxTurns: 10, subAgentMaxTurns: 2 });
  const turns = events.filter((event) => event.type === "sub_agent_turn").map((event) => [event.subAgentId, event.turns]);

  assert.deepEqual(outcomes, [false, false, true, false, false, false, false]);
  assert.equal(handled, 6);
  assert.deepEqual(turns, [["a", 1], ["a", 2], ["a", 3], ["b", 1]]);
});

test("counts the calls of one model reply as one turn", async () => {
  const calls = [metaOf("a", 1), metaOf("a", 1), metaOf("a", 1)];
  const { outcomes, events } = await runCalling(calls, { maxTurns: 10, subAgentMaxTurns: 1 });

  assert.deepEqual(outcomes, [false, false, false]);
  assert.equal(events.filter((event) => event.type === "sub_agent_turn").length, 1);
});

test("a sub-agent's turns and calls don't use the main run's turn limit or tool call cap", async () => {
  const calls = Array.from({ length: 6 }, (_, index) => metaOf("a", index + 1));
  const { events } = await runCalling(calls, { maxTurns: 1, subAgentMaxTurns: 50, maxToolCalls: 1 });
  const result = events.at(-1) as { reason: string; turns: number };

  assert.deepEqual([result.reason, result.turns], ["success", 1]);
});

test("tells a tool that a sub-agent made the call, never for the main thread's", () => {
  const cap = new CodexSubAgentCap(2);

  assert.deepEqual([cap.contextOf(metaOf("a", 1))?.isSubAgent, cap.contextOf(metaOf("main", 1))], [true, undefined]);
});

test("warns once when calls don't say which thread makes them, and lets them through", (t) => {
  const warn = t.mock.method(console, "warn", () => undefined);
  const cap = new CodexSubAgentCap(1);
  const unnamed = { "x-codex-turn-metadata": { thread_source: "subagent" } };
  const outcomes = [cap.admit(undefined), cap.admit({ callId: "c" }), cap.admit(unnamed)];

  assert.deepEqual(outcomes, [null, null, null]);
  assert.equal(warn.mock.callCount(), 1);
});

test("says nothing about the main thread's calls", (t) => {
  const warn = t.mock.method(console, "warn", () => undefined);

  new CodexSubAgentCap(1).admit(metaOf("main", 1));

  assert.equal(warn.mock.callCount(), 0);
});
