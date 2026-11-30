"use client";

import { useState } from "react";
import { MailboxForm } from "./MailboxForm";

// "+ Add mailbox" with its folded form: after a successful save the form folds back, ready for the next mailbox; the new
// mailbox appearing as a row above is the confirmation, so no "Saved." stays here to sit under that row's own result line.
export function AddMailbox({ kind }: { kind: string }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <details className="add-form" open={isOpen} onToggle={(event) => setIsOpen(event.currentTarget.open)}>
        <summary>+ Add mailbox</summary>
        <MailboxForm kind={kind} onSaved={() => setIsOpen(false)} />
      </details>
    </>
  );
}
