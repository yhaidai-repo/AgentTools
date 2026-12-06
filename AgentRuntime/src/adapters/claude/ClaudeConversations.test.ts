import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { ClaudeAgentSdkRuntime } from "./ClaudeAgentSdkRuntime";
import type { ClaudeConversations } from "./ClaudeConversations";

const CONVERSATION = "7c1f9a52-3d4e-4b6a-9f10-2a8e5d6c4b31";
const TIMESTAMP = "2026-12-01T10:00:00.000Z";

describe("the conversations a Claude runtime keeps", () => {
  let configDir: string;
  let previousConfigDir: string | undefined;

  beforeEach(async () => {
    configDir = await mkdtemp(join(tmpdir(), "claude-conversations-"));
    previousConfigDir = process.env.CLAUDE_CONFIG_DIR;
    process.env.CLAUDE_CONFIG_DIR = configDir;
  });

  afterEach(async () => {
    if (previousConfigDir === undefined) {
      delete process.env.CLAUDE_CONFIG_DIR;
    } else {
      process.env.CLAUDE_CONFIG_DIR = previousConfigDir;
    }

    await rm(configDir, { recursive: true, force: true });
  });

  it("finds a conversation a run wrote in its worktree, not in the runner's folder", async () => {
    await writeTranscript(join(tmpdir(), "worktrees", "pbi-9000023"), CONVERSATION);

    assert.equal(await keptConversations().exists(CONVERSATION), true);
  });

  it("finds a conversation a run without a worktree wrote in the runner's folder", async () => {
    await writeTranscript(process.cwd(), CONVERSATION);

    assert.equal(await keptConversations().exists(CONVERSATION), true);
  });

  it("does not find a conversation no run wrote", async () => {
    await writeTranscript(join(tmpdir(), "worktrees", "pbi-9000023"), "0b4d7e21-8a6c-4f35-b2d9-1e7c3a5f8d60");

    assert.equal(await keptConversations().exists(CONVERSATION), false);
  });

  it("reads the tool calls of a conversation a run wrote in its worktree", async () => {
    await writeTranscript(join(tmpdir(), "worktrees", "pbi-9000023"), CONVERSATION);

    const calls = await keptConversations().toolCalls(CONVERSATION);

    assert.deepEqual(calls.map((call) => call.callId), ["toolu_1"]);
  });

  it("removes a conversation a run wrote in its worktree", async () => {
    await writeTranscript(join(tmpdir(), "worktrees", "pbi-9000023"), CONVERSATION);
    const conversations = keptConversations();

    await conversations.remove(CONVERSATION);

    assert.equal(await conversations.exists(CONVERSATION), false);
  });

  async function writeTranscript(folder: string, id: string): Promise<void> {
    const projectFolder = join(configDir, "projects", folder.replace(/[^a-zA-Z0-9]/g, "-"));

    await mkdir(projectFolder, { recursive: true });
    await writeFile(join(projectFolder, `${id}.jsonl`), transcript(folder, id));
  }
});

function keptConversations(): ClaudeConversations {
  return new ClaudeAgentSdkRuntime(true).conversations as ClaudeConversations;
}

function transcript(cwd: string, sessionId: string): string {
  const shared = { cwd, sessionId, timestamp: TIMESTAMP, isSidechain: false, userType: "external", version: "2.1.0" };
  const lines = [
    { ...shared, type: "user", uuid: "u1", parentUuid: null, message: { role: "user", content: "Plan the task" } },
    { ...shared, type: "assistant", uuid: "a1", parentUuid: "u1", message: { role: "assistant", content: [{ type: "tool_use", id: "toolu_1", name: "Read", input: { file_path: "a.txt" } }] } },
    { ...shared, type: "user", uuid: "u2", parentUuid: "a1", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "text" }] } },
  ];

  return `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`;
}
