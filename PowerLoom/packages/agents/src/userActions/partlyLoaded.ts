import type { VaultUserActions } from "@powerloom/core";

// A running load's answer: what it has finished, over what the vault last loaded for the actions it hasn't reached.
export function partlyLoaded(last: VaultUserActions | undefined, soFar: VaultUserActions): VaultUserActions {
  const reached = new Set([...soFar.actions, ...soFar.errors].map(({ name }) => name));
  const notReached = ({ name }: { name: string }) => !reached.has(name);

  return {
    actions: [...(last?.actions.filter(notReached) ?? []), ...soFar.actions],
    errors: [...(last?.errors.filter(notReached) ?? []), ...soFar.errors],
    stillBuilding: true,
  };
}
