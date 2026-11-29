import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { COORDINATOR_TOOLS_INTEGRATION, createCoordinatorTools, EXECUTION_BUDGET_TOOL } from "./coordinatorTools";
import type { CoordinatorSources } from "./models/CoordinatorSources";

const PLANNING = AGENT_DEFAULTS.find((agent) => agent.id === "planning")!;
const RUN_USE = { turns: 5, maxTurns: 40, subAgentTurns: 0, subAgentMaxTurns: 200, spentUsd: 2.5, budgetUsd: 2 };
const AGENT_DAY = { match: { agent: "planning" }, limitUsd: 10, spentUsd: 4, reservedUsd: 1.5, remainingUsd: 4.5 };
const SHARED_DAY = { match: {}, limitUsd: 30, spentUsd: 12, reservedUsd: 1.5, remainingUsd: 16.5 };
const SLOTS = { maxParallelRuns: 3, runningTasks: 2, sessionRuns: 1, freeSlots: 0, maintenance: true };
const UNKNOWN_SLOTS = { known: false, reason: "this runner doesn't report its parallel slots" };

// The planning agent with Coordinator tools switched on (true), off (false) or not in its Config at all (null).
function grantedAs(grant: boolean | null): AgentDefinition {
  const others = Object.fromEntries(Object.entries(PLANNING.capabilities.integrations ?? {}).filter(([key]) => key !== COORDINATOR_TOOLS_INTEGRATION));
  const integrations = grant === null ? others : { ...others, [COORDINATOR_TOOLS_INTEGRATION]: grant };

  return { ...PLANNING, capabilities: { ...PLANNING.capabilities, integrations } };
}

function sourcesWith(slots: CoordinatorSources["slots"]): CoordinatorSources {
  return { guard: { snapshot: async () => [AGENT_DAY, SHARED_DAY] }, agentId: "planning", use: () => RUN_USE, slots };
}

async function reportOf(tools: ToolDefinition<any>[]): Promise<any> {
  const { text } = (await tools[0].handler({})) as { text: string };

  return JSON.parse(text);
}

describe("Coordinator tools", () => {
  it("give execution_budget only to an agent whose Config switches the grant on, and build its sources only then", () => {
    let builds = 0;
    const sources = () => {
      builds += 1;

      return sourcesWith(undefined);
    };
    const namesFor = (agent: AgentDefinition) => createCoordinatorTools(agent, sources).map((tool) => tool.name);

    assert.deepEqual([namesFor(grantedAs(true)), namesFor(grantedAs(false)), namesFor(grantedAs(null))], [[EXECUTION_BUDGET_TOOL], [], []]);
    assert.equal(builds, 1);
  });

  it("report the caller's run with approximate turns and a signed remainder, and each daily budget as the guard counts it", async () => {
    const report = await reportOf(createCoordinatorTools(grantedAs(true), () => sourcesWith({ status: async () => SLOTS })));

    assert.deepEqual(report, {
      run: { approximateTurns: 5, maxTurns: 40, subAgentTurns: 0, subAgentMaxTurns: 200, spentUsd: 2.5, budgetUsd: 2, remainingUsd: -0.5 },
      daily: [
        { scope: "agent", spentUsd: 4, reservedUsd: 1.5, limitUsd: 10, remainingUsd: 4.5 },
        { scope: "shared", spentUsd: 12, reservedUsd: 1.5, limitUsd: 30, remainingUsd: 16.5 },
      ],
      slots: { known: true, ...SLOTS },
    });
  });

  it("tell the runner's capacity is unknown when it reports no slots, and a failed read as a failure, never a number", async () => {
    const withoutProvider = await reportOf(createCoordinatorTools(grantedAs(true), () => sourcesWith(undefined)));
    const withoutStatus = await reportOf(createCoordinatorTools(grantedAs(true), () => sourcesWith({})));
    const failing = await reportOf(createCoordinatorTools(grantedAs(true), () => sourcesWith({ status: async () => { throw new Error("malformed maintenance lease"); } })));

    assert.deepEqual([withoutProvider.slots, withoutStatus.slots], [UNKNOWN_SLOTS, UNKNOWN_SLOTS]);
    assert.deepEqual(failing.slots, { known: false, reason: "the runner couldn't read its slots: malformed maintenance lease" });
  });

  it("preserves fractional guard values without rounding or recalculating its remainder", async () => {
    const daily = { match: { agent: "planning" }, limitUsd: 0.3, spentUsd: 0.10000000000000002, reservedUsd: 0.2, remainingUsd: -0.00000000000000003 };
    let reads = 0;
    let slotsRead = 0;
    const sources: CoordinatorSources = {
      ...sourcesWith(undefined),
      guard: { snapshot: async (labels) => {
        assert.deepEqual(labels, { agent: "planning" });
        reads += 1;

        return [daily];
      } },
      slots: { status: async () => {
        slotsRead += 1;

        return SLOTS;
      } },
    };
    const tools = createCoordinatorTools(grantedAs(true), () => sources);
    const first = await reportOf(tools);
    const second = await reportOf(tools);

    assert.deepEqual(first.daily, [{ scope: "agent", spentUsd: daily.spentUsd, reservedUsd: daily.reservedUsd, limitUsd: daily.limitUsd, remainingUsd: daily.remainingUsd }]);
    assert.deepEqual(second, first);
    assert.equal(reads, 2);
    assert.equal(slotsRead, 2);
    assert.match(tools[0].description, /approximateTurns.*tool calls/);
    assert.deepEqual(Object.keys(tools[0].input ?? {}), []);
  });

  it("propagates an unavailable budget snapshot instead of inventing a budget", async () => {
    const sources = {
      ...sourcesWith(undefined),
      guard: { snapshot: async () => {
        throw new Error("budget store unavailable");
      } },
    };
    const tools = createCoordinatorTools(grantedAs(true), () => sources);

    await assert.rejects(reportOf(tools), /budget store unavailable/);
  });

  it("are read-only", () => {
    const [tool] = createCoordinatorTools(grantedAs(true), () => sourcesWith(undefined));

    assert.deepEqual(tool.annotations, { readOnly: true, destructive: false });
  });
});
