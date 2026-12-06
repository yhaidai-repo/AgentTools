import type { ActionContext } from "../models/ActionContext";
import type { RefScope } from "../models/RefScope";

/**
 * The vaults the caller may read and write in: every vault for the person on the web (undefined), its own for an agent
 * run, and for a chat session its own plus the ones the Other vaults for chats setting allows it.
 */
export async function callerVaults(context: Pick<ActionContext, "sessionVault" | "allowedVaults">): Promise<readonly string[] | undefined> {
  if (context.sessionVault === undefined) {
    return undefined;
  }

  return context.allowedVaults ? context.allowedVaults() : [context.sessionVault];
}

/** Where the caller reads references: inside its vaults, or everywhere when it has none. */
export async function refScopeOf(context: Pick<ActionContext, "sessionVault" | "allowedVaults">): Promise<RefScope> {
  const vaults = await callerVaults(context);

  return vaults === undefined ? {} : { vaults };
}
