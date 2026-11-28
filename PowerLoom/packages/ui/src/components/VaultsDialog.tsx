import type { VaultsDialogProps } from "../models/VaultsDialogProps";
import { AddVaultForm } from "./AddVaultForm";
import { CloseDialogButton } from "./CloseDialogButton";
import { ConfigureVaultButton } from "./ConfigureVaultButton";
import { RemoveVaultForm } from "./RemoveVaultForm";

// The vaults PowerLoom works for (user decision 2026-10-05), from the top bar's menu (user decision 2026-10-06), the same
// in every app (user decision 2026-11-08): a folder of the vaults root is added as a vault and prepared by PowerLoom,
// removing one makes PowerLoom forget it, and "Configure with <agent>" opens a chat on the PC that prepares it. A vault
// the agent app already set up shows a quieter "Reconfigure with <agent>" instead (user decision 2026-11-11).
export function VaultsDialog({ vaults, vaultsRoot, freeFolders, launcher, addVault, removeVault, openChat }: VaultsDialogProps) {
  return (
    <div className="vaults-body">
      <h2>Vaults</h2>
      <p className="muted">Each vault is an account: the top bar picks the one every page of every app shows.</p>
      {vaults.length > 0 && <VaultRows vaults={vaults} vaultsRoot={vaultsRoot} launcher={launcher} removeVault={removeVault} openChat={openChat} />}
      <AddVaultForm vaultsRoot={vaultsRoot} freeFolders={freeFolders} launcher={launcher} addVault={addVault} openChat={openChat} />
      <div className="actions">
        <CloseDialogButton />
      </div>
    </div>
  );
}

type VaultRowsProps = Pick<VaultsDialogProps, "vaults" | "vaultsRoot" | "launcher" | "removeVault" | "openChat">;

function VaultRows({ vaults, vaultsRoot, launcher, removeVault, openChat }: VaultRowsProps) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Vault</th><th>Folder</th><th colSpan={2}></th></tr>
        </thead>
        <tbody>
          {vaults.map((vault) => (
            <tr key={vault}>
              <td>{vault}</td>
              <td><code>{vaultsRoot}/{vault}</code></td>
              <td><ConfigureVaultButton vault={vault} launcher={launcher} openChat={openChat} /></td>
              <td><RemoveVaultForm vault={vault} removeVault={removeVault} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
