import type { Action, ActionContext } from "@powerloom/core";
import { BUILT_IN_ACCESS } from "./builtInAccess";

/** Why a user action may not invoke this built-in with this input for this caller, or null. */
export function invokeRefusal(action: Action<unknown, unknown>, context: ActionContext, input: unknown): string | null {
  return accessRefusal(action.name, input) ?? agentWriteRefusal(action, context);
}

/** The input with every vault it names, and the one the built-in takes, set to the user action's own. */
export function pinnedToVault(action: Action<unknown, unknown>, input: unknown, vault: string): unknown {
  if (!isRecord(input)) {
    return input;
  }

  const shape = (action.input as { shape?: Record<string, unknown> }).shape ?? {};
  const named = "vault" in shape ? { ...input, vault } : input;

  return withVaultsSet(named, vault);
}

function accessRefusal(name: string, input: unknown): string | null {
  const access = Object.hasOwn(BUILT_IN_ACCESS, name) ? BUILT_IN_ACCESS[name] : null;

  if (!access) {
    return `A user action can't run "${name}": it isn't listed for user actions.`;
  }

  if (access.kind === "refused") {
    return `A user action can't run "${name}": ${access.reason}.`;
  }

  return access.kind === "ownVault" ? inputRefusal(name, access.withoutInputs ?? [], input) : null;
}

function inputRefusal(name: string, withoutInputs: readonly string[], input: unknown): string | null {
  const set = isRecord(input) ? withoutInputs.find((field) => input[field] !== undefined && input[field] !== null) : undefined;

  return set === undefined ? null : `A user action can't set "${set}" on "${name}": it can point outside the action's vault.`;
}

// Some actions write through the database itself, so a run's missing PowerLoom port alone doesn't stop them.
function agentWriteRefusal({ name, effect }: Action<unknown, unknown>, { actor }: ActionContext): string | null {
  return actor === "agent" && effect !== "read" ? `A user action can't run "${name}" in an agent run: it writes, and runs may only read until A6.` : null;
}

function withVaultsSet(value: unknown, vault: string): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => withVaultsSet(item, vault));
  }

  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "vault" ? vault : withVaultsSet(item, vault)]));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
