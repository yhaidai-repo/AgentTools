import { vaultsHostRoot } from "@powerloom/core";
import { installCommand } from "../lib/installCommand";
import type { PowerLoomApp } from "../models/PowerLoomApp";

// The install command for the not-installed page, from what the container is told: COMPOSE_PROFILES and DEVHUB_INSTALLED
// (the installed choice, docker-compose.yml) and the vaults root on the PC with the current vault in it.
export function notInstalledCommand(app: PowerLoomApp, vault: string | null): string {
  const root = vaultsHostRoot();
  const vaultFolder = root && vault ? `${root}/${vault}` : null;

  return installCommand({ missing: app, installedProfiles: process.env.COMPOSE_PROFILES ?? "", devHubInstalled: process.env.DEVHUB_INSTALLED ?? "", vaultFolder });
}
