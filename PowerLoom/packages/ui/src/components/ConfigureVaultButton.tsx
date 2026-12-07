"use client";

import type { ChatLauncherState } from "@powerloom/core";
import { configureVaultLabel } from "../lib/configureVaultLabel";
import type { OpenChat } from "../models/OpenChat";
import { ChatOutcome } from "./ChatOutcome";
import { useOpenChat } from "./useOpenChat";

// "Configure with <agent>" for a vault: a new chat in the agent app that prepares the vault for it. On a vault the agent
// app already set up it is the quieter "Reconfigure with <agent>" (user decision 2026-11-11), or "Configure again with
// <agent>" while an update's new setup steps haven't been run there.
// Disabled with the reason while no chat can open.
export function ConfigureVaultButton({ vault, launcher, openChat }: { vault: string; launcher: ChatLauncherState; openChat: OpenChat }) {
  const launch = useOpenChat(openChat);
  const isSetUp = launcher.setUpVaults.includes(vault);
  const isOutdated = launcher.outdatedVaults.includes(vault);

  function configure(): void {
    launch.reset();
    void launch.open({ kind: "vault", vault });
  }

  return (
    <span className="actions">
      <button type="button" className={isSetUp && !isOutdated ? "secondary" : undefined} onClick={configure} disabled={launch.isPending || launcher.problem !== null} title={launcher.problem ?? undefined}>{launch.isPending ? "Opening…" : configureVaultLabel(launcher.label, isSetUp, isOutdated)}</button>
      <ChatOutcome launch={launch} problem={launcher.problem} />
    </span>
  );
}
