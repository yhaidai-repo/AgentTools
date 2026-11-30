"use client";

import { useState, type ReactNode } from "react";
import { SettingsHead } from "@powerloom/ui";
import { ConnectionBadge } from "./ConnectionBadge";

interface ConnectGateProps {
  title: string;
  description: string;
  /** Whether the vault saved this integration once; its form shows from then on. */
  isConnected: boolean;
  /** The integration's own card, with its fields and its test and sync buttons. */
  children: ReactNode;
}

// An integration the vault never connected is a card that says so, with Connect: only that opens the card's form, so no
// field, test or sync button shows that cannot work yet.
export function ConnectGate({ title, description, isConnected, children }: ConnectGateProps) {
  const [isOpen, setOpen] = useState(false);

  if (isConnected || isOpen) {
    return <>{children}</>;
  }

  return (
    <div className="panel settings-card">
      <SettingsHead title={title} description={description} badge={<ConnectionBadge connected={false} />} />
      <div className="settings-foot">
        <button type="button" onClick={() => setOpen(true)}>Connect</button>
      </div>
    </div>
  );
}
