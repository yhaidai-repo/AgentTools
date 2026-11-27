import { actionToolName, listUserActionsAction, type Action, type ActionContext } from "@powerloom/core";
import { SESSION_SQL_TOOLS } from "../sessionActionLimits";

/** Why a user action may not invoke this built-in for this caller, or null. */
export function invokeRefusal(action: Action<unknown, unknown>, context: ActionContext): string | null {
  return sqlRefusal(action) ?? listingRefusal(action) ?? agentWriteRefusal(action, context);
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

function sqlRefusal({ name }: Action<unknown, unknown>): string | null {
  return SESSION_SQL_TOOLS.has(actionToolName(name)) ? `A user action can't run "${name}": it queries whichever database the call names, without a grant.` : null;
}

// Listing builds the vault's actions, which an action's own call must not start.
function listingRefusal({ name }: Action<unknown, unknown>): string | null {
  return name === listUserActionsAction.name ? `A user action can't run "${name}".` : null;
}

// Some settings actions write through the database itself, so a run's missing PowerLoom port alone doesn't stop them.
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
