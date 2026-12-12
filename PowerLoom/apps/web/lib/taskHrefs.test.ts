import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { taskHrefs } from "./taskHrefs";

describe("taskHrefs.settingPage", () => {
  it("opens an agent's Options on its Config page in this app", () => {
    assert.equal(taskHrefs.settingPage({ setting: "page", page: "agent-config", agentId: "better-refinement" }), "/agents/better-refinement/config#options");
  });

  it("opens a PBI's panel on its page, on the tab that holds it", () => {
    assert.equal(taskHrefs.settingPage({ setting: "page", page: "pbi-repos", adoId: 39657 }), "/pbis/39657?tab=agents#repos");
    assert.equal(taskHrefs.settingPage({ setting: "page", page: "pbi-skills", adoId: 39657 }), "/pbis/39657?tab=agents#skills");
    assert.equal(taskHrefs.settingPage({ setting: "page", page: "pbi-branch", adoId: 39657 }), "/pbis/39657?tab=agents#branch");
  });

  it("opens the vault's repos and the other settings in the Configuration app", () => {
    assert.match(taskHrefs.settingPage({ setting: "page", page: "vault-repos" }), /^https?:\/\/[^/]+\/repos$/);
    assert.match(taskHrefs.settingPage({ setting: "page", page: "config-integrations" }), /\/integrations$/);
  });
});
