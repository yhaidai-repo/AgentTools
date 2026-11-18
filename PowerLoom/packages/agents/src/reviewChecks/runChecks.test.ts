import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CheckHost } from "./models/CheckHost";
import type { CheckRunRequest } from "./models/CheckRunRequest";
import type { CommandOutcome } from "./models/CommandOutcome";
import { runChecks } from "./runChecks";

const limits = { commandTimeoutMs: 300_000, totalMs: 720_000, maxFindings: 30, maxFiles: 200 };

function printed(exitCode: number | null, ...diagnostics: string[]): CommandOutcome {
  return { exitCode, timedOut: false, truncated: false, diagnostics, tail: "log tail" };
}

// A host that answers each command by the folder it runs in, and remembers what it was asked.
function hostAnswering(answers: { head: CommandOutcome[]; base: CommandOutcome[] }, refreshProblem: string | null = null) {
  const asked: { command: string; folder: string; timeoutMs: number }[] = [];
  const refreshed: string[] = [];
  const host: CheckHost = {
    folders: { head: "orders", base: "orders-base" },
    refresh: async (folder) => { refreshed.push(folder); return refreshProblem; },
    run: async (command, folder, timeoutMs) => {
      asked.push({ command, folder, timeoutMs });

      return (folder === "orders" ? answers.head : answers.base).shift() ?? printed(0);
    },
  };

  return { host, asked, refreshed };
}

function requestOf(host: CheckHost, overrides: Partial<CheckRunRequest> = {}): CheckRunRequest {
  return { host, checks: [{ name: "build", command: "make" }], headFiles: ["src/a.c"], baseFiles: ["src/a.c"], renamed: {}, limits, deadline: Date.now() + limits.totalMs, ...overrides };
}

const OLD = "src/a.c:10:1: warning: old problem";
const NEW = "src/a.c:20:1: warning: new problem";

