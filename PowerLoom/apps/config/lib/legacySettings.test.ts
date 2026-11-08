import assert from "node:assert/strict";
import test from "node:test";
import { legacySettingsTarget } from "./legacySettings";

test("sends each old tab to its page, ado and github to Integrations", () => {
  assert.equal(legacySettingsTarget({ tab: "ado" }), "/integrations");
  assert.equal(legacySettingsTarget({ tab: "github" }), "/integrations");
  assert.equal(legacySettingsTarget({ tab: "sync" }), "/sync");
  assert.equal(legacySettingsTarget({ tab: "repos" }), "/repos");
  assert.equal(legacySettingsTarget({ tab: "data" }), "/data");
  assert.equal(legacySettingsTarget({ tab: "devhub" }), "/devhub");
  assert.equal(legacySettingsTarget({ tab: "agents" }), "/agents");
  assert.equal(legacySettingsTarget({ tab: "ai" }), "/ai");
});

test("sends no tab or an unknown tab to Integrations", () => {
  assert.equal(legacySettingsTarget({}), "/integrations");
  assert.equal(legacySettingsTarget({ tab: "nope" }), "/integrations");
  assert.equal(legacySettingsTarget({ tab: ["ado", "data"] }), "/integrations");
});

test("keeps the other query values", () => {
  assert.equal(legacySettingsTarget({ tab: "repos", show: "on" }), "/repos?show=on");
  assert.equal(legacySettingsTarget({ tab: "data", drive: "Signed in" }), "/data?drive=Signed+in");
});
