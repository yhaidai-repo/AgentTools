import type { AgentCapabilities } from "@agenttools/config";
import type { ActionGrantState } from "../models/ActionGrantState";

/** The agent's grant of the action with this key, as the action declares itself now (declarationOf). */
export function grantStateOf(capabilities: AgentCapabilities, key: string, declaration: string): ActionGrantState {
  const granted = capabilities.actionGrants?.[key];

  if (granted === undefined || capabilities.integrations?.[key] !== true) {
    return "off";
  }

  return granted === declaration ? "granted" : "changed";
}
