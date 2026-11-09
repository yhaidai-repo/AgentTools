import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RETIRED_AGENT_IDS, withoutRetiredAgents } from "./retiredAgents";

describe("withoutRetiredAgents", () => {
  it("retires the design and code-review agents", () => {
    assert.deepEqual(RETIRED_AGENT_IDS, ["design", "code-review"]);
  });

  it("drops the retired agents and keeps the others in their order", () => {
    const agents = [{ id: "planning" }, { id: "design" }, { id: "better-refinement" }];

    assert.deepEqual(withoutRetiredAgents(agents), [{ id: "planning" }, { id: "better-refinement" }]);
  });

  it("changes nothing when no agent is retired", () => {
    const agents = [{ id: "planning" }];

    assert.deepEqual(withoutRetiredAgents(agents), agents);
  });
});
