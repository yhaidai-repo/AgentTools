import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm, access, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { CodexOptions, ThreadEvent, ThreadOptions } from "@openai/codex-sdk";
import type { AgentRequest } from "../../models/AgentRequest";
import type { AgentEvent } from "../../models/AgentEvent";
import { CodexSdkRuntime } from "./CodexSdkRuntime";
import type { CodexClientFactory } from "./models/CodexClientFactory";

const usage = { input_tokens: 30_629, cached_input_tokens: 18_560, cache_write_input_tokens: 12, output_tokens: 228, reasoning_output_tokens: 100 };
const success: ThreadEvent[] = [
  { type: "thread.started", thread_id: "thread-1" },
  { type: "item.completed", item: { id: "message", type: "agent_message", text: "done" } },
  { type: "turn.completed", usage },
];

function request(): AgentRequest {
  return { runId: "run-1", model: { provider: "openai-codex", model: "model-test", effort: "high" }, systemPrompt: "system", firstMessage: "hello", tools: [], limits: { maxTurns: 10, timeoutMs: 2000 } };
}

async function collect(events: AsyncIterable<AgentEvent>): Promise<AgentEvent[]> {
  const collected: AgentEvent[] = [];

  for await (const event of events) {
    collected.push(event);
  }

  return collected;
}

function fake(events: ThreadEvent[], wait = false, crash = false): CodexClientFactory {
  return () => {
    const thread = {
      async runStreamed(_input: string, { signal }: { signal: AbortSignal }) {
        return { events: stream(events, signal, wait, crash) };
      },
    };

    return { startThread: () => thread, resumeThread: () => thread };
  };
}

async function* stream(events: ThreadEvent[], signal: AbortSignal, wait: boolean, crash: boolean): AsyncIterable<ThreadEvent> {
  yield* events;

  if (crash) {
    throw new Error("child process crashed");
  }

  if (wait) {
    await delay(10_000, undefined, { signal });
  }
}

for (const [name, events, expected] of [
  ["success", success, "success"],
  ["failed turn", [{ type: "turn.failed", error: { message: "failed" } }], "failed"],
  ["rate limit", [{ type: "error", message: "Usage limit reached" }], "rate-limited"],
  ["empty stream", [], "failed"],
  ["fatal error followed by completion", [{ type: "error", message: "tool host disabled" }, ...success], "failed"],
] as const) {
  test("ends exactly once on " + name, async () => {
    const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));

    try {
      const runtime = new CodexSdkRuntime({ codexHome: home }, fake([...events]));
      const result = await collect(runtime.run(request()));

      assert.equal(result.filter((event) => event.type === "result").length, 1);
      assert.equal(result.at(-1)?.type, "result");
      assert.equal((result.at(-1) as { reason: string }).reason, expected);
      assert.deepEqual(result.map((event) => event.seq), result.map((_, index) => index + 1));
      assert.ok(result.every((event) => event.runId === "run-1" && event.at instanceof Date));
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });
}

for (const mode of ["aborted", "timeout", "max-turns", "crashed"] as const) {
  test("ends exactly once when " + mode, async () => {
    const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));
    const controller = new AbortController();
    const input = { ...request(), signal: controller.signal, limits: { maxTurns: mode === "max-turns" ? 0 : 10, timeoutMs: mode === "timeout" ? 50 : 2000 } };
    const timer = mode === "aborted" ? setTimeout(() => controller.abort(), 50) : null;

    try {
      const runtime = new CodexSdkRuntime({ codexHome: home }, fake(success.slice(0, 2), mode === "aborted" || mode === "timeout", mode === "crashed"));
      const events = await collect(runtime.run(input));
      const result = events.filter((event) => event.type === "result");

      assert.equal(result.length, 1);
      assert.equal(result[0].reason, mode === "crashed" ? "failed" : mode);
      assert.equal(events.at(-1), result[0]);
      if (events.some((event) => event.type === "text")) assert.equal(result[0].usageComplete, false);
    } finally {
      clearTimeout(timer ?? undefined);
      await rm(home, { recursive: true, force: true });
    }
  });
}

