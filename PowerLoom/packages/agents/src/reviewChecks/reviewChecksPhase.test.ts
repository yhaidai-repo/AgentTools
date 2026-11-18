import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { AgentDeps } from "../models/AgentDeps";
import type { TaskContext } from "../models/TaskContext";
import type { ReviewChecksPhase } from "./models/ReviewChecksPhase";
import { checkLimitsOf, REVIEW_CHECKS_INTEGRATION, reviewChecksGranted } from "./reviewChecksGrant";
import { isCommentsOnly, reviewChecksFor } from "./reviewChecksPhase";

function agentWith(integrations: Record<string, boolean>, options: Record<string, number> = {}): AgentDefinition {
  return { capabilities: { integrations }, options } as unknown as AgentDefinition;
}

function contextOf(agent: AgentDefinition, readSettings: () => Promise<unknown> = async () => []): TaskContext {
  return { agent, deps: { db: { select: () => ({ from: () => ({ where: readSettings }) }) }, sandbox: null } as unknown as AgentDeps } as unknown as TaskContext;
}

const file = { path: "a.cs", oldPath: null, status: "modified" as const, added: 1, removed: 0, patch: "" };

function phaseOf(overrides: Partial<ReviewChecksPhase> = {}): ReviewChecksPhase {
  return {
    runId: 5,
    vault: "work",
    repoName: "orders",
    repo: { name: "orders", remoteUrl: "", defaultBranch: "main" },
    checkout: { path: "/x", sourceCommit: "h", targetCommit: "t", mergeBase: "b" },
    prFiles: [file],
    mode: { kind: "full", reason: "first review of this PR" },
    scope: { reviewed: [file], skipped: [] },
    ...overrides,
  };
}

describe("the reviewChecks grant", () => {
  it("is off unless the agent's Config ticks it, and the stock Better Review agent has it off", () => {
    assert.equal(reviewChecksGranted(agentWith({})), false);
    assert.equal(reviewChecksGranted(agentWith({ [REVIEW_CHECKS_INTEGRATION]: true })), true);

    const stock = AGENT_DEFAULTS.find((agent) => agent.id === "better-review")!;

    assert.equal(stock.capabilities.integrations?.[REVIEW_CHECKS_INTEGRATION], false);
  });

  it("reads the limits from the agent's options, with defaults", () => {
    assert.deepEqual(checkLimitsOf(agentWith({})), { commandTimeoutMs: 300_000, totalMs: 720_000, maxFindings: 30, maxFiles: 200 });
    assert.deepEqual(checkLimitsOf(agentWith({}, { checkCommandTimeoutMinutes: 2, checkTotalMinutes: 3, maxCheckFindings: 5, maxCheckFiles: 7 })), { commandTimeoutMs: 120_000, totalMs: 180_000, maxFindings: 5, maxFiles: 7 });
  });

  it("gives the stock Better Review agent the four options with their defaults, inside their ranges", () => {
    const stock = AGENT_DEFAULTS.find((agent) => agent.id === "better-review")!;
    const keys = ["checkCommandTimeoutMinutes", "checkTotalMinutes", "maxCheckFindings", "maxCheckFiles"];

    assert.deepEqual(keys.map((key) => stock.options[key]), [5, 12, 30, 200]);
    assert.deepEqual(keys.filter((key) => !stock.optionSpecs.some((spec) => spec.key === key)), []);
  });
});

describe("reviewChecksFor", () => {
  it("runs nothing when the agent is not granted the checks", async () => {
    assert.equal(await reviewChecksFor(contextOf(agentWith({})), phaseOf()), null);
  });

  it("runs nothing for a follow-up that has no code changed since the last review, but runs one that has", async () => {
    const followUp = { kind: "follow-up" as const, baseCommit: "c" };
    const granted = contextOf(agentWith({ [REVIEW_CHECKS_INTEGRATION]: true }));

    assert.equal(isCommentsOnly(followUp, { reviewed: [], skipped: [] }), true);
    assert.equal(isCommentsOnly(followUp, { reviewed: [file], skipped: [] }), false);
    assert.equal(await reviewChecksFor(granted, phaseOf({ mode: followUp, scope: { reviewed: [], skipped: [] } })), null);
  });

  it("is an empty report for a repo with no check and no build command, and a skipped check when the host has no sandbox", async () => {
    const granted = agentWith({ [REVIEW_CHECKS_INTEGRATION]: true });

    assert.deepEqual(await reviewChecksFor(contextOf(granted), phaseOf()), { checks: [], findings: [], omitted: 0, notes: [] });

    const withBuild = contextOf(granted, async () => [{ value: { repos: { orders: { build: "make" } } } }]);
    const report = await reviewChecksFor(withBuild, phaseOf());

    assert.deepEqual(report?.checks.map((check) => [check.name, check.skipped]), [["build", "there is no sandbox service on this host (SANDBOX_URL and SANDBOX_TOKEN)"]]);
  });

  it("turns a failure of its own into a skipped check, never an exception", async () => {
    const granted = contextOf(agentWith({ [REVIEW_CHECKS_INTEGRATION]: true }), async () => { throw new Error("db down"); });

    const report = await reviewChecksFor(granted, phaseOf());

    assert.deepEqual(report?.checks.map((check) => check.skipped), ["could not run: db down"]);
  });
});
