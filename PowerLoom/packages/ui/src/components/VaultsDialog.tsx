import type { ReactNode } from "react";
import { CloseDialogButton } from "./CloseDialogButton";
import { ExternalLink } from "./ExternalLink";

interface VaultsDialogProps {
  vaults: string[];
  /** The Configuration app's address: vaults are added and removed there. Empty when it isn't installed: no link then. */
  configUrl: string;
  /** An action beside each vault (Management's "Configure with <agent>"); none in an app that has no such action. */
  rowAction?: (vault: string) => ReactNode;
}

// The vaults PowerLoom works for (user decision 2026-10-05), from the top bar's menu (user decision 2026-10-06), the same
// in Management and Flow. Adding and removing vaults is in the Configuration app (user decision 2026-11-08).
export function VaultsDialog({ vaults, configUrl, rowAction }: VaultsDialogProps) {
  return (
    <div className="vaults-body">
      <h2>Vaults</h2>
      <p className="muted">Each vault is an account: the top bar picks the one every page of every app shows.{configUrl && <> <ExternalLink href={`${configUrl}/settings`}>Add or remove vaults in Configuration ↗</ExternalLink></>}</p>
      {vaults.length > 0 && <VaultRows vaults={vaults} rowAction={rowAction} />}
      <div className="actions">
        <CloseDialogButton />
      </div>
    </div>
  );
}

function VaultRows({ vaults, rowAction }: { vaults: string[]; rowAction?: (vault: string) => ReactNode }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Vault</th>{rowAction && <th></th>}</tr>
        </thead>
        <tbody>
          {vaults.map((vault) => (
            <tr key={vault}>
              <td>{vault}</td>
              {rowAction && <td>{rowAction(vault)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
