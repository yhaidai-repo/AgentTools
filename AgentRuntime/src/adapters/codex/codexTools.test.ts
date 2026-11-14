import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, it } from "node:test";
import { z } from "zod";
import type { AgentRequest } from "../../models/AgentRequest";
import type { ToolDefinition } from "../../models/ToolDefinition";
import type { ToolPolicy } from "../../models/ToolPolicy";
import { FakeFileHost, FakeShellHost } from "../../testSupport/fakeRunHosts";
import { codexTools } from "./codexTools";

const ROOT = "/repo-cache/.worktrees/cache/repo/branch";
const GRANTS = { readCode: true, editCode: true, shell: true };
const note: ToolDefinition<any> = { name: "read_note", description: "", input: { path: z.string() }, handler: async ({ path }) => ({ text: "note " + path }) };

// What a planning run asks of Edit and Write: only files under .planning/.
const planningOnly: ToolPolicy = (call) => {
  const target = (call.input as { file_path?: string } | null)?.file_path;

  return (call.name === "Edit" || call.name === "Write") && target !== undefined && !target.split(/[\\/]/).includes(".planning")
    ? { allow: false, reason: `${call.name} was blocked: planning is read-only on code.` }
    : { allow: true };
};

describe("codexTools", () => {
  let files: FakeFileHost;
  let host: FakeShellHost;

  beforeEach(() => {
    files = new FakeFileHost();
    host = new FakeShellHost();
  });

  function request(changes: Partial<AgentRequest> = {}): AgentRequest {
    return { runId: "run", model: { provider: "openai-codex", model: "m", effort: "high" }, systemPrompt: "", firstMessage: "", tools: [note], limits: { maxTurns: 5, timeoutMs: 1000 }, cwd: ROOT, capabilities: GRANTS, fileHost: files, shellHost: host, ...changes };
  }

  const tools = (changes: Partial<AgentRequest> = {}) => codexTools(request(changes), new AbortController().signal);

  async function text(list: ToolDefinition<any>[], name: string, input: unknown): Promise<string> {
    return (await list.find((tool) => tool.name === name)!.handler(input as never)).text;
  }

  it("offers only the request's tools to a run without a folder", () => {
    assert.deepEqual(tools({ cwd: undefined }).map((tool) => tool.name), ["read_note"]);
  });

  it("adds the worktree tools the grants allow to a run in a folder", () => {
    assert.deepEqual(tools().map((tool) => tool.name), ["read_note", "Read", "Edit", "Write", "Bash"]);
    assert.deepEqual(tools({ capabilities: { readCode: true } }).map((tool) => tool.name), ["read_note", "Read"]);
    assert.deepEqual(tools({ capabilities: undefined }).map((tool) => tool.name), ["read_note"]);
  });

  it("keeps every write inside the folder, as a Claude run's workspace guard does, and never reaches the host with a refused call", async () => {
    const list = tools();

    assert.match(await text(list, "Write", { file_path: "../escape.txt", content: "x" }), /outside the run's folder/);
    assert.match(await text(list, "Bash", { command: "git push origin main" }), /git push is not allowed/);
    assert.match(await text(list, "Bash", { command: "git fetch origin" }), /git fetch is not allowed/);
    assert.deepEqual(host.calls, []);
    assert.deepEqual(files.calls, []);
  });

  it("leaves what a command does to its sandbox: any program, variable, redirect or path goes to the host", async () => {
    const list = tools();
    const commands = ["cat /etc/passwd", "cat $(echo /var/log/x)", "env > out.txt", "node -e \"console.log(process.env.HOME)\"", "git -c core.hooksPath=x commit -m y", "curl https://example.com"];

    for (const command of commands) {
      await text(list, "Bash", { command });
    }

    assert.deepEqual(host.calls.map((call) => call.command), commands);
  });

  it("keeps secret files away from the file tools and the shell", async () => {
    const list = tools();

    assert.match(await text(list, "Read", { file_path: ".env" }), /secret file/);
    assert.match(await text(list, "Bash", { command: "cat appsettings.Production.json" }), /secret file/);
    assert.deepEqual(files.calls, []);
  });

  it("applies the request's own policy on top: planning writes only under .planning/", async () => {
    const list = tools({ toolPolicy: planningOnly });

    assert.match(await text(list, "Write", { file_path: "src/code.ts", content: "x" }), /planning is read-only on code/);
    assert.match(await text(list, "Write", { file_path: ".planning/../src/code.ts", content: "x" }), /planning is read-only on code/);
    assert.equal(await text(list, "Write", { file_path: ".planning/plan.md", content: "x" }), `Wrote ${ROOT}/.planning/plan.md (1 bytes).`);
  });

  it("asks the request's policy before the run's own tools too", async () => {
    const refuseNotes: ToolPolicy = (call) => call.name === "read_note" ? { allow: false, reason: "no notes" } : { allow: true };

    assert.equal(await text(tools({ toolPolicy: refuseNotes }), "read_note", { path: "a" }), "no notes");
    assert.equal(await text(tools(), "read_note", { path: "a" }), "note a");
  });

  it("refuses the control files a run does not write, in the file tools; the sandbox mounts them read-only besides", async () => {
    const list = tools();

    assert.match(await text(list, "Write", { file_path: ".claude/gsd-core/bin/gsd-tools.cjs", content: "x" }), /control file/);
    assert.match(await text(list, "Write", { file_path: ".planning/../.git/hooks/pre-commit", content: "x" }), /control file/);
    assert.match(await text(list, "Edit", { file_path: ".codex/config.toml", old_string: "a", new_string: "b" }), /control file/);
  });

  it("runs an allowed command in the shell host", async () => {
    host = new FakeShellHost(() => ({ exitCode: 0, output: "On branch x" }));

    assert.equal(await text(tools({ shellHost: host }), "Bash", { command: "git status" }), "On branch x");
    assert.equal(host.calls[0].cwd, ROOT);
  });
});

describe("codexTools and links in the worktree", () => {
  it("refuses a file call whose path goes through a link that leads out of the worktree, before the file host is asked", async (context) => {
    const root = await mkdtemp(join(tmpdir(), "codex-tools-links-"));
    const folder = join(root, "w");
    const files = new FakeFileHost();

    try {
      await mkdir(join(folder, "docs"), { recursive: true });
      await writeFile(join(root, "outside.txt"), "x");

      try {
        await symlink(join(root, "outside.txt"), join(folder, "docs", "x"));
      } catch (error) {
        return context.skip(`no link on this machine: ${(error as Error).message}`);
      }

      const list = codexTools({ runId: "r", model: { provider: "openai-codex", model: "m", effort: "high" }, systemPrompt: "", firstMessage: "", tools: [], limits: { maxTurns: 5, timeoutMs: 1000 }, cwd: folder, capabilities: GRANTS, fileHost: files }, new AbortController().signal);

      assert.match((await list.find((tool) => tool.name === "Read")!.handler({ file_path: "docs/x" } as never)).text, /leads out of the run's folder through a symbolic link/);
      assert.deepEqual(files.calls, []);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
