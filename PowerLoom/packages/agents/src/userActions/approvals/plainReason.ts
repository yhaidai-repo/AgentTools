import { effectNameOf, type Action } from "@powerloom/core";

/** Why a person is asked, in plain words: what the action wants to do (from what it declares), then its own description. */
export function plainReason(action: Action<unknown, unknown>): string {
  const { writes = [], hosts = [], secrets = [] } = action.declares ?? {};
  const wants = [changes(action, writes), hosts.length > 0 ? `reach ${hosts.join(", ")}` : null, secrets.length > 0 ? `use the secret ${secrets.join(", ")}` : null].filter((part) => part !== null);
  const lead = wants.length > 0 ? `${action.name} wants to ${wants.join(" and ")}.` : `${action.name} wants to run.`;

  return `${lead} ${action.description}`.trim();
}

function changes(action: Action<unknown, unknown>, writes: string[]): string | null {
  if (writes.length > 0) {
    return `change data in PowerLoom (${writes.join(", ")})`;
  }

  return effectNameOf(action) === "read" ? null : "make a change";
}
