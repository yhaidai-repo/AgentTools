import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APPS_NOTE, CHOOSE_APPS_COMMAND } from "./appsNote";

describe("the note on how to add or remove an app", () => {
  it("names the install script's own checklist, which needs no other parameter", () => {
    assert.equal(CHOOSE_APPS_COMMAND, "pwsh scripts/install.ps1 -ChooseApps");
  });

  it("lists the apps and options the install offers, SearXNG and DevHub included", () => {
    for (const choice of ["Management", "Flow", "Configuration", "MCP", "sandbox", "browser", "observability", "SearXNG", "DevHub"]) {
      assert.ok(APPS_NOTE.includes(choice), `${choice} is not in the note`);
    }
  });
});
