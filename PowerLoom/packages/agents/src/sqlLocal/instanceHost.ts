import type { SqlInstanceSummary } from "@powerloom/sandbox";

// The host the service gave an instance (its `host` field) wherever an answer names it. This copy of the service's naming
// rule (container powerloom-sql-<vault>-<name>) is only for the moment before there is an answer: the resource of a tool
// call, which is logged before the call, and an instance the service does not list (removed, or not provisioned yet).
export function fallbackHostOf(vault: string, name: string): string {
  return `powerloom-sql-${vault}-${name}`;
}

export function hostOfInstance(instances: SqlInstanceSummary[], vault: string, name: string): string {
  return instances.find((instance) => instance.name === name)?.host ?? fallbackHostOf(vault, name);
}
