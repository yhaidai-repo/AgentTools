import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { AgentEvent } from "../../models/AgentEvent";
import type { AgentRequest } from "../../models/AgentRequest";
import { FakeClaudeSdk } from "../../testSupport/FakeClaudeSdk";
import type { FakeQuery } from "../../testSupport/FakeQuery";
import { ClaudeAgentSdkRuntime } from "./ClaudeAgentSdkRuntime";
import { TOOL_SERVER_NAME } from "./toSdkTools";

const THRASH_TEXT = "Autocompact is thrashing: the context refilled to the limit within 3 turns of the previous compact, 3 times in a row.";
const THROWN = `Claude Code returned an error result: ${THRASH_TEXT}`;
const STATE_FOLDER = "D:/claude-state";
const KEPT = { id: "11111111-2222-4333-8444-555555555555", continues: null };

function request(fields: Partial<AgentRequest> = {}): AgentRequest {
  return { runId: "run-1", model: { provider: "anthropic", model: "claude-opus-5-5" }, systemPrompt: "system", firstMessage: "hello", tools: [], limits: { maxTurns: 30, timeoutMs: 5000 }, ...fields };
}

function result(fields: object): SDKMessage {
  return { type: "result", subtype: "success", is_error: false, result: "done", terminal_reason: "completed", num_turns: 1, duration_ms: 5, total_cost_usd: 1, modelUsage: {}, session_id: "s", ...fields } as unknown as SDKMessage;
}

// The running totals a result carries for its model.
function usageOf(inputTokens: number, contextWindow = 1_000_000, model = "claude-opus-5-5") {
  return { [model]: { inputTokens, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, contextWindow } };
}

function backgroundAgent(subtype: "task_started" | "task_notification"): SDKMessage {
  return { type: "system", subtype, task_id: "task-1", tool_use_id: "toolu_background", subagent_type: "probe", description: "background", is_backgrounded: true, status: "stopped", summary: "stopped" } as unknown as SDKMessage;
}

// As CLI 2.1.286 ends such a query: an error result with this terminal reason, after which the SDK throws.
function thrashing(fields: object = {}, earlier: SDKMessage[] = []): FakeQuery {
  return { messages: [...earlier, result({ is_error: true, result: THRASH_TEXT, terminal_reason: "rapid_refill_breaker", num_turns: 9, ...fields })], error: THROWN };
}

function completed(fields: object = {}): FakeQuery {
  return { messages: [result({ total_cost_usd: 2, ...fields })] };
}

function sdkAnswering(...answers: FakeQuery[]): FakeClaudeSdk {
  return new FakeClaudeSdk(TOOL_SERVER_NAME, answers);
}

async function runWith(sdk: FakeClaudeSdk, fields: Partial<AgentRequest> = {}, keepConversations = false): Promise<AgentEvent[]> {
  const runtime = new ClaudeAgentSdkRuntime(keepConversations, { sdk });
  const events: AgentEvent[] = [];

  for await (const event of runtime.run(request(fields))) {
    events.push(event);
  }

  return events;
}

function useStateFolder(folder: string | undefined): void {
  if (folder === undefined) {
    delete process.env.CLAUDE_CONFIG_DIR;
  } else {
    process.env.CLAUDE_CONFIG_DIR = folder;
  }
}

const resultsOf = (events: AgentEvent[]) => events.filter((event) => event.type === "result");
const errorsOf = (events: AgentEvent[]) => events.filter((event) => event.type === "error").map((event) => event.message);
const textsOf = (events: AgentEvent[]) => events.filter((event) => event.type === "text").map((event) => event.text);
const windowOf = (options: Options) => options.env?.CLAUDE_CODE_AUTO_COMPACT_WINDOW;

function assertEndedOnTheStop(sdk: FakeClaudeSdk, events: AgentEvent[]): void {
  assert.equal(sdk.queries.length, 1);
  assert.deepEqual(errorsOf(events), [THROWN]);
  assert.deepEqual(resultsOf(events).map((event) => [event.reason, event.message]), [["failed", THRASH_TEXT]]);
}

