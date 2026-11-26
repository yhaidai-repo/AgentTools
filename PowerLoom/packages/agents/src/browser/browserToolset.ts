import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { DEVHUB_INTEGRATION } from "../devHubTools";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import { createBrowserTools } from "./browserTools";
import { recordingSettingsOf } from "./recordingSettings";
import { createSecretTools } from "./secretTools";

export const BROWSER_INTEGRATION = "browser";

// PowerLoom's browser (docs/browser-service.md) for an agent with the switch on while the host runs the browser service
// and the vault's Browser integration is on: a recorded headless browser case, http_request through the same egress,
// and DevHub's secrets typed or filled in without the agent seeing them. The case belongs to the run or chat session;
// the host closes it when that ends.
export function createBrowserToolset(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext): ToolDefinition<any>[] {
  if (!hasBrowserSwitch(agent) || !deps.browser) {
    return [];
  }

  return [...createSecretTools(deps, context, deps.browser, deps.devHub), ...createBrowserTools(deps, context, deps.browser, deps.devHub, context.owner, recordingSettingsOf(agent))];
}

// Agents saved before the browser moved out of DevHub (2026-10-30) have only the DevHub switch: it still gives them the
// browser, so their Config keeps working unchanged.
export function hasBrowserSwitch(agent: AgentDefinition): boolean {
  const integrations = agent.capabilities.integrations;

  return integrations?.[BROWSER_INTEGRATION] === true || integrations?.[DEVHUB_INTEGRATION] === true;
}