test("reports the tokens of a run cut off at its turn limit, from the rollout", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));
  const total = (input: number, output: number) => JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: input, cached_input_tokens: 0, output_tokens: output } } } });
  const messages: ThreadEvent[] = [
    { type: "thread.started", thread_id: "thread-cut" },
    { type: "item.completed", item: { id: "m1", type: "agent_message", text: "reading" } },
    { type: "item.completed", item: { id: "m2", type: "agent_message", text: "still reading" } },
  ];

  try {
    await mkdir(join(home, "sessions"), { recursive: true });
    await writeFile(join(home, "sessions", "rollout-date-thread-cut.jsonl"), [total(800, 40), total(2_000, 90)].join("\n"));

    const runtime = new CodexSdkRuntime({ codexHome: home }, fake(messages, true));
    const events = await collect(runtime.run({ ...request(), limits: { maxTurns: 1, timeoutMs: 2000 } }));
    const usage = events.filter((event) => event.type === "usage");

    assert.equal((events.at(-1) as { reason: string }).reason, "max-turns");
    assert.deepEqual(usage.map((event) => [event.inputTokens, event.outputTokens]), [[2_000, 90]]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("does not start a child for an already aborted request", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));

  try {
    const runtime = new CodexSdkRuntime({ codexHome: home }, () => { throw new Error("must not start"); });
    const events = await collect(runtime.run({ ...request(), signal: AbortSignal.abort() }));

    assert.equal(events.length, 1);
    assert.equal(events[0].type, "result");
    assert.equal((events[0] as { reason: string }).reason, "aborted");
    assert.equal(events[0].usageComplete, true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("recovers turn-limit accounting only from a matching settled response ledger", async () => {
  for (const mode of ["settled", "unmetered", "crash"] as const) {
    const home = await mkdtemp(join(tmpdir(), "codex-settled-"));
    try {
      const totals = { input_tokens: 100, cached_input_tokens: 70, output_tokens: 8 };
      await mkdir(join(home, "sessions"), { recursive: true });
      const entries = [
        { type: "response_item", payload: { type: "custom_tool_call" } },
        { type: "token_usage_record", payload: { thread_token_usage: totals } },
        { type: "response_item", payload: { type: "custom_tool_call_output" } },
        { type: "event_msg", payload: { type: "token_count", info: { total_token_usage: totals } } },
        ...(mode === "unmetered" ? [{ type: "response_item", payload: { type: "message" } }] : []),
      ];
      await writeFile(join(home, "sessions", "rollout-date-thread-settled.jsonl"), entries.map(e => JSON.stringify(e)).join("\n") + "\n");
      const runtime = new CodexSdkRuntime({ codexHome: home }, fake([
        { type: "thread.started", thread_id: "thread-settled" },
        { type: "item.completed", item: { id: "message", type: "agent_message", text: "limit" } },
      ], false, mode === "crash"));
      const output = await collect(runtime.run({ ...request(), limits: { maxTurns: 0, timeoutMs: 2000 } }));
      const result = output.filter(e => e.type === "result")[0];
      assert.equal(result.reason, "max-turns");
      assert.equal(result.usageComplete, mode === "settled");
      assert.deepEqual(output.filter(e => e.type === "usage").map(e => [e.inputTokens, e.cacheReadTokens, e.outputTokens]), [[30, 70, 8]]);
    } finally { await rm(home, { recursive: true, force: true }); }
  }
});

test("preserves buffered measured usage after enforcing a turn cap", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-capped-usage-"));
  try {
    const events: ThreadEvent[] = [
      ...success.slice(0, 2),
      { type: "item.completed", item: { id: "second-message", type: "agent_message", text: "over limit" } },
      { type: "turn.completed", usage },
    ];
    const runtime = new CodexSdkRuntime({ codexHome: home }, fake(events));
    const output = await collect(runtime.run({ ...request(), limits: { maxTurns: 1, timeoutMs: 2000 } }));
    const measured = output.filter((event) => event.type === "usage");
    const results = output.filter((event) => event.type === "result");
    assert.equal(measured.length, 1);
    assert.equal(measured[0].inputTokens, 12069);
    assert.equal(measured[0].outputTokens, 228);
    assert.equal(results.length, 1);
    assert.equal(results[0].reason, "max-turns");
    assert.equal(results[0].usageComplete, true);
  } finally { await rm(home, { recursive: true, force: true }); }
});

test("configures isolated read-only execution and removes its working folder", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));
  let options: CodexOptions = {};
  let threadOptions: ThreadOptions = {};
  let message = "";
  const factory: CodexClientFactory = (config) => {
    options = config;

    return {
      startThread(settings) {
        threadOptions = settings;

        return { async runStreamed(input) { message = input; return { events: stream(success, new AbortController().signal, false, false) }; } };
      },
      resumeThread() { throw new Error("unexpected resume"); },
    };
  };

  try {
    const runtime = new CodexSdkRuntime({ codexHome: home }, factory);
    const events = await collect(runtime.run({ ...request(), capabilities: { webAccess: true } }));

    assert.equal(options.apiKey, undefined);
    assert.equal(options.env?.CODEX_HOME, home);
    assert.equal(options.env?.CODEX_API_KEY, undefined);
    assert.equal(options.env?.CODEX_APP_TOOLS_PIPE_PATH, undefined);
    assert.equal(options.env?.CODEX_PERMISSION_PROFILE, undefined);
    assert.equal(options.env?.OPENAI_API_KEY, undefined);
    assert.equal(options.config?.project_doc_max_bytes, 0);
    assert.equal(options.config?.developer_instructions, "system");
    assert.equal((options.config?.features as Record<string, unknown>).shell_tool, false);
    assert.equal(threadOptions.sandboxMode, "read-only");
    assert.equal(threadOptions.approvalPolicy, "never");
    // With approval policy never, a tool Codex would ask about is refused: the run's own tools are pre-approved.
    assert.equal(((options.config?.mcp_servers as Record<string, Record<string, unknown>>).agent).default_tools_approval_mode, "approve");
    // A tool call that waits for another agent must not be cut at the CLI's default: the run's own time plus a margin.
    assert.equal(((options.config?.mcp_servers as Record<string, Record<string, unknown>>).agent).tool_timeout_sec, Math.ceil(request().limits.timeoutMs / 1000) + 30);
    assert.equal(threadOptions.networkAccessEnabled, false);
    assert.equal(threadOptions.webSearchMode, "live");
    assert.equal(threadOptions.modelReasoningEffort, "high");
    assert.equal(message, "hello");
    await assert.rejects(access(threadOptions.workingDirectory!));
    assert.deepEqual(events.find((event) => event.type === "usage") && { ...events.find((event) => event.type === "usage"), runId: undefined, seq: undefined, at: undefined },
      { type: "usage", model: "model-test", inputTokens: 12_069, outputTokens: 228, cacheReadTokens: 18_560, cacheWriteTokens: 12, runId: undefined, seq: undefined, at: undefined });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("resumes the mapped thread and aliases the new conversation id", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));
  let resumed = "";
  const factory: CodexClientFactory = () => ({
    startThread() { throw new Error("must resume"); },
    resumeThread(id) {
      resumed = id;

      return { async runStreamed() { return { events: stream(success, new AbortController().signal, false, false) }; } };
    },
  });

  try {
    const runtime = new CodexSdkRuntime({ codexHome: home, keepConversations: true }, factory);

    await mkdir(join(home, "sessions"), { recursive: true });
    await writeFile(join(home, "sessions", "rollout-date-thread-1.jsonl"), "");
    await runtime.conversations!.remember("previous", "thread-1");
    await collect(runtime.run({ ...request(), conversation: { id: "next", continues: "previous" } }));

    assert.equal(resumed, "thread-1");
    assert.equal(await runtime.conversations!.threadOf("next"), "thread-1");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("a usage limit ends the run as rate-limited with the reset time the error names", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));
  const message = "You've hit your usage limit. Upgrade to Pro, or try again at Dec 24th, 2099 3:45 PM (UTC).";

  try {
    const runtime = new CodexSdkRuntime({ codexHome: home }, fake([{ type: "turn.failed", error: { message } }]));
    const result = (await collect(runtime.run(request()))).at(-1) as { reason: string; resetsAt?: Date; usageComplete?: boolean };

    assert.equal(result.reason, "rate-limited");
    assert.equal(result.resetsAt?.toISOString(), "2099-12-24T15:45:00.000Z");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("a usage limit stays the reason when the stream then ends on another error or the process crashes", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));
  const message = "You've hit your usage limit. Upgrade to Pro, or try again at Dec 24th, 2099 3:45 PM (UTC).";
  const limited = async (events: ThreadEvent[], crash = false) => (await collect(new CodexSdkRuntime({ codexHome: home }, fake(events, false, crash)).run(request()))).at(-1) as { reason: string; resetsAt?: Date; message?: string };

  try {
    const afterFailedTurn = await limited([{ type: "error", message }, { type: "turn.failed", error: { message: "stream disconnected" } }]);
    const afterCrash = await limited([{ type: "error", message }], true);
    const asItem = await limited([{ type: "item.completed", item: { id: "e", type: "error", message } }], true);

    for (const result of [afterFailedTurn, afterCrash, asItem]) {
      assert.equal(result.reason, "rate-limited");
      assert.equal(result.resetsAt?.toISOString(), "2099-12-24T15:45:00.000Z");
      assert.equal(result.message, message);
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("three error items, one of them the usage limit, end the run as rate-limited, whatever order or what follows", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));
  const limit = "You’ve hit your usage limit. Upgrade to Pro, or try again at Dec 24th, 2099 3:45 PM (UTC).";
  const item = (id: string, message: string): ThreadEvent => ({ type: "item.completed", item: { id, type: "error", message } });
  const ended = async (events: ThreadEvent[]) => (await collect(new CodexSdkRuntime({ codexHome: home }, fake(events)).run(request()))).at(-1) as { reason: string; resetsAt?: Date };

  try {
    for (const events of [
      [item("1", "Reconnecting... 1/5"), item("2", limit), item("3", "stream disconnected")],
      [item("1", limit), item("2", "Reconnecting... 2/5"), item("3", "stream disconnected"), { type: "turn.completed", usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1 } } as ThreadEvent],
    ]) {
      const result = await ended(events);

      assert.equal(result.reason, "rate-limited");
      assert.equal(result.resetsAt?.toISOString(), "2099-12-24T15:45:00.000Z");
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("a usage limit without a time has no reset time", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));

  try {
    const runtime = new CodexSdkRuntime({ codexHome: home }, fake([{ type: "error", message: "You've hit your usage limit." }]));
    const result = (await collect(runtime.run(request()))).at(-1) as { reason: string; resetsAt?: Date };

    assert.equal(result.reason, "rate-limited");
    assert.equal(result.resetsAt, undefined);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("only an explicit refusal before any model activity counts as nothing spent, not a 5xx or a dropped stream", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));
  const refusedBy = async (message: string) => ((await collect(new CodexSdkRuntime({ codexHome: home }, fake([{ type: "thread.started", thread_id: "t" }, { type: "error", message }])).run(request()))).at(-1) as { refusedBeforeModel?: boolean }).refusedBeforeModel;

  try {
    assert.equal(await refusedBy("You've hit your usage limit."), true);
    assert.equal(await refusedBy("401 Unauthorized: token expired, log in again"), true);
    assert.equal(await refusedBy("stream disconnected before completion: 503 Service Unavailable"), undefined);
    assert.equal(await refusedBy("connection reset by peer"), undefined);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("a run the provider refuses before any model activity says so; one stopped or answered first does not", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));
  const refusal: ThreadEvent = { type: "turn.failed", error: { message: "You've hit your usage limit." } };
  const controller = new AbortController();

  try {
    const refused = (await collect(new CodexSdkRuntime({ codexHome: home }, fake([{ type: "thread.started", thread_id: "t" }, { type: "turn.started" }, refusal])).run(request()))).at(-1) as { refusedBeforeModel?: boolean; usageComplete?: boolean };
    const answered = (await collect(new CodexSdkRuntime({ codexHome: home }, fake([{ type: "thread.started", thread_id: "t" }, { type: "item.completed", item: { id: "m", type: "agent_message", text: "hi" } }, refusal])).run(request()))).at(-1) as { refusedBeforeModel?: boolean };
    const timer = setTimeout(() => controller.abort(), 50);
    const stopped = (await collect(new CodexSdkRuntime({ codexHome: home }, fake([{ type: "thread.started", thread_id: "t" }, { type: "turn.started" }], true)).run({ ...request(), signal: controller.signal }))).at(-1) as { refusedBeforeModel?: boolean; usageComplete?: boolean };

    clearTimeout(timer);

    assert.equal(refused.refusedBeforeModel, true);
    assert.equal(refused.usageComplete, false);
    assert.equal(answered.refusedBeforeModel, undefined);
    assert.equal(stopped.refusedBeforeModel, undefined);
    assert.equal(stopped.usageComplete, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

function toolCalls(count: number): ThreadEvent[] {
  return Array.from({ length: count }, (_, index): ThreadEvent => ({ type: "item.completed", item: { id: "call-" + index, type: "mcp_tool_call", server: "agent", tool: "mcp__agent__Read", arguments: {}, status: "completed", result: { content: [{ type: "text", text: "ok" }], structured_content: null } } }));
}

test("ends a run that only calls tools at its tool call cap, as at its turn limit, with the reason", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));

  try {
    const events = [{ type: "thread.started", thread_id: "thread-calls" } as ThreadEvent, ...toolCalls(5)];
    const runtime = new CodexSdkRuntime({ codexHome: home }, fake(events, true));
    const result = (await collect(runtime.run({ ...request(), limits: { maxTurns: 10, timeoutMs: 2000, maxToolCalls: 3 } }))).at(-1) as { reason: string; message: string };

    assert.equal(result.reason, "max-turns");
    assert.match(result.message, /more than 3 tool calls, the cap of its "Tool calls per run" option/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("lets a run with many tool calls and few messages finish under its caps", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));

  try {
    const events = [{ type: "thread.started", thread_id: "thread-many" } as ThreadEvent, ...toolCalls(40), ...success.slice(1)];
    const runtime = new CodexSdkRuntime({ codexHome: home }, fake(events));
    const result = (await collect(runtime.run({ ...request(), limits: { maxTurns: 3, timeoutMs: 2000, maxToolCalls: 40 } }))).at(-1) as { reason: string };

    assert.equal(result.reason, "success");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("caps tool calls at 1500 when the request sets no cap", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));

  try {
    const events = [{ type: "thread.started", thread_id: "thread-default" } as ThreadEvent, ...toolCalls(1501)];
    const runtime = new CodexSdkRuntime({ codexHome: home }, fake(events, true));
    const result = (await collect(runtime.run({ ...request(), limits: { maxTurns: 10, timeoutMs: 5000 } }))).at(-1) as { reason: string; message: string };

    assert.equal(result.reason, "max-turns");
    assert.match(result.message, /more than 1500 tool calls/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("shows the sub-agents a run spawned as sessions: each opens before its own usage and ends before the run's result", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-runtime-test-"));
  const total = (input: number, output: number) => JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: input, cached_input_tokens: 0, output_tokens: output } } } });
  const spawnMeta = JSON.stringify({ type: "session_meta", payload: { id: "thread-child", parent_thread_id: "thread-spawner", source: { subagent: { thread_spawn: { parent_thread_id: "thread-spawner", depth: 1, agent_path: "/root/reviewer", agent_role: null } } } } });
  const wait = { type: "item.completed", item: { id: "wait", type: "collab_tool_call", tool: "wait", sender_thread_id: "thread-spawner", receiver_thread_ids: [], prompt: null, agents_states: {}, status: "completed" } } as unknown as ThreadEvent;
  const events: ThreadEvent[] = [{ type: "thread.started", thread_id: "thread-spawner" }, wait, ...success.slice(1)];

  try {
    await mkdir(join(home, "sessions"), { recursive: true });
    await writeFile(join(home, "sessions", "rollout-date-thread-spawner.jsonl"), [JSON.stringify({ type: "session_meta", payload: { id: "thread-spawner", source: "exec" } }), total(1_000, 100)].join("\n") + "\n");
    await writeFile(join(home, "sessions", "rollout-date-thread-child.jsonl"), [
      spawnMeta,
      JSON.stringify({ type: "turn_context", payload: { model: "model-child" } }),
      JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "Review the plan." } }),
      total(300, 30),
      JSON.stringify({ type: "event_msg", payload: { type: "task_complete", last_agent_message: "No issues." } }),
    ].join("\n") + "\n");

    const output = await collect(new CodexSdkRuntime({ codexHome: home }, fake(events)).run(request()));
    const child = output.filter((event) => event.sessionId === "thread-child").map((event) => [event.type, event.type === "usage" ? event.model : null]);

    assert.deepEqual(child, [["session_start", null], ["session_end", null], ["usage", "model-child"]]);
    assert.deepEqual(output.filter((event) => event.type === "usage" && !event.sessionId).map((event) => event.type === "usage" ? [event.inputTokens, event.outputTokens] : null), [[1_000, 100]]);
    assert.equal(output.at(-1)?.type, "result");
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
