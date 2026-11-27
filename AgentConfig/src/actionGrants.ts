import type { AgentCapabilities } from "./models/AgentCapabilities";

export const ACTION_GRANT_KEY = /^action:[^/]+\/[^/]+$/;

/** The integration key of a vault's user action. It names the vault: agents are shared by every vault, and each vault has its own actions. */
export function actionGrantKey(vault: string, name: string): string {
  return `action:${vault}/${name}`;
}

/** Whether a person granted this user action: the host declares no integration for it, so the grant itself is what offers the key. */
export function hasActionGrant(capabilities: Partial<AgentCapabilities> | undefined, key: string): boolean {
  return ACTION_GRANT_KEY.test(key) && Object.hasOwn(capabilities?.actionGrants ?? {}, key);
}

/** The switches of the granted user actions, which a rebuild of the declared switches has to carry over. */
export function actionSwitches(capabilities: Partial<AgentCapabilities> | undefined): Record<string, boolean> {
  return Object.fromEntries(Object.entries(capabilities?.integrations ?? {}).filter(([key]) => hasActionGrant(capabilities, key)));
}
