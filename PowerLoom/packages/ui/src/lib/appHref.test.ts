import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { appHref, isPowerLoomApp, notInstalledHref } from "./appHref";

describe("a link into another PowerLoom app", () => {
  it("goes to that app's page while the app is installed", () => {
    assert.equal(appHref("management", "http://127.0.0.1:3100", "/agents/coder"), "http://127.0.0.1:3100/agents/coder");
    assert.equal(appHref("config", "http://127.0.0.1:3130"), "http://127.0.0.1:3130");
  });

  // The installer sets the address empty for an app that wasn't chosen: a relative path would 404 in the current app.
  it("goes to the current app's not-installed page when the app's address is empty", () => {
    assert.equal(appHref("management", "", "/agents/coder"), "/not-installed/management");
    assert.equal(appHref("config", "", "/settings"), "/not-installed/config");
    assert.equal(notInstalledHref("mcp"), "/not-installed/mcp");
  });

  it("knows the apps by their install names only", () => {
    assert.equal(isPowerLoomApp("flow"), true);
    assert.equal(isPowerLoomApp("sandbox"), false);
    assert.equal(isPowerLoomApp("web"), false);
  });
});
