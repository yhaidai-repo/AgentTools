import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { CommandResult, RestoreResult, SandboxClient } from "@powerloom/sandbox";
import type { AgentDeps } from "../models/AgentDeps";
import type { DiffFile } from "../review/models/DiffFile";
import type { RepoSetups } from "../sandbox/models/RepoSetups";
import { tarMembersOf } from "../sandbox/tarMembersOf";
import type { ReviewChecksInput } from "./models/ReviewChecksInput";
import { runReviewChecks } from "./reviewChecksEngine";

// The engine's flow against a fake sandbox service and repo cache: what is copied in, what the packages are restored from, what runs where, and what is cleaned up.
const info = { id: "box1", owner: "powerloom-run-9-checks", expiresAt: "2026-11-18T12:00:00.000Z", workspace: "/workspace", image: "powerloom-sandbox", toolchains: "" };
const restored: RestoreResult = { ok: true, steps: [{ label: "restore", exitCode: 0, durationMs: 1, output: "" }], skipped: [], packagesPath: "/packages" };
const limits = { commandTimeoutMs: 60_000, totalMs: 600_000, maxFindings: 30, maxFiles: 200 };

const root = mkdtempSync(join(tmpdir(), "review-checks-"));
const cacheRoot = join(root, "cache");

function folderWith(folder: string, files: Record<string, string>): string {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(join(folder, file, ".."), { recursive: true });
    writeFileSync(join(folder, file), content);
  }

  return folder;
}

folderWith(join(cacheRoot, "orders"), { "cached.txt": "the default branch", "Orders.sln": "" });
folderWith(join(cacheRoot, "Shared"), { "Shared.cs": "" });

const headPath = folderWith(join(root, "head", "orders"), { "src/A.cs": "head", "Orders.sln": "head" });

interface Printed {
  exitCode: number;
  diagnostics: string[];
}

function printed(exitCode: number, ...diagnostics: string[]): Printed {
  return { exitCode, diagnostics };
}

// What the service answers for a wrapped line: the finding lines, then the line's own random marker with the exit code, then the log's end.
function answerTo(command: string, what: Printed): CommandResult {
  const marker = /echo "(@@check-exit-[\w-]+) \$code"/.exec(command)?.[1] ?? "no marker";
  const output = [...what.diagnostics, `${marker} ${what.exitCode}`, "the log's end"].join("\n");

  return { exitCode: 0, output, truncated: false, timedOut: false, durationMs: 5, outputFile: "/workspace/.out/1.log" };
}

function fileOf(path: string, status: DiffFile["status"] = "modified"): DiffFile {
  return { path, oldPath: null, status, added: 1, removed: 0, patch: "" };
}

function input(overrides: Partial<ReviewChecksInput> = {}): ReviewChecksInput {
  return {
    runId: 9,
    repo: { name: "orders", remoteUrl: "", defaultBranch: "main", catalogName: "orders" },
    checkout: { path: headPath, sourceCommit: "headcommit", targetCommit: "targetcommit", mergeBase: "basecommit" },
    files: [fileOf("src/A.cs")],
    checks: [{ name: "build", command: "make" }],
    limits,
    ...overrides,
  };
}

interface Scenario {
  head?: Printed;
  base?: Printed;
  restore?: RestoreResult;
  setups?: RepoSetups;
  noSandbox?: boolean;
  /** The service lost the sandbox: every command is answered with its "No sandbox" refusal. */
  gone?: boolean;
  cleanupFails?: boolean;
  uploadMs?: number;
  catalogue?: { id: string; name: string; remoteUrl: string; defaultBranch: string; excluded: boolean }[];
}

function fakeDb(rows: unknown[]) {
  return { select: () => ({ from: () => ({ where: () => Object.assign(Promise.resolve(rows), { orderBy: async () => rows }) }) }) };
}

