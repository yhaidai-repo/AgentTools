"use client";

import type { ReactNode } from "react";
import { VAULTS_DIALOG_ID, openVaultsDialog, vaultInitials } from "@powerloom/ui";

// The top bar's vault control in Configuration: the vault shown is the one picked in Management or Flow (the cookie is
// shared on 127.0.0.1), so there is nothing to switch here; the button opens the Vaults dialog, where vaults are added
// and removed. The same look as the other apps' vault switch, without its chevron.
export function VaultButton({ current, dialog }: { current: string | null; dialog: ReactNode }) {
  return (
    <>
      <button type="button" className="dropdown-trigger" aria-label="Vaults" onClick={openVaultsDialog}>
        <VaultLabel current={current} />
      </button>
      <dialog id={VAULTS_DIALOG_ID} className="modal vaults-dialog">{dialog}</dialog>
    </>
  );
}

function VaultLabel({ current }: { current: string | null }) {
  if (!current) {
    return <span>Add vault</span>;
  }

  return (
    <>
      <span className="vault-tile" aria-hidden="true">{vaultInitials(current)}</span>
      <span className="vault-name">{current}</span>
    </>
  );
}
