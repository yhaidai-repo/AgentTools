import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { ShellRoute } from "../../models/ShellRoute";
import type { ToolDefinition } from "../../models/ToolDefinition";
import type { ToolPolicy } from "../../models/ToolPolicy";
import type { ToolResult } from "../../models/ToolResult";
import { NO_HOST_REASON } from "../../shell/noHostReason";
import { FakeFileHost, FakeShellHost } from "../../testSupport/fakeRunHosts";
import type { WorktreeToolOptions } from "./models/WorktreeToolOptions";
import { worktreeTools } from "./worktreeTools";

const ROOT = "/repo-cache/.worktrees/cache/repo/branch";
const allowAll: ToolPolicy = () => ({ allow: true });

describe("worktree tools", () => {
  let files: FakeFileHost;
  let host: FakeShellHost;

  beforeEach(() => {
    files = new FakeFileHost();
    host = new FakeShellHost();
  });

  function options(changes: Partial<WorktreeToolOptions> = {}): WorktreeToolOptions {
    return { cwd: ROOT, read: true, edit: true, shell: true, policy: allowAll, signal: new AbortController().signal, files, host, route: null, ...changes };
  }

  async function call(tools: ToolDefinition<any>[], name: string, input: unknown): Promise<ToolResult> {
    const tool = tools.find((candidate) => candidate.name === name);

    assert.ok(tool, `${name} is offered`);

    return tool.handler(input as never);
  }

  it("offers only the tools the grants allow", () => {
    assert.deepEqual(worktreeTools(options()).map((tool) => tool.name), ["Read", "Edit", "Write", "Bash"]);
    assert.deepEqual(worktreeTools(options({ edit: false, shell: false })).map((tool) => tool.name), ["Read"]);
    assert.deepEqual(worktreeTools(options({ read: false, edit: false })).map((tool) => tool.name), ["Bash"]);
  });

  it("sends the file tools to the file host with absolute paths, relative ones taken from the worktree", async () => {
    files.files.set(`${ROOT}/a.txt`, "one\ntwo\nthree");
    const tools = worktreeTools(options());

    assert.equal((await call(tools, "Read", { file_path: "a.txt", offset: 2, limit: 1 })).text, "2\ttwo");
    assert.equal((await call(tools, "Write", { file_path: ".planning/deep/p.md", content: "plan" })).isError, undefined);
    assert.equal(files.files.get(`${ROOT}/.planning/deep/p.md`), "plan");
    assert.equal((await call(tools, "Edit", { file_path: `${ROOT}/a.txt`, old_string: "two", new_string: "2" })).isError, undefined);
    assert.equal(files.files.get(`${ROOT}/a.txt`), "one\n2\nthree");
  });

  it("reads GSD's $HOME form from the worktree's read-only copy", async () => {
    files.files.set(`${ROOT}/.codex/gsd-core/references/x.md`, "text");

    assert.equal((await call(worktreeTools(options()), "Read", { file_path: "$HOME/.codex/gsd-core/references/x.md" })).text, "1\ttext");
    assert.equal((await call(worktreeTools(options()), "Read", { file_path: "~/.codex/gsd-core/references/x.md" })).text, "1\ttext");
  });

  it("asks the policy about the path as the file host gets it: normalized, relative to the worktree", async () => {
    const asked: unknown[] = [];
    const tools = worktreeTools(options({ policy: (policyCall) => { asked.push(policyCall.input); return { allow: true }; } }));

    await call(tools, "Write", { file_path: ".planning/../src/x.ts", content: "x" });
    await call(tools, "Write", { file_path: ".planning//config.json", content: "x" });
    await call(tools, "Read", { file_path: "../outside.txt" });

    assert.deepEqual(asked.map((input) => (input as { file_path: string }).file_path), ["src/x.ts", ".planning/config.json", "/repo-cache/.worktrees/cache/repo/outside.txt"]);
  });

  it("stops at the policy: a denied call returns its reason and the host is never asked", async () => {
    const refusing: ToolPolicy = (policyCall) => policyCall.name === "Write" || policyCall.name === "Bash" ? { allow: false, reason: `${policyCall.name} was blocked: nothing here` } : { allow: true };
    const tools = worktreeTools(options({ policy: refusing }));

    assert.deepEqual(await call(tools, "Write", { file_path: "a.txt", content: "x" }), { text: "Write was blocked: nothing here", isError: true });
    assert.deepEqual(await call(tools, "Bash", { command: "ls" }), { text: "Bash was blocked: nothing here", isError: true });
    assert.deepEqual(files.calls, []);
    assert.deepEqual(host.calls, []);
  });

  it("has no file tools without a file host and no shell without a shell host, and never falls back to the runner", async () => {
    const tools = worktreeTools(options({ files: null, host: null }));
    const read = await call(tools, "Read", { file_path: "a.txt" });
    const bash = await call(tools, "Bash", { command: "ls" });

    assert.equal(read.isError, true);
    assert.match(read.text, /no sandbox is reachable/);
    assert.deepEqual(bash, { text: NO_HOST_REASON, isError: true });
  });

  it("runs a command in the shell host, from the worktree, with the call's timeout and the run's signal", async () => {
    const controller = new AbortController();
    host = new FakeShellHost(() => ({ exitCode: 0, output: "done" }));
    const result = await call(worktreeTools(options({ signal: controller.signal, host })), "Bash", { command: "ls", timeout: 5000 });

    assert.deepEqual(result, { text: "done", isError: false });
    assert.equal(host.calls[0].command, "ls");
    assert.equal(host.calls[0].cwd, ROOT);
    assert.equal(host.calls[0].timeoutMs, 5000);
    assert.equal(host.calls[0].background, false);
    assert.equal(host.calls[0].signal, controller.signal);
  });

  it("caps the timeout, passes background on and names every call", async () => {
    const tools = worktreeTools(options());

    await call(tools, "Bash", { command: "npm start", timeout: 99_999_999, run_in_background: true });
    await call(tools, "Bash", { command: "ls" });

    assert.equal(host.calls[0].timeoutMs, 600_000);
    assert.equal(host.calls[0].background, true);
    assert.equal(host.calls[1].timeoutMs, 120_000);
    assert.notEqual(host.calls[0].callId, host.calls[1].callId);
  });

  it("starts the next command where the last one ended, as the Claude tool's shell does", async () => {
    host = new FakeShellHost((hostCall) => hostCall.command.startsWith("cd") ? { exitCode: 0, output: "", folder: `${ROOT}/sub` } : { exitCode: 0, output: "" });
    const tools = worktreeTools(options({ host }));

    await call(tools, "Bash", { command: "cd sub" });
    await call(tools, "Bash", { command: "pwd" });

    assert.deepEqual(host.calls.map((hostCall) => hostCall.cwd), [ROOT, `${ROOT}/sub`]);
  });

  it("reports a failing command with its exit code, and a host that fails refuses the call", async () => {
    host = new FakeShellHost((hostCall) => { if (hostCall.command === "boom") { throw new Error("service down"); } return { exitCode: 3, output: "out" }; });
    const tools = worktreeTools(options({ host }));

    assert.deepEqual(await call(tools, "Bash", { command: "echo out; exit 3" }), { text: "out\n[exit code 3]", isError: true });
    assert.match((await call(tools, "Bash", { command: "boom" })).text, /could not run in the run's sandbox \(service down\)/);
  });

  it("returns what a file holds as it is: no word in a result is reworded", async () => {
    files.files.set(`${ROOT}/a.txt`, "use read_note and /gsd-plan-phase here");
    const tools = worktreeTools(options());

    assert.ok(tools.every((tool) => tool.verbatim === true));
    assert.equal((await call(tools, "Read", { file_path: "a.txt" })).text, "1\tuse read_note and /gsd-plan-phase here");
  });

  describe("the shell route", () => {
    function route(answer: (command: string) => { exitCode: number; output: string } | null): ShellRoute {
      return { run: async (command) => answer(command) };
    }

    it("answers a build before the policy and the host", async () => {
      const refusing: ToolPolicy = () => ({ allow: false, reason: "no" });
      const tools = worktreeTools(options({ policy: refusing, route: route((command) => command === "dotnet build" ? { exitCode: 0, output: "Build succeeded" } : null) }));

      assert.deepEqual(await call(tools, "Bash", { command: "dotnet build" }), { text: "Build succeeded", isError: false });
      assert.deepEqual(await call(tools, "Bash", { command: "ls" }), { text: "no", isError: true });
      assert.deepEqual(host.calls, []);
    });

    it("refuses the command when the route fails, instead of running it in the shell host", async () => {
      const failing: ShellRoute = { run: async () => { throw new Error("restore failed"); } };
      const result = await call(worktreeTools(options({ route: failing })), "Bash", { command: "dotnet build" });

      assert.equal(result.isError, true);
      assert.match(result.text, /could not run where the host routes it \(restore failed\)/);
      assert.deepEqual(host.calls, []);
    });
  });
});
