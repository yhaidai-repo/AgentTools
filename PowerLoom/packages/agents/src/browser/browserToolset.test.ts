import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { BrowserClient } from "@powerloom/browser";
import { DEVHUB_INTEGRATION } from "../devHubTools";
import type { AgentDeps } from "../models/AgentDeps";
import { BROWSER_INTEGRATION, createBrowserToolset } from "./browserToolset";

const context = { vault: "work-projects", agentId: "tester", runId: 7, owner: "powerloom-run-7", taskId: "AT-1-001", pbiId: 1 };
const BROWSER = { client: {} as BrowserClient, url: "http://browser:3400", allowedOrigins: ["http://localhost:5000"] };

function agentWith(integrations: Record<string, boolean>): AgentDefinition {
  return { capabilities: { webAccess: false, integrations }, options: {} } as unknown as AgentDefinition;
}

function depsWith(browser: AgentDeps["browser"]): AgentDeps {
  return { outside: { log: { record: async () => {} } }, browser, devHub: null } as unknown as AgentDeps;
}

describe("createBrowserToolset", () => {
  it("gives the secret, case and Playwright MCP tools with the Browser switch while the vault's Browser is on", () => {
    const names = createBrowserToolset(depsWith(BROWSER), agentWith({ [BROWSER_INTEGRATION]: true }), context).map((tool) => tool.name);

    assert.deepEqual(names.slice(0, 5), ["list_secret_names", "http_request", "browser_open", "browser_close", "browser_type_secret"]);
    assert.ok(names.includes("browser_navigate") && names.includes("browser_snapshot") && names.includes("browser_take_screenshot"));
  });

  it("keeps the browser for an agent saved with only the DevHub switch", () => {
    assert.ok(createBrowserToolset(depsWith(BROWSER), agentWith({ [DEVHUB_INTEGRATION]: true }), context).length > 0);
  });

  it("gives nothing without a switch, or while the vault's Browser or the service is off", () => {
    assert.equal(createBrowserToolset(depsWith(BROWSER), agentWith({}), context).length, 0);
    assert.equal(createBrowserToolset(depsWith(null), agentWith({ [BROWSER_INTEGRATION]: true }), context).length, 0);
  });
});
