"use client";

import { useActionState } from "react";
import type { ActionResult } from "../models/ActionResult";

export function RemoveVaultForm({ vault, removeVault }: { vault: string; removeVault: (previous: ActionResult | null, form: FormData) => Promise<ActionResult> }) {
  const [result, action, isRemoving] = useActionState<ActionResult | null, FormData>(removeVault, null);

  return (
    <form action={action}>
      <input type="hidden" name="vault" value={vault} />
      <button type="submit" className="danger" disabled={isRemoving}>Remove</button>
      {result && <span className={result.ok ? "result-ok" : "result-error"}> {result.message}</span>}
    </form>
  );
}
