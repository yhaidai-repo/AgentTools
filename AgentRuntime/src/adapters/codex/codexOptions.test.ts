import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentRequest } from "../../models/AgentRequest";
import { codexOptions, codexThreadOptions } from "./codexOptions";
import type { CodexToolServer } from "./CodexToolServer";

const server = { url: "http://127.0.0.1:1/mcp", token: "token" } as CodexToolServer;

function request(changes: Partial<AgentRequest> = {}): AgentRequest {
  return { runId: "run", model: { provider: "openai-codex", model: "m", effort: "high" }, systemPrompt: "system", firstMessage: "hello", tools: [], limits: { maxTurns: 5, timeoutMs: 1000 }, ...changes };
}

function features(changes: Partial<AgentRequest>): Record<string, unknown> {
  return (codexOptions(request(changes), "home", server, []).config as { features: Record<string, unknown> }).features;
}

test("starts sub-agents only for a run granted them, and never gives Codex its own shell", () => {
  assert.equal(features({}).multi_agent, false);
  assert.equal(features({ capabilities: { subAgents: true } }).multi_agent, true);
  assert.equal(features({ capabilities: { subAgents: true, shell: true, editCode: true } }).shell_tool, false);
});

test("works in an empty folder of the runner's own, never in the run's worktree, read-only, without network", () => {
  const own = codexThreadOptions(request({ cwd: "/work/tree" }), "/tmp/empty");
  const none = codexThreadOptions(request(), "/tmp/empty");

  assert.equal(own.workingDirectory, "/tmp/empty");
  assert.equal(none.workingDirectory, "/tmp/empty");
  assert.equal(own.sandboxMode, "read-only");
  assert.equal(own.networkAccessEnabled, false);
  assert.equal(own.approvalPolicy, "never");
});
