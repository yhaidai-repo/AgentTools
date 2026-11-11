import type { ChatLauncherState } from "@powerloom/core";
import type { ActionResult } from "./ActionResult";
import type { AddVaultResult } from "./AddVaultResult";
import type { OpenChat } from "./OpenChat";

export interface VaultsDialogProps {
  vaults: string[];
  /** The vaults root on the PC, as the add form shows it. */
  vaultsRoot: string;
  /** The folders of the vaults root that aren't vaults yet. */
  freeFolders: string[];
  /** The agent app "Configure with <agent>" opens in, why none can open, and the vaults it already set up ("Reconfigure"). */
  launcher: ChatLauncherState;
  /** Each app's server actions: the same core commands, run in the app's own command context. */
  addVault: (previous: AddVaultResult | null, form: FormData) => Promise<AddVaultResult>;
  removeVault: (previous: ActionResult | null, form: FormData) => Promise<ActionResult>;
  openChat: OpenChat;
}
