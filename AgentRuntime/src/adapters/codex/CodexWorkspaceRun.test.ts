import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CodexOptions, ThreadEvent, ThreadOptions } from "@openai/codex-sdk";
import type { AgentRequest } from "../../models/AgentRequest";
import type { ToolPolicy } from "../../models/ToolPolicy";
import { FakeFileHost, FakeShellHost } from "../../testSupport/fakeRunHosts";
import { CodexSdkRuntime } from "./CodexSdkRuntime";
import type { CodexClientFactory } from "./models/CodexClientFactory";

const ROOT = "/repo-cache/.worktrees/cache/repo/branch";

const planningOnly: ToolPolicy = (call) => {
  const target = (call.input as { file_path?: string } | null)?.file_path;

  return (call.name === "Edit" || call.name === "Write") && target !== undefined && !target.split(/[\\/]/).includes(".planning")
    ? { allow: false, reason: `${call.name} was blocked: planning is read-only on code; only files under .planning/ may be written.` }
    : { allow: true };
};

// A real Codex thread is out of reach without a model; this one stands in for it and works the run's MCP server the way Codex would: over HTTP with the run's
// token. The sandbox is a fake shell host and a fake file host, which record what reaches them.
test("a GSD run on Codex works in its worktree through the guarded tools over MCP, and only through the sandbox hosts", async () => {
  const home = await mkdtemp(join(tmpdir(), "codex-home-"));
  const files = new FakeFileHost();
  const host = new FakeShellHost((call) => ({ exitCode: 0, output: `ran ${call.command}` }));
  const seen: { options?: CodexOptions; thread?: ThreadOptions; input?: string; tools: string[]; replies: Record<string, string> } = { tools: [], replies: {} };

  const factory: CodexClientFactory = (options) => {
    seen.options = options;
    const thread = {
      async runStreamed(input: string) {
        seen.input = input;

        return { events: stream() };
      },
    };

    return { startThread: (threadOptions) => { seen.thread = threadOptions; return thread; }, resumeThread: () => thread };
  };

  async function* stream(): AsyncIterable<ThreadEvent> {
    const agent = (seen.options?.config as any).mcp_servers.agent;
    const client = new Client({ name: "test", version: "1" });

    await client.connect(new StreamableHTTPClientTransport(new URL(agent.url), { requestInit: { headers: agent.http_headers } }));
    seen.tools = (await client.listTools()).tools.map((tool) => tool.name);

    for (const [label, name, args] of [
      ["plan", "Write", { file_path: ".planning/PLAN.md", content: "plan" }],
      ["code", "Write", { file_path: "src/code.ts", content: "x" }],
      ["push", "Bash", { command: "git push origin main" }],
      ["outside", "Write", { file_path: "../../x.txt", content: "x" }],
      ["secret", "Read", { file_path: ".env" }],
      ["read", "Read", { file_path: ".planning/PLAN.md" }],
      ["tool", "Bash", { command: "node .codex/gsd-core/bin/gsd-tools.cjs planning inspect" }],
    ] as const) {
      const result = await client.callTool({ name, arguments: args });

      seen.replies[label] = (result.content as { text: string }[])[0].text;
    }

    await client.close();

    yield { type: "thread.started", thread_id: "thread-1" };
    yield { type: "item.completed", item: { id: "m", type: "agent_message", text: "planned" } };
    yield { type: "turn.completed", usage: { input_tokens: 1, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: 1, reasoning_output_tokens: 0 } };
  }

  const request: AgentRequest = {
    runId: "run-1",
    model: { provider: "openai-codex", model: "model-test", effort: "high" },
    systemPrompt: "Plan with /gsd-new-project",
    firstMessage: "/gsd-new-project --auto @.planning/PBI.md",
    tools: [],
    limits: { maxTurns: 10, timeoutMs: 20_000 },
    cwd: ROOT,
    capabilities: { readCode: true, editCode: true, shell: true },
    toolPolicy: planningOnly,
    shellHost: host,
    fileHost: files,
    extensions: { plugins: [], skills: [], agents: {}, settings: {}, cliHome: "/runner/gsd-home" },
    workspace: { repo: { name: "repo", remoteUrl: "u", defaultBranch: "main" }, branch: "powerloom/pbi-1", baseBranch: "main", gsd: true },
  };

  try {
    const events = [];

    for await (const event of new CodexSdkRuntime({ codexHome: home }, factory).run(request)) {
      events.push(event);
    }

    assert.equal((events.at(-1) as { reason: string }).reason, "success");
    assert.notEqual(seen.thread?.workingDirectory, ROOT, "the thread works in a folder of the runner's own, never the worktree");
    assert.equal(seen.thread?.sandboxMode, "read-only");
    assert.equal(seen.thread?.networkAccessEnabled, false);
    assert.equal((seen.options?.config as any).features.shell_tool, false);
    assert.equal((seen.options?.env as Record<string, string>).HOME, "/runner/gsd-home");
    assert.equal(seen.input, "$gsd-new-project --auto @.planning/PBI.md");
    assert.match((seen.options?.config as any).developer_instructions, /^Plan with \$gsd-new-project[\s\S]*Bash = mcp__agent__Bash[\s\S]*Your worktree is \/repo-cache[\s\S]*GSD runs here as Codex skills/);
    assert.deepEqual(seen.tools, ["Read", "Edit", "Write", "Bash"]);
    assert.equal(files.files.get(`${ROOT}/.planning/PLAN.md`), "plan");
    assert.match(seen.replies.code, /planning is read-only on code/);
    assert.match(seen.replies.push, /git push is not allowed/);
    assert.match(seen.replies.outside, /outside the run's folder/);
    assert.match(seen.replies.secret, /secret file/);
    assert.equal(seen.replies.read, "1\tplan");
    assert.equal(seen.replies.tool, "ran node .codex/gsd-core/bin/gsd-tools.cjs planning inspect");
    assert.deepEqual(host.calls.map((call) => call.command), ["node .codex/gsd-core/bin/gsd-tools.cjs planning inspect"]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
