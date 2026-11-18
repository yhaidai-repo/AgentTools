import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentEvent } from "@agenttools/runtime";
import { MAX_ERROR_CHARS, MAX_RECORDED_CALLS, RunToolCallRecorder } from "./RunToolCallRecorder";
import { sendToolCalls } from "./sendToolCalls";

const base = { runId: "7", seq: 0 };
const START = new Date("2026-10-13T10:00:00Z");

function call(callId: string, name: string, input: unknown = {}): AgentEvent {
  return { ...base, at: START, type: "tool_call", callId, name, input };
}

function result(callId: string, output: string, isError = false, afterMs = 2000): AgentEvent {
  return { ...base, at: new Date(START.getTime() + afterMs), type: "tool_result", callId, output, isError };
}

describe("RunToolCallRecorder", () => {
  it("notes each call's tool, outcome and duration, and keeps the error of a failed one", () => {
    const recorder = new RunToolCallRecorder();

    recorder.observe(call("c1", "read_file"));
    recorder.observe(call("c2", "run_command"));
    recorder.observe(result("c1", "file text"));
    recorder.observe(result("c2", "Sandbox is not open", true, 1500));

    assert.deepEqual(recorder.calls, [
      { tool: "read_file", ok: true, durationMs: 2000, error: null, at: START.toISOString() },
      { tool: "run_command", ok: false, durationMs: 1500, error: "Sandbox is not open", at: START.toISOString() },
    ]);
  });

  it("never keeps a tool's input or what a call that worked returned", () => {
    const recorder = new RunToolCallRecorder();

    recorder.observe(call("c1", "http_request", { url: "https://x.example", headers: { authorization: "Bearer SECRET-TOKEN" } }));
    recorder.observe(result("c1", "the response body with a SECRET-RESULT"));

    assert.doesNotMatch(JSON.stringify(recorder.calls), /SECRET/);
  });

  it("cuts an error to 300 characters", () => {
    const recorder = new RunToolCallRecorder();

    recorder.observe(call("c1", "run_command"));
    recorder.observe(result("c1", "x".repeat(1000), true));

    assert.equal(recorder.calls[0]!.error!.length, MAX_ERROR_CHARS);
  });

  it("scrubs a secret out of an error before it is cut, so the cut leaves no half of one", () => {
    const recorder = new RunToolCallRecorder();

    recorder.observe(call("c1", "http_request"));
    recorder.observe(result("c1", `${"e".repeat(285)} GITHUB_TOKEN="ghp_abcdefghijklmnopqrstuvwxyz0123456789" https://user:hunter2pass@feed.example.com`, true));
    recorder.observe(call("c2", "http_request"));
    recorder.observe(result("c2", "401: Authorization: Basic dXNlcjpwYXNzd29yZDEyMw==", true));

    assert.doesNotMatch(JSON.stringify(recorder.calls), /ghp_|hunter2pass|dXNlcjpwYXNz/);
    assert.equal(recorder.calls[1]!.error, "401: Authorization: [secret removed]");
  });

  it("notes a call that never got a result, when the run ends, as failed", () => {
    const recorder = new RunToolCallRecorder();

    recorder.observe(call("c1", "sandbox_restore"));
    recorder.endRun(new Date(START.getTime() + 60_000));

    assert.deepEqual(recorder.calls, [{ tool: "sandbox_restore", ok: false, durationMs: 60_000, error: "no result: the run ended", at: START.toISOString() }]);
  });

  it("ignores a result with no call, and keeps at most the cap", () => {
    const recorder = new RunToolCallRecorder();

    recorder.observe(result("unknown", "x"));

    for (let index = 0; index < MAX_RECORDED_CALLS + 5; index++) {
      recorder.observe(call(`c${index}`, "t"));
      recorder.observe(result(`c${index}`, "ok"));
    }

    assert.equal(recorder.calls.length, MAX_RECORDED_CALLS);
  });
});

describe("sendToolCalls", () => {
  const batch = { powerloomUrl: "http://powerloom:3000", vault: "work", agentId: "research", runId: 42 };

  function recorded(): RunToolCallRecorder {
    const recorder = new RunToolCallRecorder();

    recorder.observe(call("c1", "read_file"));
    recorder.observe(result("c1", "text"));

    return recorder;
  }

  it("puts the run's calls in one request to the run's route", async () => {
    const requests: { url: string; method: string; body: unknown }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      requests.push({ url, method: String(init.method), body: JSON.parse(String(init.body)) });

      return new Response(JSON.stringify({ stored: 1 }), { status: 200 });
    }) as unknown as typeof fetch;

    const answer = await sendToolCalls(batch, recorded(), fetcher);

    assert.deepEqual(answer, { ok: true, value: { stored: 1 } });
    assert.equal(requests.length, 1);
    assert.equal(requests[0]!.url, "http://powerloom:3000/api/agent-runs/42/tool-calls");
    assert.equal(requests[0]!.method, "PUT");
    assert.deepEqual(requests[0]!.body, { vault: "work", agentId: "research", calls: [{ tool: "read_file", ok: true, durationMs: 2000, error: null, at: START.toISOString() }] });
  });

  it("sends nothing for a run without tool calls", async () => {
    const fetcher = (async () => assert.fail("nothing to send")) as unknown as typeof fetch;

    assert.deepEqual(await sendToolCalls(batch, new RunToolCallRecorder(), fetcher), { ok: true, value: { stored: 0 } });
  });

  it("answers a refusal or a dead PowerLoom instead of throwing", async () => {
    const refused = (async () => new Response(JSON.stringify({ detail: "work isn't a vault." }), { status: 404 })) as unknown as typeof fetch;
    const down = (async () => { throw new Error("connect ECONNREFUSED"); }) as unknown as typeof fetch;

    assert.deepEqual(await sendToolCalls(batch, recorded(), refused), { ok: false, error: "work isn't a vault.", status: 404 });
    assert.deepEqual(await sendToolCalls(batch, recorded(), down), { ok: false, error: "PowerLoom gave no usable answer: connect ECONNREFUSED", status: null });
  });
});