describe("runChecks", () => {
  it("runs a check that prints nothing once, on the head, and reports nothing", async () => {
    const { host, asked } = hostAnswering({ head: [printed(0)], base: [] });

    const report = await runChecks(requestOf(host));

    assert.deepEqual(asked.map((call) => call.folder), ["orders"]);
    assert.deepEqual(report, { checks: [{ name: "build", skipped: null, added: 0, truncated: false }], findings: [], omitted: 0, notes: [] });
  });

  it("runs the base too when the head prints findings, and reports only what the base does not have", async () => {
    const { host, asked } = hostAnswering({ head: [printed(0, OLD, NEW)], base: [printed(0, "src/a.c:3:1: warning: old problem")] });

    const report = await runChecks(requestOf(host));

    assert.deepEqual(asked.map((call) => call.folder), ["orders", "orders-base"]);
    assert.deepEqual(report.findings.map((finding) => [finding.path, finding.line, finding.message]), [["src/a.c", 20, "new problem"]]);
    assert.deepEqual(report.checks, [{ name: "build", skipped: null, added: 1, truncated: false }]);
  });

  it("reports nothing when every head finding was already in the base", async () => {
    const { host } = hostAnswering({ head: [printed(0, OLD)], base: [printed(0, OLD)] });

    assert.deepEqual((await runChecks(requestOf(host))).findings, []);
  });

  it("lists errors first and caps the findings, counting the rest", async () => {
    const lines = ["a.c:1:1: warning: w1", "b.c:1:1: warning: w2", "c.c:1:1: error: e1", "d.c:1:1: warning: w3"];
    const { host } = hostAnswering({ head: [printed(1, ...lines)], base: [printed(0)] });

    const report = await runChecks(requestOf(host, { limits: { ...limits, maxFindings: 2 } }));

    assert.deepEqual(report.findings.map((finding) => finding.message), ["e1", "w1"]);
    assert.equal(report.omitted, 2);
  });

  it("takes a warning the base printed for a renamed file as the head's warning for the new name", async () => {
    const { host } = hostAnswering({ head: [printed(0, "new/a.c:5:1: warning: old problem")], base: [printed(0, "old/a.c:5:1: warning: old problem")] });

    const report = await runChecks(requestOf(host, { renamed: { "old/a.c": "new/a.c" } }));

    assert.deepEqual(report.findings, []);
  });

  it("reports every head finding when the check takes {files} and the base has none of the changed files (the change adds them)", async () => {
    const { host, asked } = hostAnswering({ head: [printed(0, NEW)], base: [] });

    const report = await runChecks(requestOf(host, { checks: [{ name: "lint", command: "lint {files}" }], baseFiles: [] }));

    assert.deepEqual(asked.map((call) => call.command), ["lint 'src/a.c'"]);
    assert.equal(report.findings.length, 1);
    assert.equal(report.checks[0].skipped, null);
  });

  it("gives {files} checks the head's and the base's own files, one argument each", async () => {
    const { host, asked } = hostAnswering({ head: [printed(0, NEW)], base: [printed(0)] });

    await runChecks(requestOf(host, { checks: [{ name: "lint", command: "lint {files}" }], headFiles: ["src/a.c", "src/new.c"], baseFiles: ["src/a.c"] }));

    assert.deepEqual(asked.map((call) => call.command), ["lint 'src/a.c' 'src/new.c'", "lint 'src/a.c'"]);
  });

  it("skips a check that timed out, with the other checks still run", async () => {
    const { host } = hostAnswering({ head: [{ ...printed(null), timedOut: true }, printed(0, NEW)], base: [printed(0)] });

    const report = await runChecks(requestOf(host, { checks: [{ name: "slow", command: "make slow" }, { name: "lint", command: "make lint" }] }));

    assert.deepEqual(report.checks, [{ name: "slow", skipped: "timed out", added: 0, truncated: false }, { name: "lint", skipped: null, added: 1, truncated: false }]);
  });

  it("skips a check that fails without printing a finding, with the end of its log", async () => {
    const { host } = hostAnswering({ head: [printed(2)], base: [] });

    const report = await runChecks(requestOf(host));

    assert.equal(report.checks[0].skipped, "failed without a finding (exit code 2): log tail");
    assert.deepEqual(report.findings, []);
  });

  it("skips a check whose base run fails, since it cannot tell what the change adds", async () => {
    const { host } = hostAnswering({ head: [printed(1, NEW)], base: [printed(1)] });

    const report = await runChecks(requestOf(host));

    assert.match(report.checks[0].skipped ?? "", /^could not tell what the change adds: the base run failed without a finding/);
    assert.deepEqual(report.findings, []);
  });

  it("gives each command the time that is left, and skips the checks once the total is used up", async () => {
    let clock = 0;
    const { host, asked } = hostAnswering({ head: [printed(0), printed(0)], base: [] });
    const spending: CheckHost = { folders: host.folders, refresh: host.refresh, run: async (command, folder, timeoutMs) => { clock += 500; return host.run(command, folder, timeoutMs); } };

    const report = await runChecks(requestOf(spending, { checks: [{ name: "a", command: "a" }, { name: "b", command: "b" }, { name: "c", command: "c" }], limits: { ...limits, commandTimeoutMs: 800 }, deadline: 1_000, now: () => clock }));

    assert.deepEqual(asked.map((call) => call.timeoutMs), [800, 500]);
    assert.equal(report.checks[2].skipped, "was not run: the time for the review's checks was used up");
  });

  it("notes errors in the head and a cut output", async () => {
    const { host } = hostAnswering({ head: [{ ...printed(1, "a.c:1:1: error: e"), truncated: true }], base: [printed(0)] });

    const report = await runChecks(requestOf(host));

    assert.equal(report.notes.length, 2);
    assert.match(report.notes.join("\n"), /the output was cut/);
    assert.match(report.notes.join("\n"), /the head has errors; the checks build offline/);
  });

  it("names a finding of a command run after a cd from that folder", async () => {
    const { host } = hostAnswering({ head: [printed(0, "src/a.ts:1:1: warning: m")], base: [printed(0)] });

    const report = await runChecks(requestOf(host, { checks: [{ name: "web", command: "cd web && make" }] }));

    assert.equal(report.findings[0].path, "web/src/a.ts");
  });

  it("puts a tree back before the next check builds in it, not before the first", async () => {
    const { host, refreshed } = hostAnswering({ head: [printed(0, NEW), printed(0), printed(0)], base: [printed(0), printed(0)] });

    await runChecks(requestOf(host, { checks: [{ name: "a", command: "a" }, { name: "b", command: "b" }, { name: "c", command: "c" }] }));

    assert.deepEqual(refreshed, ["orders", "orders"]);
  });

  it("skips a check when its tree cannot be put back, saying why", async () => {
    const { host } = hostAnswering({ head: [printed(0), printed(0)], base: [] }, "copying the review's head failed: boom");

    const report = await runChecks(requestOf(host, { checks: [{ name: "a", command: "a" }, { name: "b", command: "b" }] }));

    assert.equal(report.checks[0].skipped, null);
    assert.equal(report.checks[1].skipped, "copying the review's head failed: boom");
  });

  it("does not run a check whose {files} is quoted or in a sh -c script, whatever was saved", async () => {
    const { host, asked } = hostAnswering({ head: [], base: [] });

    const report = await runChecks(requestOf(host, { checks: [{ name: "a", command: "sh -c \"lint {files} x\"" }] }));

    assert.deepEqual(asked, []);
    assert.match(report.checks[0].skipped ?? "", /^its command is not run: write {files} outside quotes/);
  });

  it("marks a check whose output was cut", async () => {
    const { host } = hostAnswering({ head: [{ ...printed(0), truncated: true }], base: [] });

    const report = await runChecks(requestOf(host));

    assert.equal(report.checks[0].truncated, true);
    assert.equal(report.notes.length, 1);
  });
});
