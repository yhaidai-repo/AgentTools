"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { OtherVaultPageProps } from "../models/OtherVaultPageProps";
import { Breadcrumbs } from "./Breadcrumbs";
import { selectVault } from "./VaultSelect";

// What a link to an item of another vault shows instead of a bare 404: which vault the item belongs to, and one click to switch to it
// (the vault is a cookie shared by every app, so the switch holds in all of them) and open the item.
export function OtherVaultPage({ title, vault, canSwitch, current, crumbs }: OtherVaultPageProps) {
  const router = useRouter();
  const [isSwitching, startSwitch] = useTransition();

  function switchAndOpen(): void {
    selectVault(vault);
    startSwitch(() => router.refresh());
  }

  return (
    <>
      <Breadcrumbs crumbs={crumbs} />
      <h1>{title}</h1>
      <div className="card empty">
        <p>{title} belongs to vault <strong>{vault}</strong>. You&apos;re in vault <strong>{current}</strong>.</p>
        {canSwitch ? <button type="button" className="button" onClick={switchAndOpen} disabled={isSwitching}>{isSwitching ? `Opening ${vault}…` : `Switch to ${vault} and open`}</button> : <p className="hint">That vault is no longer configured, so it cannot be opened.</p>}
      </div>
    </>
  );
}
