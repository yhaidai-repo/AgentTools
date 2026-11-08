"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";
import type { AddVaultResult } from "../models/AddVaultResult";
import type { VaultsDialogProps } from "../models/VaultsDialogProps";
import { ConfigureVaultButton } from "./ConfigureVaultButton";
import { KeptForm } from "./KeptForm";
import { selectVault } from "./VaultSelect";

type AddVaultFormProps = Pick<VaultsDialogProps, "vaultsRoot" | "freeFolders" | "launcher" | "addVault" | "openChat">;

// A vault just added becomes the selected one, and its result stays in the dialog, ending with the button that configures it.
export function AddVaultForm({ vaultsRoot, freeFolders, launcher, addVault, openChat }: AddVaultFormProps) {
  const router = useRouter();
  const folderInput = useRef<HTMLInputElement>(null);
  const [result, action, isAdding] = useActionState<AddVaultResult | null, FormData>(addVault, null);

  useEffect(() => {
    if (!result?.vault) {
      return;
    }

    selectVault(result.vault);
    router.refresh();
  }, [result, router]);

  function pickFolder(folder: string): void {
    if (!folderInput.current) {
      return;
    }

    folderInput.current.value = folder;
    folderInput.current.focus();
  }

  return (
    <KeptForm action={action} clearOn={result}>
      <label>
        Add a vault: a folder inside <code>{vaultsRoot}</code>
        <input ref={folderInput} name="folder" placeholder={`${vaultsRoot}/my-vault`} required />
      </label>
      {freeFolders.length > 0 && (
        <div className="folder-choices" aria-label="Folders that aren't vaults yet">
          {freeFolders.map((folder) => <button key={folder} type="button" className="repo-chip" onClick={() => pickFolder(folder)}>{folder}</button>)}
        </div>
      )}
      <div className="actions">
        <button type="submit" disabled={isAdding}>{isAdding ? "Adding…" : "Add vault"}</button>
      </div>
      {result && <p className={result.ok ? "result-ok" : "result-error"}>{result.message}</p>}
      {result?.vault && <ConfigureVaultButton vault={result.vault} launcher={launcher} openChat={openChat} />}
    </KeptForm>
  );
}
