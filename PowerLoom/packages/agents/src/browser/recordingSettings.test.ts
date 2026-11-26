import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { validateAgent } from "@agenttools/config";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { recordingSettingsOf } from "./recordingSettings";

function agentWith(options: Record<string, number>): AgentDefinition {
  return { options } as unknown as AgentDefinition;
}

describe("recordingSettingsOf", () => {
  it("records video, trace and every screenshot while the agent has no recording options, as before they existed", () => {
    assert.deepEqual(recordingSettingsOf(agentWith({})), { video: true, trace: true, screenshots: "always" });
  });

  it("reads each option's choice", () => {
    const settings = [0, 1, 2].map((recordScreenshots) => recordingSettingsOf(agentWith({ recordVideo: 0, recordTrace: 0, recordScreenshots })));

    assert.deepEqual(settings.map((each) => each.screenshots), ["off", "failedOnly", "always"]);
    assert.deepEqual(settings.map((each) => [each.video, each.trace]), [[false, false], [false, false], [false, false]]);
  });

  it("is offered to autotest and demonstration, whose saved choices validate and other values are refused", () => {
    const browserAgents = AGENT_DEFAULTS.filter((agent) => ["autotest", "demonstration"].includes(agent.id));
    const saved = browserAgents.map((agent) => validateAgent({ ...agent, options: { ...agent.options, recordVideo: 0, recordScreenshots: 1, recordTrace: 0 } }));
    const refused = validateAgent({ ...browserAgents[0], options: { ...browserAgents[0].options, recordScreenshots: 3 } });

    assert.equal(browserAgents.length, 2);
    assert.deepEqual(saved.map((result) => result.ok), [true, true]);
    assert.equal(refused.ok, false);
  });
});
