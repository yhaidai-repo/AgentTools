import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { AgentRequest } from "../../models/AgentRequest";
import type { ToolPolicyCall } from "../../models/ToolPolicyCall";
import { RunAbort } from "../../RunAbort";
import { isOwnToolResult } from "./ownToolResult";
import { buildSdkOptions } from "./sdkOptions";
import { secretsGuard, secretsGuardFor } from "./secretsGuard";

const SESSION = "1b2c3d4e-0000-4000-8000-123456789abc";
const OTHER_SESSION = "9f8e7d6c-0000-4000-8000-123456789abc";

describe("secretsGuardFor: the run's own tool-result files", () => {
  let configDir = "";
  let own = "";

  before(() => {
    configDir = mkdtempSync(join(tmpdir(), "agent-sessions-")).replace(/\\/g, "/");
    own = `${configDir}/projects/-workspace/${SESSION}/tool-results`;

    mkdirSync(own, { recursive: true });
    mkdirSync(`${configDir}/projects/-workspace/${OTHER_SESSION}/tool-results`, { recursive: true });
    writeFileSync(`${own}/mcp-x.txt`, "result");
    writeFileSync(`${own}/secrets.json`, "{}");
    writeFileSync(`${own}/.env`, "A=1");
    writeFileSync(`${own}/..txt`, "x");
    writeFileSync(`${configDir}/projects/-workspace/${OTHER_SESSION}/tool-results/mcp-y.txt`, "other");
    writeFileSync(`${configDir}/projects/-workspace/${SESSION}/transcript.jsonl`, "{}");
    writeFileSync(`${configDir}/.credentials.json`, "{}");
  });

  after(() => rmSync(configDir, { recursive: true, force: true }));

  const callOf = (name: string, input: Record<string, unknown>): ToolPolicyCall => ({ callId: "toolu_1", name, input, taskId: null, agentType: null });
  const decide = (name: string, input: Record<string, unknown>) => secretsGuardFor({ configDir, sessionId: SESSION })(callOf(name, input));
  const isOwn = (name: string, input: Record<string, unknown>) => isOwnToolResult(callOf(name, input), { configDir, sessionId: SESSION });

  it("allows Read of a file in its own session's tool-results folder", async () => {
    assert.deepEqual(await decide("Read", { file_path: `${own}/mcp-x.txt` }), { allow: true });
  });

  it("allows Grep on that file", async () => {
    assert.deepEqual(await decide("Grep", { pattern: "res", path: `${own}/mcp-x.txt` }), { allow: true });
  });

  for (const [name, build] of [
    ["another session's tool-result file", () => ({ file_path: `${configDir}/projects/-workspace/${OTHER_SESSION}/tool-results/mcp-y.txt` })],
    ["another file of the session folder", () => ({ file_path: `${configDir}/projects/-workspace/${SESSION}/transcript.jsonl` })],
    ["the credentials file", () => ({ file_path: `${configDir}/.credentials.json` })],
    ["a path with ..", () => ({ file_path: `${own}/../transcript.jsonl` })],
    ["a path with .. back to the root", () => ({ file_path: `${own}/../../../../.credentials.json` })],
    ["an encoded separator", () => ({ file_path: `${own}%2f..%2ftranscript.jsonl` })],
    ["an encoded dot", () => ({ file_path: `${own}/%2e%2e/transcript.jsonl` })],
    ["a backslash separator", () => ({ file_path: `${own}\\mcp-x.txt` })],
    ["a doubled separator", () => ({ file_path: `${own}//mcp-x.txt` })],
    ["a nested folder in tool-results", () => ({ file_path: `${own}/sub/mcp-x.txt` })],
    ["the tool-results folder itself", () => ({ file_path: own })],
    ["a file named like secrets", () => ({ file_path: `${own}/secrets.json` })],
    ["an env file in the folder", () => ({ file_path: `${own}/.env` })],
    ["a missing file", () => ({ file_path: `${own}/missing.txt` })],
  ] as const) {
    it(`denies Read of ${name}`, async () => {
      assert.equal(await isOwn("Read", build()), false);
    });
  }

  it("does not treat Grep with a glob, Glob, Bash, Write or Edit as the own file's read", async () => {
    const file = `${own}/mcp-x.txt`;

    assert.equal(await isOwn("Grep", { pattern: "a", path: file, glob: "*" }), false);
    assert.equal(await isOwn("Glob", { pattern: `${own}/*` }), false);
    assert.equal(await isOwn("Bash", { command: `cat ${file}` }), false);
    assert.equal(await isOwn("Write", { file_path: file }), false);
    assert.equal(await isOwn("Edit", { file_path: file }), false);
  });

  it("denies a link in the tool-results folder that leads to another file", async () => {
    try {
      symlinkSync(`${configDir}/.credentials.json`, `${own}/link.txt`);
    } catch {
      return;
    }

    assert.equal(await isOwn("Read", { file_path: `${own}/link.txt` }), false);
  });

  it("does not open the files of a config dir the guard was not given", async () => {
    assert.equal(await isOwnToolResult(callOf("Read", { file_path: `${own}/mcp-x.txt` }), { configDir: `${configDir}/elsewhere`, sessionId: SESSION }), false);
  });

  it("allows nothing under the folder without a session id or a config dir", async () => {
    const file = `/agent-sessions/projects/-workspace/${SESSION}/tool-results/mcp-x.txt`;
    const call = { callId: "t", name: "Read", input: { file_path: file }, taskId: null, agentType: null };

    assert.equal((await secretsGuardFor({ configDir: "/agent-sessions" })(call)).allow, false);
    assert.equal((await secretsGuardFor({ sessionId: SESSION })(call)).allow, false);
    assert.equal((await secretsGuard(call)).allow, false);
  });

  it("does not open anything for a session id that is not a UUID", async () => {
    assert.equal(await isOwnToolResult(callOf("Read", { file_path: `${own}/mcp-x.txt` }), { configDir, sessionId: ".*" }), false);
  });

  it("keeps everything else under /agent-sessions blocked through the guard", async () => {
    const guard = secretsGuardFor({ configDir: "/agent-sessions", sessionId: SESSION });

    for (const path of [`/agent-sessions/projects/-w/${OTHER_SESSION}/tool-results/a.txt`, "/agent-sessions/.credentials.json", `/agent-sessions/projects/-w/${SESSION}/x.jsonl`, `/agent-sessions/projects/-w/${SESSION}/tool-results/../x.jsonl`]) {
      assert.equal((await guard(callOf("Read", { file_path: path }))).allow, false);
    }

    assert.equal((await guard(callOf("Bash", { command: `cat /agent-sessions/projects/-w/${SESSION}/tool-results/a.txt` }))).allow, false);
    assert.equal((await guard(callOf("Write", { file_path: `/agent-sessions/projects/-w/${SESSION}/tool-results/a.txt` }))).allow, false);
  });

  it("is wired into a run's options from its config dir and conversation", async () => {
    const abort = new RunAbort(2000);
    const request: AgentRequest = { runId: "run-1", model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, systemPrompt: "s", firstMessage: "h", tools: [], limits: { maxTurns: 10, timeoutMs: 2000 }, capabilities: { readCode: true }, env: { CLAUDE_CONFIG_DIR: configDir } };
    const options = await buildSdkOptions(request, abort, { projectDir: "D:/host", conversation: { id: SESSION, continues: null }, apiProxied: false });
    const [hook] = options.hooks?.PreToolUse?.[0].hooks ?? [];
    const input = (file: string) => ({ hook_event_name: "PreToolUse" as const, tool_name: "Read", tool_input: { file_path: file }, tool_use_id: "t", session_id: "s", transcript_path: "", cwd: "" });
    const decision = async (file: string) => ((await hook(input(file), "t", { signal: abort.controller.signal })) as { hookSpecificOutput?: { permissionDecision?: string } }).hookSpecificOutput?.permissionDecision;

    abort.dispose();

    assert.notEqual(await decision(`${own}/mcp-x.txt`), "deny");
  });
});
