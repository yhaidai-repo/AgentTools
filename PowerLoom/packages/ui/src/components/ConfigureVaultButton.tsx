"use client";

import type { ChatLauncherState } from "@powerloom/core";
import type { OpenChat } from "../models/OpenChat";
import { ChatOutcome } from "./ChatOutcome";
import { useOpenChat } from "./useOpenChat";

// "Configure with <agent>" for a vault: a new chat in the agent app that prepares the vault for it. Disabled with the reason
// while no chat can open.
export function ConfigureVaultButton({ vault, launcher, openChat }: { vault: string; launcher: ChatLauncherState; openChat: OpenChat }) {
  const launch = useOpenChat(openChat);

  function configure(): void {
    launch.reset();
    void launch.open({ kind: "vault", vault });
  }

  return (
    <span className="actions">
      <button type="button" onClick={configure} disabled={launch.isPending || launcher.problem !== null} title={launcher.problem ?? undefined}>{launch.isPending ? "Opening…" : `Configure with ${launcher.label}`}</button>
      <ChatOutcome launch={launch} problem={launcher.problem} />
    </span>
  );
}
