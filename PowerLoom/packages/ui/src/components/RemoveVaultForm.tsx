"use client";

import { useActionState } from "react";
import { confirmedClick } from "../lib/confirmedClick";
import type { ConfirmOptions } from "../models/ConfirmOptions";
import type { ActionResult } from "../models/ActionResult";

export function RemoveVaultForm({ vault, removeVault }: { vault: string; removeVault: (previous: ActionResult | null, form: FormData) => Promise<ActionResult> }) {
  const [result, action, isRemoving] = useActionState<ActionResult | null, FormData>(removeVault, null);

  return (
    <form action={action}>
      <input type="hidden" name="vault" value={vault} />
      <button type="submit" className="danger" disabled={isRemoving} onClick={(event) => confirmedClick(event, confirmationOf(vault))}>Remove</button>
      {result && <span className={result.ok ? "result-ok" : "result-error"}> {result.message}</span>}
    </form>
  );
}

function confirmationOf(vault: string): ConfirmOptions {
  return { title: `Remove vault ${vault} from PowerLoom?`, message: "Its folder stays on disk.", confirmLabel: "Remove", isDanger: true };
}