function setup(scenario: Scenario = {}) {
  const calls: string[] = [];
  const commands: string[] = [];
  const uploads: { name: string; files: string[] }[] = [];
  const restores: { repo: string; target: string; siblings: string[]; files: string[] }[] = [];
  const checkedOut: string[] = [];
  const client: Partial<SandboxClient> = {
    open: async (request) => { calls.push(`open ${request.owner} mounted=${request.worktree !== undefined} ttl=${request.ttlMinutes}`); return { ok: true, value: info }; },
    uploadRepo: async (_id, name, tar) => { await new Promise((resolve) => setTimeout(resolve, scenario.uploadMs ?? 0)); uploads.push({ name, files: await tarMembersOf(tar) }); return { ok: true, value: { path: `/workspace/${name}`, files: 1 } }; },
    restore: async (_id, repo, target, tar, _credentials, _hosts, _additions = [], siblings = []) => {
      restores.push({ repo, target, siblings, files: await tarMembersOf(tar) });

      return { ok: true, value: scenario.restore ?? restored };
    },
    run: async (_id, request) => { if (scenario.gone) { return { ok: false, failure: "failed", message: "No sandbox box1" }; } commands.push(request.command); calls.push(`run ${request.cwd} plain=${request.plain}`); return { ok: true, value: answerTo(request.command, (request.cwd === "orders" ? scenario.head : scenario.base) ?? printed(0)) }; },
    remove: async () => { calls.push("remove"); return { ok: true, value: { removed: 1 } } as never; },
    list: async () => ({ ok: true, value: [] }),
  };
  const repoCache = {
    root: cacheRoot,
    checkoutCommit: async (_repo: unknown, commit: string, path: string) => { checkedOut.push(commit); folderWith(path, { "src/A.cs": "base", "Orders.sln": "base" }); },
    removeCheckout: async (_repo: unknown, path: string) => { calls.push(`removeCheckout ${existsSync(path)}`); if (scenario.cleanupFails) { throw new Error("git is busy"); } },
    acquire: async (refs: { name: string }[]) => { calls.push(`acquire ${refs.map((ref) => ref.name).join(",")}`); return {}; },
    release: (refs: { name: string }[]) => { calls.push(`release ${refs.map((ref) => ref.name).join(",")}`); },
  };
  const access = { client: client as SandboxClient, url: "", feeds: [], packageHosts: [], image: "", packageCache: "work", buildCommands: [], repoSetups: scenario.setups };
  const deps = { db: fakeDb(scenario.catalogue ?? []), repoCache, repoCacheRoot: cacheRoot, sandbox: scenario.noSandbox ? null : access } as unknown as AgentDeps;

  return { deps, calls, commands, uploads, restores, checkedOut };
}

