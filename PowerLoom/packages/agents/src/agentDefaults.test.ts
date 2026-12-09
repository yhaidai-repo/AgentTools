import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { refreshSystemAgent, sharedSpecs, validateAgent } from "@agenttools/config";
import { AGENT_DESCRIPTION_MAX, USER_TASK_TYPES, customTaskTypes } from "@powerloom/core";
import { DEFAULT_MAX_TOOL_CALLS } from "@agenttools/runtime";
import { AGENT_DEFAULTS } from "./agentDefaults";
import { numberOption } from "./stage";
import { INTEGRATIONS } from "./agentIntegrationSpecs";
import { COORDINATOR_TOOLS_INTEGRATION } from "./coordinator/coordinatorTools";
import { SCHEDULE_INTEGRATION } from "./workSchedule/scheduleIntegration";

describe("the shipped agents", () => {
  const vaultReview = () => AGENT_DEFAULTS.find((agent) => agent.id === "vault-review")!;

  // User decision 2026-11-30: the vault review looks once a day, at 21:15, 15 minutes after each vault's schedule creates its task (21:00).
  it("let the vault review look for its tasks once a day", () => {
    assert.equal(vaultReview().schedule, "15 21 * * *");
    assert.match(vaultReview().description, /creates its tasks daily at 21:00 and takes them up at 21:15/);
  });

  // Every vault's schedule creates one task a day; with batchSize 1 the second vault's task waited a day, then behind the next day's.
  it("let the daily vault review take the tasks of several vaults in one pick-up", () => {
    assert.ok(numberOption(vaultReview(), "batchSize", 1) >= 5);
  });

  // The Config page sends every field on Save: a shipped description agent.update refuses would fail every save.
  it("have descriptions agent.update takes", () => {
    assert.deepEqual(AGENT_DEFAULTS.filter((agent) => agent.description.length > AGENT_DESCRIPTION_MAX).map((agent) => agent.id), []);
  });

  // The task form lists USER_TASK_TYPES, then the types agents added: implement and demonstration, which agents take but
  // AGENT_TASK_TYPES lacked, showed twice.
  it("let the task form list each task type once", () => {
    const types = [...USER_TASK_TYPES, ...customTaskTypes(AGENT_DEFAULTS)];

    assert.deepEqual(types, [...new Set(types)]);
    assert.ok(USER_TASK_TYPES.includes("implement") && USER_TASK_TYPES.includes("demonstration"));
  });

  // The "SQL snapshots" switch was merged into "Local SQL (provision, back up and snapshots)" (user request 2026-11-11).
  it("offer no sqlSnapshot switch, and turn sqlLocalAdmin on for a stored config that had it", () => {
    const shipped = AGENT_DEFAULTS[0]!;
    const stored = {
      ...shipped,
      capabilities: { ...shipped.capabilities, integrations: { ...shipped.capabilities.integrations, sqlSnapshot: true, sqlLocalAdmin: false } },
      integrationSpecs: [...shipped.integrationSpecs, { key: "sqlSnapshot", label: "SQL snapshots (export to the vault)", description: "merged" }],
    };

    const refreshed = refreshSystemAgent(stored, shipped, new Set()).agent;
    const checked = validateAgent(refreshed);

    assert.equal(shipped.integrationSpecs.some((spec) => spec.key === "sqlSnapshot"), false);
    assert.equal("sqlSnapshot" in refreshed.capabilities.integrations, false);
    assert.equal(refreshed.capabilities.integrations.sqlLocalAdmin, true);
    assert.deepEqual(checked.ok ? [] : checked.errors, []);
  });

  // The "PowerLoom tools (live test)" switch was removed (user request 2026-11-09); configs stored before still carry it.
  it("drop the removed powerloomLiveTest switch from a stored config, which then still saves", () => {
    const shipped = AGENT_DEFAULTS[0]!;
    const stored = {
      ...shipped,
      capabilities: { ...shipped.capabilities, integrations: { ...shipped.capabilities.integrations, powerloomLiveTest: true } },
      integrationSpecs: [...shipped.integrationSpecs, { key: "powerloomLiveTest", label: "PowerLoom tools (live test)", description: "removed" }],
    };

    const refreshed = refreshSystemAgent(stored, shipped, new Set()).agent;
    const checked = validateAgent(refreshed);

    assert.equal("powerloomLiveTest" in refreshed.capabilities.integrations, false);
    assert.deepEqual(refreshed.integrationSpecs.filter((spec) => spec.key === "powerloomLiveTest"), []);
    assert.deepEqual(checked.ok ? [] : checked.errors, []);
  });
});

