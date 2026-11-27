import { effectNameOf, type Action } from "@powerloom/core";

/** What a person is shown about an action before they say yes to it: its effect and what it declares. */
export function declarationLines(action: Action<unknown, unknown>): string[] {
  const { reads = [], writes = [], hosts = [], secrets = [] } = action.declares ?? {};
  const listed = (names: string[]) => (names.length > 0 ? names.join(", ") : "none");

  return [`Effect: ${effectNameOf(action)}`, `Reads: ${listed(reads)}`, `Writes: ${listed(writes)}`, `Hosts: ${listed(hosts)}`, `Secrets: ${listed(secrets)}`];
}
