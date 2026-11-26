import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { COORDINATOR_TOOLS_INTEGRATION } from "../coordinator/coordinatorTools";
import { runToolsetOf } from "./catalog/everyTool";
import { ONLY_GRANTED_INTEGRATION } from "./onlyGranted";

const PLANNING = AGENT_DEFAULTS.find((agent) => agent.id === "planning")!;
const RECORD_TOOLS = ["record_decision", "plan_update"];

async function offeredRecordTools(integrations: Record<string, boolean>) {
  const agent = { ...PLANNING, capabilities: { ...PLANNING.capabilities, integrations: { ...PLANNING.capabilities.integrations, ...integrations } } };
  const toolset = await runToolsetOf(agent, "planning");

  return toolset.offered.filter((offer) => RECORD_TOOLS.includes(offer.name)).map((offer) => [offer.name, offer.source, offer.annotations]);
}

describe("record_decision and plan_update in a run's tools", () => {
  const granted = RECORD_TOOLS.map((name) => [name, "Coordinator tools", { readOnly: false, destructive: false }]);

  it("come with the Coordinator tools grant, also on Only granted tools", async () => {
    assert.deepEqual(await offeredRecordTools({ [COORDINATOR_TOOLS_INTEGRATION]: true }), granted);
    assert.deepEqual(await offeredRecordTools({ [COORDINATOR_TOOLS_INTEGRATION]: true, [ONLY_GRANTED_INTEGRATION]: true }), granted);
  });

  it("are not offered without it", async () => {
    assert.deepEqual(await offeredRecordTools({ [COORDINATOR_TOOLS_INTEGRATION]: false }), []);
  });
});