describe("runReviewChecks", () => {
  it("copies the head and the merge base into a sandbox of its own, restores the packages from the base's files, and reports what the head adds", async () => {
    const { deps, calls, uploads, restores, checkedOut } = setup({
      head: printed(0, "src/A.cs(3,1): warning W1: old", "src/A.cs(9,1): warning W2: added"),
      base: printed(0, "src/A.cs(1,1): warning W1: old"),
    });

    const report = await runReviewChecks(deps, input());

    assert.deepEqual(checkedOut, ["basecommit"]);
    assert.deepEqual(uploads.map((upload) => [upload.name, upload.files]), [["orders", ["Orders.sln", "src/A.cs"]], ["orders-base", ["Orders.sln", "src/A.cs"]]]);
    assert.deepEqual(restores, [{ repo: "orders", target: "", siblings: [], files: ["Orders.sln", "src/A.cs"] }]);
    assert.deepEqual(report.findings.map((finding) => [finding.path, finding.id, finding.message]), [["src/A.cs", "W2", "added"]]);
    assert.deepEqual(calls.filter((call) => call.startsWith("run")), ["run orders plain=true", "run orders-base plain=true"]);
  });

  it("restores from the base tree, not from the PR's files nor the cache's", async () => {
    const { deps, restores } = setup();

    await runReviewChecks(deps, input());

    assert.equal(restores.length, 1);
    assert.deepEqual(restores[0].files, ["Orders.sln", "src/A.cs"]);
    assert.ok(!restores[0].files.includes("cached.txt"));
  });

  it("removes the sandbox and the merge-base checkout when it is done, and runs one command when the head prints nothing", async () => {
    const { deps, calls } = setup();

    const report = await runReviewChecks(deps, input());

    assert.deepEqual(report.findings, []);
    assert.deepEqual(calls.filter((call) => call.startsWith("run")), ["run orders plain=true"]);
    assert.deepEqual(calls.slice(-2), ["remove", "removeCheckout true"]);
  });

  it("restores a repo's siblings beside it from the cache, with the repo's own restore target", async () => {
    const setups: RepoSetups = { orders: { restore: "Orders.sln", siblings: ["Shared"], areas: [], checks: [] } };
    const catalogue = [{ id: "2", name: "Shared", remoteUrl: "", defaultBranch: "main", excluded: false }];
    const { deps, calls, uploads, restores } = setup({ setups, catalogue });

    await runReviewChecks(deps, input());

    assert.deepEqual(restores.map((restore) => [restore.target, restore.siblings, restore.files]), [["Orders.sln", ["Shared"], ["Shared/Shared.cs", "orders/Orders.sln", "orders/src/A.cs"]]]);
    assert.deepEqual(uploads.map((upload) => upload.name), ["orders", "orders-base", "Shared"]);
    assert.deepEqual(calls.filter((call) => call.startsWith("acquire") || call.startsWith("release")), ["acquire Shared", "release Shared"]);
  });

  it("skips every check when the restore from the base fails, with the failing step's output, and still cleans up", async () => {
    const failed: RestoreResult = { ok: false, steps: [{ label: "dotnet restore", exitCode: 1, durationMs: 1, output: "NU1301: unauthorized" }], skipped: [], packagesPath: "/packages" };
    const { deps, calls } = setup({ restore: failed });

    const report = await runReviewChecks(deps, input({ checks: [{ name: "build", command: "make" }, { name: "lint", command: "lint" }] }));

    assert.deepEqual(report.checks.map((check) => check.skipped), Array(2).fill("the package restore from the base commit failed: dotnet restore: NU1301: unauthorized"));
    assert.deepEqual(calls.filter((call) => call.startsWith("run")), []);
    assert.ok(calls.includes("remove"));
  });

  it("skips the checks, not the review, when a sibling is not an enabled repo of the catalogue", async () => {
    const setups: RepoSetups = { orders: { restore: null, siblings: ["Shared"], areas: [], checks: [] } };
    const { deps, uploads } = setup({ setups, catalogue: [] });

    const report = await runReviewChecks(deps, input());

    assert.match(report.checks[0].skipped ?? "", /the sibling repos Shared are not enabled repos of the vault's catalogue/);
    assert.deepEqual(uploads, []);
  });

  it("skips the checks when the host has no sandbox service, and when the merge base cannot be checked out", async () => {
    const without = await runReviewChecks(setup({ noSandbox: true }).deps, input());
    const broken = setup();

    (broken.deps.repoCache as unknown as { checkoutCommit: () => Promise<void> }).checkoutCommit = async () => { throw new Error("bad object"); };

    const unreadable = await runReviewChecks(broken.deps, input());

    assert.match(without.checks[0].skipped ?? "", /no sandbox service on this host/);
    assert.equal(unreadable.checks[0].skipped, "could not run: bad object");
    assert.ok(broken.calls.includes("removeCheckout false"));
  });

  it("returns an empty report for a repo with no checks, touching nothing", async () => {
    const { deps, calls } = setup();

    assert.deepEqual(await runReviewChecks(deps, input({ checks: [] })), { checks: [], findings: [], omitted: 0, notes: [] });
    assert.deepEqual(calls, []);
  });

  it("gives a check the files each tree has: an added file is not asked of the base, a deleted one not of the head", async () => {
    const { deps, commands } = setup({ head: printed(0, "src/A.cs(1,1): warning W1: m") });

    await runReviewChecks(deps, input({ files: [fileOf("src/A.cs"), fileOf("src/New.cs", "added"), fileOf("src/Gone.cs", "deleted")], checks: [{ name: "lint", command: "lint {files}" }] }));

    assert.equal(commands.length, 2);
    assert.ok(commands[0].includes("( lint 'src/A.cs' 'src/New.cs' )"));
    assert.ok(commands[1].includes("( lint 'src/A.cs' 'src/Gone.cs' )"));
  });

  it("copies the head and the base in again before each later check, so a build's output never reaches the next check", async () => {
    const { deps, uploads } = setup({ head: printed(0, "src/A.cs(1,1): warning W1: m") });

    await runReviewChecks(deps, input({ checks: [{ name: "a", command: "a" }, { name: "b", command: "b" }, { name: "c", command: "c" }] }));

    assert.deepEqual(uploads.map((upload) => upload.name), ["orders", "orders-base", "orders", "orders-base", "orders", "orders-base"]);
  });

  it("skips a check, saying the sandbox is gone, when the service lost it (no empty sandbox is opened in its place)", async () => {
    const { deps, calls } = setup({ gone: true });

    const report = await runReviewChecks(deps, input());

    assert.equal(report.checks[0].skipped, "failed without a finding (not run): the sandbox is gone (it expired or was removed), so the check was not run");
    assert.equal(calls.filter((call) => call.startsWith("open")).length, 1);
  });

  it("counts the copying and restoring in the checks' time: slow setup leaves no time, so the checks are skipped", async () => {
    const { deps, commands } = setup({ uploadMs: 40 });

    const report = await runReviewChecks(deps, input({ limits: { ...limits, totalMs: 30 } }));

    assert.deepEqual(commands, []);
    assert.equal(report.checks[0].skipped, "was not run: the time for the review's checks was used up");
  });

  it("opens a sandbox that outlives the longest restore and then all the checks' time", async () => {
    const { deps, calls } = setup();

    await runReviewChecks(deps, input());

    assert.match(calls[0], /ttl=50$/);
  });

  it("returns the report when a cleanup step fails, and still tries the others", async () => {
    const { deps, calls } = setup({ cleanupFails: true });

    const report = await runReviewChecks(deps, input());

    assert.equal(report.checks[0].skipped, null);
    assert.ok(calls.includes("remove"));
  });
});
