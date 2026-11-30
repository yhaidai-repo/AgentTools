"use client";

import { useState } from "react";
import { ResultLine } from "@powerloom/ui";
import { MailboxForm } from "./MailboxForm";

// "+ Add mailbox" with its folded form: after a successful save the form folds back, ready for the next mailbox, and the
// confirmation stays beside it (the new mailbox appears as a row above).
export function AddMailbox({ kind }: { kind: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  function onSaved(message: string) {
    setIsOpen(false);
    setSaved(message);
  }

  return (
    <>
      <details className="add-form" open={isOpen} onToggle={(event) => setIsOpen(event.currentTarget.open)}>
        <summary>+ Add mailbox</summary>
        <MailboxForm kind={kind} onSaved={onSaved} />
      </details>
      {!isOpen && saved && <ResultLine result={{ ok: true, message: saved }} />}
    </>
  );
}
