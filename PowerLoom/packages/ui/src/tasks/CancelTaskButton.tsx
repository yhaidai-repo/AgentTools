"use client";

import { useTransition } from "react";
import type { ActionResult } from "../models/ActionResult";
import type { ConfirmFn } from "../models/ConfirmFn";
import { confirmInBrowser, noticeInBrowser } from "../lib/browserDialogs";

interface CancelTaskButtonProps {
  adoId: number | null;
  itemId: string;
  /** The app's server action that cancels the task. */
  cancel: (adoId: number | null, itemId: string) => Promise<ActionResult>;
  /** The app's own confirm window; the browser's when the app has none. */
  confirm?: ConfirmFn;
  /** Shows a refusal; the browser's alert when the app has no window of its own. */
  notice?: (message: string) => Promise<void>;
}

// Asks first: a cancelled agent task is over, no agent takes it again (Re-run opens a blocked one instead). An entry of
// the header's ⋯ menu, so a refusal shows as an alert (the menu closes on the click).
export function CancelTaskButton({ adoId, itemId, cancel, confirm = confirmInBrowser, notice = noticeInBrowser }: CancelTaskButtonProps) {
  const [isPending, startTransition] = useTransition();

  async function onCancel() {
    const isConfirmed = await confirm({ title: `Cancel ${itemId}?`, message: "No agent will take it again.", confirmLabel: "Cancel task", isDanger: true });

    if (!isConfirmed) {
      return;
    }

    startTransition(async () => {
      const result = await cancel(adoId, itemId);

      if (!result.ok) {
        void notice(result.message);
      }
    });
  }

  return <button type="button" className="menu-item" role="menuitem" onClick={onCancel} disabled={isPending}>Cancel task…</button>;
}
