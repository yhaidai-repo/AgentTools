import assert from "node:assert/strict";
import { test } from "node:test";
import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CodexRollouts } from "./CodexRollouts";
import { CodexUsageMeter } from "./CodexUsageMeter";

function tokenCount(input: number, cached: number, output: number): string {
  return JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output, total_tokens: input + output } } } });
}

// Each thread's part of a report: the main thread's, then each sub-agent's under its session.
function perThread(events: Array<{ sessionId?: string; inputTokens?: number; outputTokens?: number }>): Array<[string, number | undefined, number | undefined]> {
  return events.map((event) => [event.sessionId ?? "main", event.inputTokens, event.outputTokens]);
}

async function rollout(home: string, thread: string, lines: string[]): Promise<string> {
  const path = join(home, "sessions", `rollout-date-${thread}.jsonl`);

  await mkdir(join(home, "sessions"), { recursive: true });
  await writeFile(path, lines.join("\n") + "\n");

  return path;
}

test("reports what the thread used since its last report, from the rollout's running totals", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-meter-"));

  try {
    const path = await rollout(home, "thread-1", [JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: null } }), tokenCount(1_000, 600, 50)]);
    const meter = new CodexUsageMeter(new CodexRollouts(home), "model-test");

    await meter.begin(null);

    const first = await meter.usage("thread-1");
    const nothingNew = await meter.usage("thread-1");

    await appendFile(path, tokenCount(1_500, 900, 80) + "\n");

    const second = await meter.usage("thread-1");

    assert.deepEqual(first, [{ type: "usage", model: "model-test", inputTokens: 400, outputTokens: 50, cacheReadTokens: 600, cacheWriteTokens: 0 }]);
    assert.deepEqual(nothingNew, []);
    assert.deepEqual(second, [{ type: "usage", model: "model-test", inputTokens: 200, outputTokens: 30, cacheReadTokens: 300, cacheWriteTokens: 0 }]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("doesn't count a resumed thread's earlier runs", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-meter-"));

  try {
    const path = await rollout(home, "thread-2", [tokenCount(5_000, 0, 400)]);
    const meter = new CodexUsageMeter(new CodexRollouts(home), "model-test");

    await meter.begin("thread-2");
    await appendFile(path, tokenCount(5_300, 0, 420) + "\n");

    assert.deepEqual(await meter.usage("thread-2"), [{ type: "usage", model: "model-test", inputTokens: 300, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 }]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("without a rollout the turn's own usage counts, once", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-meter-"));
  const turn = [{ type: "usage" as const, model: "model-test", inputTokens: 10, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 }];

  try {
    const meter = new CodexUsageMeter(new CodexRollouts(home), "model-test");

    await meter.begin(null);

    const atEnd = await meter.atTurnEnd("thread-3", turn);

    await rollout(home, "thread-3", [tokenCount(10, 0, 2)]);

    assert.deepEqual(atEnd, turn);
    assert.deepEqual(await meter.usage("thread-3"), []);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("does not certify a corrupt resumed baseline or a decreasing cumulative count", async () => {
  for (const baseline of [-100, 200]) {
    const home = await mkdtemp(join(tmpdir(), "codex-baseline-"));
    try {
      const path = await rollout(home, "thread-bad", [tokenCount(baseline, 0, 0)]);
      const meter = new CodexUsageMeter(new CodexRollouts(home), "model-test");
      await meter.begin("thread-bad");
      const usage = { input_tokens: 100, cached_input_tokens: 70, output_tokens: 8 };
      await appendFile(path, JSON.stringify({ type: "token_usage_record", payload: { thread_token_usage: usage } }) + "\n" + tokenCount(100, 70, 8) + "\n");
      await meter.usage("thread-bad");
      assert.equal(await meter.settledAtTurnLimit("thread-bad"), false);
    } finally { await rm(home, { recursive: true, force: true }); }
  }
});

test("refuses cache reclassification that would double-count previously emitted input", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-cache-delta-"));
  try {
    const path = await rollout(home, "thread-cache", [tokenCount(100, 0, 1)]);
    const meter = new CodexUsageMeter(new CodexRollouts(home), "model-test");
    await meter.begin(null);
    await meter.usage("thread-cache");
    await appendFile(path, JSON.stringify({ type: "token_usage_record", payload: { thread_token_usage: { input_tokens: 100, cached_input_tokens: 70, output_tokens: 2 } } }) + "\n" + tokenCount(100, 70, 2) + "\n");
    assert.deepEqual(await meter.usage("thread-cache"), []);
    assert.equal(await meter.settledAtTurnLimit("thread-cache"), false);
  } finally { await rm(home, { recursive: true, force: true }); }
});

function spawnedRollout(home: string, thread: string, parent: string, lines: string[]): Promise<string> {
  const meta = JSON.stringify({ type: "session_meta", payload: { id: thread, source: { subagent: { thread_spawn: { parent_thread_id: parent, depth: 1 } } } } });

  return rollout(home, thread, [meta, ...lines]);
}

test("counts the tokens of the sub-agents a thread spawned, at any depth, and not those of other threads", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-meter-"));

  try {
    await rollout(home, "main", [JSON.stringify({ type: "session_meta", payload: { id: "main", source: "exec" } }), tokenCount(1_000, 0, 100)]);
    const child = await spawnedRollout(home, "child", "main", [tokenCount(200, 0, 20)]);
    await spawnedRollout(home, "grandchild", "child", [tokenCount(30, 0, 3)]);
    await spawnedRollout(home, "stranger", "elsewhere", [tokenCount(9_000, 0, 900)]);
    const meter = new CodexUsageMeter(new CodexRollouts(home), "model-test");

    await meter.begin(null);

    const first = await meter.usage("main");

    await appendFile(child, tokenCount(250, 0, 25) + "\n");

    const second = await meter.usage("main");

    assert.deepEqual(first, [
      { type: "usage", model: "model-test", inputTokens: 1_000, outputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
      { type: "usage", model: "model-test", inputTokens: 200, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0, sessionId: "child" },
      { type: "usage", model: "model-test", inputTokens: 30, outputTokens: 3, cacheReadTokens: 0, cacheWriteTokens: 0, sessionId: "grandchild" },
    ]);
    assert.deepEqual(second, [{ type: "usage", model: "model-test", inputTokens: 50, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0, sessionId: "child" }]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

// A rollout as Codex 0.164 writes it, in sessions/YYYY/MM/DD: a sub-agent's first line names its parent twice (read from a
// real sub-agent's rollout, 2026-11-11).
async function dated(home: string, day: string, thread: string, parent: string | null, lines: string[]): Promise<string> {
  const folder = join(home, "sessions", ...day.split("-"));
  const payload = parent
    ? { id: thread, parent_thread_id: parent, source: { subagent: { thread_spawn: { parent_thread_id: parent, depth: 1, agent_path: "/root/child1", agent_role: null } } } }
    : { id: thread, source: "exec" };

  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, `rollout-${day}T19-00-00-${thread}.jsonl`), [JSON.stringify({ type: "session_meta", payload }), ...lines].join("\n") + "\n");

  return folder;
}

const usageOf = (input: number, output: number) => ({ input_tokens: input, cached_input_tokens: 0, output_tokens: output });
const settled = (input: number, output: number) => [
  JSON.stringify({ type: "response_item", payload: { type: "custom_tool_call_output" } }),
  JSON.stringify({ type: "token_usage_record", payload: { thread_token_usage: usageOf(input, output) } }),
  JSON.stringify({ type: "event_msg", payload: { type: "token_count", info: { total_token_usage: usageOf(input, output) } } }),
];

test("finds sub-agents beside the thread's rollout and in the next day's folder, and reads no others", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-meter-"));

  try {
    await dated(home, "2026-11-11", "main", null, [tokenCount(1_000, 0, 100)]);
    await dated(home, "2026-11-11", "child", "main", [tokenCount(200, 0, 20)]);
    await dated(home, "2026-11-12", "late-child", "child", [tokenCount(30, 0, 3)]);
    await dated(home, "2026-11-13", "too-late", "main", [tokenCount(9_000, 0, 900)]);
    await dated(home, "2026-11-11", "stranger", "elsewhere", [tokenCount(7_000, 0, 700)]);
    const meter = new CodexUsageMeter(new CodexRollouts(home, () => new Date(2026, 10, 11, 20)), "model-test");

    await meter.begin(null);

    assert.deepEqual(perThread(await meter.usage("main")), [["main", 1_000, 100], ["child", 200, 20], ["late-child", 30, 3]]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("a turn limit is settled when the thread and its sub-agents are, compared like with like", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-meter-"));

  try {
    await dated(home, "2026-11-11", "main", null, settled(1_000, 100));
    await dated(home, "2026-11-11", "child", "main", settled(200, 20));
    const meter = new CodexUsageMeter(new CodexRollouts(home, () => new Date(2026, 10, 11, 20)), "model-test");

    await meter.begin(null);
    await meter.usage("main");

    assert.equal(await meter.settledAtTurnLimit("main"), true);

    await dated(home, "2026-11-11", "child", "main", [tokenCount(300, 0, 30)]);

    assert.equal(await meter.settledAtTurnLimit("main"), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("finds the sub-agents of a thread resumed days later, in the folders from its first day through today", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-meter-"));

  try {
    await dated(home, "2026-11-01", "main", null, [tokenCount(1_000, 0, 100)]);
    await dated(home, "2026-11-01", "early-child", "main", [tokenCount(200, 0, 20)]);
    await dated(home, "2026-11-09", "resumed-child", "main", [tokenCount(30, 0, 3)]);
    await dated(home, "2026-11-13", "after-today", "main", [tokenCount(9_000, 0, 900)]);
    const meter = new CodexUsageMeter(new CodexRollouts(home, () => new Date(2026, 10, 10, 12)), "model-test");

    await meter.begin(null);

    assert.deepEqual(perThread(await meter.usage("main")), [["main", 1_000, 100], ["early-child", 200, 20], ["resumed-child", 30, 3]]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("reads at most the last 60 days of folders when the thread is older", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-meter-"));

  try {
    await dated(home, "2026-01-01", "main", null, [tokenCount(1_000, 0, 100)]);
    await dated(home, "2026-01-02", "old-child", "main", [tokenCount(200, 0, 20)]);
    await dated(home, "2026-11-09", "new-child", "main", [tokenCount(30, 0, 3)]);
    const meter = new CodexUsageMeter(new CodexRollouts(home, () => new Date(2026, 10, 10, 12)), "model-test");

    await meter.begin(null);

    assert.deepEqual(perThread(await meter.usage("main")), [["main", 1_000, 100], ["new-child", 30, 3]]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("books a sub-agent's tokens at the model of its turns, and a resumed thread's earlier sub-agents only for what they add", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-meter-"));

  try {
    await rollout(home, "main", [JSON.stringify({ type: "session_meta", payload: { id: "main", source: "exec" } }), tokenCount(1_000, 0, 100)]);
    const earlier = await spawnedRollout(home, "earlier", "main", [JSON.stringify({ type: "turn_context", payload: { model: "model-mini" } }), tokenCount(400, 100, 40)]);
    const meter = new CodexUsageMeter(new CodexRollouts(home), "model-test");

    await meter.begin("main");
    await appendFile(earlier, tokenCount(500, 150, 45) + "\n");

    assert.deepEqual(await meter.usage("main"), [{ type: "usage", model: "model-mini", inputTokens: 50, outputTokens: 5, cacheReadTokens: 50, cacheWriteTokens: 0, sessionId: "earlier" }]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("reports nothing and stops counting as settled when a sub-agent's totals go back, though the sum still grows", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-meter-"));

  try {
    const main = await rollout(home, "main", [JSON.stringify({ type: "session_meta", payload: { id: "main", source: "exec" } }), tokenCount(1_000, 0, 100)]);
    const child = await spawnedRollout(home, "child", "main", [tokenCount(200, 0, 20)]);
    const meter = new CodexUsageMeter(new CodexRollouts(home), "model-test");

    await meter.begin(null);
    await meter.usage("main");
    await appendFile(main, tokenCount(2_000, 0, 200) + "\n");
    await appendFile(child, tokenCount(100, 0, 10) + "\n");

    assert.deepEqual(await meter.usage("main"), []);
    assert.equal(await meter.settledAtTurnLimit("main"), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