describe("the tool call cap of a Codex run", () => {
  it("is an option of every agent that runs on the shared toolset, with a range, and defaults to the runtime's cap when unset", () => {
    const toolsetAgents = AGENT_DEFAULTS.filter((entry) => entry.optionSpecs?.some((spec) => spec.key === "maxOpenedRepos"));

    assert.ok(toolsetAgents.length > 0);

    for (const agent of toolsetAgents) {
      const spec = agent.optionSpecs?.find((entry) => entry.key === "maxToolCalls");

      assert.ok(spec, `${agent.id} offers maxToolCalls`);
      assert.ok(spec.min <= DEFAULT_MAX_TOOL_CALLS && DEFAULT_MAX_TOOL_CALLS <= spec.max);
      assert.equal(numberOption(agent, "maxToolCalls", DEFAULT_MAX_TOOL_CALLS), DEFAULT_MAX_TOOL_CALLS);
    }

    assert.equal(DEFAULT_MAX_TOOL_CALLS, 1500);
  });

  it("takes the agent's own value", () => {
    const planning = AGENT_DEFAULTS.find((agent) => agent.id === "planning")!;

    assert.equal(numberOption({ ...planning, options: { ...planning.options, maxToolCalls: 400 } }, "maxToolCalls", DEFAULT_MAX_TOOL_CALLS), 400);
  });
});

describe("the Coordinator tools switch", () => {
  it("is shared with no owner, offered to agents made in the UI, and on for the shipped Coordinator alone", () => {
    const spec = INTEGRATIONS.find(({ key }) => key === COORDINATOR_TOOLS_INTEGRATION);
    const copied = sharedSpecs(AGENT_DEFAULTS.find((agent) => agent.integrationSpecs.length > 0)!.integrationSpecs);

    assert.ok(spec);
    assert.equal(spec.owner, undefined);
    assert.ok(copied.some(({ key }) => key === COORDINATOR_TOOLS_INTEGRATION));
    assert.deepEqual(AGENT_DEFAULTS.filter((agent) => agent.capabilities.integrations[COORDINATOR_TOOLS_INTEGRATION] === true).map((agent) => agent.id), ["coordinator"]);
  });

  it("ships the Coordinator with its coordination grants (tools, reviews and the skill), workers to start and no writing tools", () => {
    const coordinator = AGENT_DEFAULTS.find((agent) => agent.id === "coordinator")!;
    const workers = (coordinator.canStartAgents ?? []).map((id) => AGENT_DEFAULTS.some((agent) => agent.id === id));

    assert.deepEqual(coordinator.capabilities.integrations, { [COORDINATOR_TOOLS_INTEGRATION]: true, coordinatorReviews: true, [SCHEDULE_INTEGRATION]: true });
    assert.deepEqual(coordinator.skills, ["powerloom-coordination", "powerloom-scheduling"]);
    assert.deepEqual(coordinator.handles, ["coordination"]);
    assert.deepEqual(workers, [true, true]);
    assert.equal(validateAgent(coordinator).ok, true);
  });

  // An install from before the Reviews grant stored the Coordinator with the Coordinator tools only: the refresh at start gives it
  // the switch the code ships (on), and a stored off, which only a person's save writes, stays off.
  it("switches the Reviews grant on for a stored Coordinator that never had it, and leaves a stored off alone", () => {
    const shipped = AGENT_DEFAULTS.find((agent) => agent.id === "coordinator")!;
    const stored = (integrations: Record<string, boolean>) => ({ ...shipped, capabilities: { ...shipped.capabilities, integrations } });
    const reviewsAfter = (integrations: Record<string, boolean>) => refreshSystemAgent(stored(integrations), shipped, new Set()).agent.capabilities.integrations.coordinatorReviews;

    assert.equal(reviewsAfter({ [COORDINATOR_TOOLS_INTEGRATION]: true }), true);
    assert.equal(reviewsAfter({ [COORDINATOR_TOOLS_INTEGRATION]: true, coordinatorReviews: false }), false);
  });

  it("keeps the value a stored config saved for a shipped agent, which then still saves", () => {
    const shipped = AGENT_DEFAULTS.find((agent) => agent.integrationSpecs.some(({ key }) => key === COORDINATOR_TOOLS_INTEGRATION))!;
    const refreshed = [true, false].map((on) => refreshSystemAgent({ ...shipped, capabilities: { ...shipped.capabilities, integrations: { ...shipped.capabilities.integrations, [COORDINATOR_TOOLS_INTEGRATION]: on } } }, shipped, new Set()).agent);

    assert.deepEqual(refreshed.map((agent) => agent.capabilities.integrations[COORDINATOR_TOOLS_INTEGRATION]), [true, false]);
    assert.deepEqual(refreshed.map((agent) => validateAgent(agent).ok), [true, true]);
  });
});
