import type { ActionContext } from "@powerloom/core";

/** A chat session's action context: its vault, and the vaults it may use besides (read at each call). */
export type ChatVaultContext = ActionContext & Required<Pick<ActionContext, "sessionVault" | "allowedVaults">>;
