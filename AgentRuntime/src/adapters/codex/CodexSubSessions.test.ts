import assert from "node:assert/strict";
import { test } from "node:test";
import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CodexRollouts } from "./CodexRollouts";
import { CodexSubSessions } from "./CodexSubSessions";

const ASK = "Load .codex/agents/gsd-planner.toml and act as that role.\nPlan phase 2.";

// Rollout lines as Codex 0.164 writes them; the spawn source as read from a real sub-agent's rollout (2026-11-11).
function meta(thread: string, parent: string | null, agentPath = "/root/gsd_planner_01"): string {
  const payload = parent
    ? { id: thread, parent_thread_id: parent, source: { subagent: { thread_spawn: { parent_thread_id: parent, depth: 1, agent_path: agentPath, agent_role: null } } } }
    : { id: thread, source: "exec" };

  return JSON.stringify({ timestamp: "2026-11-25T10:00:00.000Z", type: "session_meta", payload });
}

function working(): string[] {
  return [
    JSON.stringify({ timestamp: "2026-11-25T10:00:01.000Z", type: "turn_context", payload: { model: "gpt-test-codex" } }),
    JSON.stringify({ timestamp: "2026-11-25T10:00:01.000Z", type: "event_msg", payload: { type: "task_started" } }),
    JSON.stringify({ timestamp: "2026-11-25T10:00:01.000Z", type: "event_msg", payload: { type: "user_message", message: ASK } }),
    JSON.stringify({ timestamp: "2026-11-25T10:00:05.000Z", type: "response_item", payload: { type: "function_call", name: "Read" } }),
    JSON.stringify({ timestamp: "2026-11-25T10:00:06.000Z", type: "response_item", payload: { type: "function_call_output" } }),
    JSON.stringify({ timestamp: "2026-11-25T10:00:07.000Z", type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 900, cached_input_tokens: 400, output_tokens: 100 } } } }),
  ];
}

const completed = JSON.stringify({ timestamp: "2026-11-25T10:01:40.000Z", type: "event_msg", payload: { type: "task_complete", last_agent_message: "FINAL_ANSWER: plan written" } });

async function rollout(home: string, thread: string, lines: string[]): Promise<string> {
  const folder = join(home, "sessions", "2026", "11", "25");
  const path = join(folder, `rollout-2026-11-25T10-00-00-${thread}.jsonl`);

  await mkdir(folder, { recursive: true });
  await writeFile(path, lines.join("\n") + "\n");

  return path;
}

async function withHome(body: (home: string, sessions: CodexSubSessions) => Promise<void>): Promise<void> {
  const home = await mkdtemp(join(tmpdir(), "codex-sub-sessions-"));

  try {
    await rollout(home, "main", [meta("main", null)]);
    await body(home, new CodexSubSessions(new CodexRollouts(home, () => new Date(2026, 10, 25, 12))));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

test("opens a session for a sub-agent the run spawned, with its name, ask and model, and ends it when its task completes", async () => {
  await withHome(async (home, sessions) => {
    const child = await rollout(home, "child", [meta("child", "main"), ...working()]);

    await sessions.begin(null);

    const opened = await sessions.update("main");

    await appendFile(child, completed + "\n");

    const ended = await sessions.update("main");

    assert.deepEqual(opened, [{
      type: "session_start",
      sessionId: "child",
      parentSessionId: null,
      kind: "subagent",
      name: "gsd_planner_01",
      description: "Load .codex/agents/gsd-planner.toml and act as that role.",
      prompt: ASK,
      taskId: "child",
      background: true,
      inferred: false,
    }]);
    assert.deepEqual(ended, [{ type: "session_end", sessionId: "child", status: "completed", summary: "FINAL_ANSWER: plan written", totalTokens: 1_000, toolUses: 1, durationMs: 100_000, model: "gpt-test-codex" }]);
    assert.deepEqual(await sessions.update("main"), []);
  });
});

test("hangs a nested sub-agent under the sub-agent that spawned it, and opens and ends one that finished between two reads", async () => {
  await withHome(async (home, sessions) => {
    await rollout(home, "child", [meta("child", "main"), ...working()]);
    await rollout(home, "grandchild", [meta("grandchild", "child", "/root/gsd_planner_01/checker"), ...working(), completed]);

    await sessions.begin(null);

    const events = await sessions.update("main");

    assert.deepEqual(events.map((event) => [event.type, event.sessionId, event.type === "session_start" ? event.parentSessionId : null]), [
      ["session_start", "child", null],
      ["session_start", "grandchild", "child"],
      ["session_end", "grandchild", null],
    ]);
  });
});

test("ends the sub-agents still working as unfinished when the run ends, with the model they were on", async () => {
  await withHome(async (home, sessions) => {
    await rollout(home, "child", [meta("child", "main"), ...working()]);

    await sessions.begin(null);
    await sessions.update("main");

    assert.deepEqual(sessions.closeOpen(), [{ type: "session_end", sessionId: "child", status: "unfinished", summary: null, totalTokens: 1_000, toolUses: 1, durationMs: null, model: "gpt-test-codex" }]);
    assert.deepEqual(sessions.closeOpen(), []);
  });
});

test("leaves out the sub-agents a resumed thread spawned in earlier runs, and opens nothing before the thread is known", async () => {
  await withHome(async (home, sessions) => {
    await rollout(home, "earlier", [meta("earlier", "main"), ...working(), completed]);

    await sessions.begin("main");
    await rollout(home, "later", [meta("later", "main", "/root/later"), ...working()]);

    assert.deepEqual(await sessions.update(null), []);
    assert.deepEqual((await sessions.update("main")).map((event) => [event.type, event.sessionId]), [["session_start", "later"]]);
  });
});

test("an aborted task ends the session as stopped; a new task after it opens it again until that one ends", async () => {
  await withHome(async (home, sessions) => {
    const aborted = JSON.stringify({ timestamp: "2026-11-25T10:00:30.000Z", type: "event_msg", payload: { type: "turn_aborted", reason: "interrupted" } });
    const child = await rollout(home, "child", [meta("child", "main"), ...working(), completed, JSON.stringify({ type: "event_msg", payload: { type: "task_started" } })]);

    await sessions.begin(null);

    assert.deepEqual((await sessions.update("main")).map((event) => event.type), ["session_start"]);

    await appendFile(child, aborted + "\n");

    const [end] = await sessions.update("main");

    assert.equal(end.type === "session_end" ? end.status : null, "stopped");
  });
});