describe("ClaudeAgentSdkRuntime after a compaction stop", () => {
  const hostStateFolder = process.env.CLAUDE_CONFIG_DIR;

  before(() => useStateFolder(STATE_FOLDER));

  after(() => useStateFolder(hostStateFolder));

  it("resumes the same conversation without the early window and ends with one result, the resumed query's", async () => {
    const sdk = sdkAnswering(thrashing(), completed());

    const events = await runWith(sdk);

    const [first, second] = sdk.queries.map((query) => query.options);

    assert.equal(sdk.queries.length, 2);
    assert.equal(windowOf(first), "300000");
    assert.equal(windowOf(second), undefined);
    assert.equal(second.resume, first.sessionId);
    assert.equal(second.persistSession, true);
    assert.equal(second.sessionId, undefined);
    assert.equal(second.forkSession, undefined);
    assert.deepEqual(errorsOf(events), []);
    assert.deepEqual(resultsOf(events).map((event) => [event.reason, event.turns, event.message]), [["success", 10, null]]);
  });

  it("shows in the trace that the run resumed", async () => {
    const events = await runWith(sdkAnswering(thrashing(), completed()));

    assert.match(textsOf(events).join("\n"), /The run resumed after compaction stopped it/);
  });

  it("tells the resumed agent to start stopped background agents again, with the turns the run has left", async () => {
    const sdk = sdkAnswering(thrashing(), completed());

    await runWith(sdk);

    const message = sdk.queries[1].firstMessage.message.content as string;

    assert.match(message, /Any background agent still running at that point was stopped: if its work is unfinished, start it again/);
    assert.doesNotMatch(message, /window/);
    assert.equal(sdk.queries[1].options.maxTurns, 21);
  });

  it("counts both queries once, from the running totals the resumed query continues", async () => {
    const sdk = sdkAnswering(thrashing({ total_cost_usd: 1, modelUsage: usageOf(100) }), completed({ total_cost_usd: 3, modelUsage: usageOf(350) }));

    const events = await runWith(sdk);

    const usage = events.filter((event) => event.type === "usage");

    assert.deepEqual(usage.map((event) => event.inputTokens), [100, 250]);
    assert.deepEqual(resultsOf(events).map((event) => event.providerCostUsd), [3]);
  });

  it("ends the background sessions the stopped query left open, once, before the resumed query", async () => {
    const stopped = thrashing({}, [backgroundAgent("task_started")]);
    const resumed = { messages: [backgroundAgent("task_notification"), ...completed().messages] };

    const events = await runWith(sdkAnswering(stopped, resumed));

    const trace = events.filter((event) => event.type === "session_end" || event.type === "text");

    assert.deepEqual(trace.map((event) => (event.type === "session_end" ? `${event.sessionId} ${event.status}` : "resume note")), ["toolu_background unfinished", "resume note"]);
  });

  it("resumes a kept conversation in its own id and leaves its transcript", async () => {
    const sdk = sdkAnswering(thrashing(), completed());

    await runWith(sdk, { conversation: KEPT }, true);

    assert.equal(sdk.queries[0].options.sessionId, KEPT.id);
    assert.equal(sdk.queries[1].options.resume, KEPT.id);
    assert.deepEqual(sdk.removed, []);
  });

  it("removes the temporary transcript of a run that keeps no conversation, after its CLI is closed", async () => {
    const sdk = sdkAnswering(completed());

    await runWith(sdk, { cwd: "D:/runs/run-1" });

    assert.deepEqual(sdk.removed, [{ id: sdk.queries[0].options.sessionId, dir: "D:/runs/run-1" }]);
    assert.deepEqual(sdk.steps, ["closed", "removed"]);
  });

  it("logs a transcript it could not remove and ends the run as it did", async (context) => {
    const warn = context.mock.method(console, "warn", () => undefined);
    const sdk = sdkAnswering(completed());
    sdk.removalError = "not found";

    const events = await runWith(sdk);

    assert.equal(warn.mock.callCount(), 1);
    assert.match(String(warn.mock.calls[0].arguments[0]), /temporary transcript .* was not removed/);
    assert.deepEqual(errorsOf(events), []);
    assert.deepEqual(resultsOf(events).map((event) => event.reason), ["success"]);
  });

  it("writes no temporary transcript, and so resumes nothing, when the request moves the CLI's state folder", async () => {
    const sdk = sdkAnswering(thrashing(), completed());

    const events = await runWith(sdk, { env: { CLAUDE_CONFIG_DIR: "D:/elsewhere" } });

    assert.equal(sdk.queries[0].options.persistSession, false);
    assert.deepEqual(sdk.removed, []);
    assertEndedOnTheStop(sdk, events);
  });

  it("writes no temporary transcript when the runner names no state folder", async (context) => {
    context.after(() => useStateFolder(STATE_FOLDER));
    useStateFolder(undefined);
    const sdk = sdkAnswering(thrashing(), completed());

    const events = await runWith(sdk);

    assert.equal(sdk.queries[0].options.persistSession, false);
    assertEndedOnTheStop(sdk, events);
  });

  it("resumes no model whose own window is no larger than the early one", async () => {
    const sdk = sdkAnswering(thrashing({ modelUsage: usageOf(100, 200_000, "claude-haiku-4-5-20251001") }), completed());

    const events = await runWith(sdk, { model: { provider: "anthropic", model: "claude-haiku-4-5" } });

    assertEndedOnTheStop(sdk, events);
  });

  it("resumes nothing when the stopped query used the last turn", async () => {
    const sdk = sdkAnswering(thrashing({ num_turns: 30 }), completed());

    const events = await runWith(sdk);

    assertEndedOnTheStop(sdk, events);
  });

  it("resumes only once", async () => {
    const sdk = sdkAnswering(thrashing(), thrashing(), completed());

    const events = await runWith(sdk);

    assert.equal(sdk.queries.length, 2);
    assert.deepEqual(errorsOf(events), [THROWN]);
    assert.deepEqual(resultsOf(events).map((event) => event.reason), ["failed"]);
  });

  it("does not resume a run that was aborted, and removes its transcript after the CLI is closed", async () => {
    const abort = new AbortController();
    const sdk = sdkAnswering({ ...thrashing(), beforeEnd: () => abort.abort() }, completed());

    const events = await runWith(sdk, { signal: abort.signal });

    assert.equal(sdk.queries.length, 1);
    assert.deepEqual(sdk.steps, ["closed", "removed"]);
    assert.deepEqual(resultsOf(events).map((event) => event.reason), ["aborted"]);
  });

  it("resumes no other error result, and reports what the SDK threw", async () => {
    const thrown = "Claude Code returned an error result: Prompt is too long";
    const sdk = sdkAnswering({ messages: [result({ is_error: true, result: "Prompt is too long", terminal_reason: "prompt_too_long" })], error: thrown }, completed());

    const events = await runWith(sdk);

    assert.equal(sdk.queries.length, 1);
    assert.deepEqual(errorsOf(events), [thrown]);
    assert.deepEqual(resultsOf(events).map((event) => event.reason), ["failed"]);
  });
});
