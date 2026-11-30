import type { InstallCommandInput } from "../models/InstallCommandInput";
import { POWERLOOM_APPS, type PowerLoomApp } from "../models/PowerLoomApp";
import { isPowerLoomApp } from "./appHref";

// install.ps1's -Apps names in its checklist order (scripts/Deployment.Apps.ps1, Get-InstallChoices). -Apps replaces the whole
// choice and removes the containers of what it leaves out, so the command names everything installed now; COMPOSE_PROFILES
// may hold other profiles, which -Apps refuses and the installer keeps on its own.
const PROFILE_CHOICES: readonly string[] = [...POWERLOOM_APPS, "sandbox", "browser", "observability", "searxng"];
// DevHub runs on the PC, so it is no profile: it is installed while .env marks it so. Left out of -Apps it would be removed.
const DEVHUB_CHOICE = "devhub";
const INSTALL_CHOICES: readonly string[] = [...PROFILE_CHOICES, DEVHUB_CHOICE];

const VAULT_PLACEHOLDER = "<vaults folder>/<vault>";

// The install.ps1 call that adds the missing app and keeps the rest. -Vaults is required; a vault that is already added stays
// as it is. Profiles that name no app are unknown or from before the choice (which means every app), so the choice can't be
// repeated safely: the command then leaves -Apps out and the installer's checklist asks, with the current choice marked.
export function installCommand({ missing, installedProfiles, devHubInstalled, vaultFolder }: InstallCommandInput): string {
  const command = `pwsh scripts/install.ps1 -Vaults ${powerShellQuoted(vaultFolder ?? VAULT_PLACEHOLDER)}`;
  const installed = installedChoices(installedProfiles, devHubInstalled === "true");

  if (!installed.some(isPowerLoomApp)) {
    return command;
  }

  return `${command} -Apps ${withMissing(installed, missing).join(",")}`;
}

// The page shows a PowerShell command: a single-quoted string is taken literally there, and a quote in it is doubled.
function powerShellQuoted(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function installedChoices(profiles: string, hasDevHub: boolean): string[] {
  const names = profiles.split(/[,\s]+/).map((name) => name.toLowerCase());
  const installed = PROFILE_CHOICES.filter((choice) => names.includes(choice));

  return hasDevHub ? [...installed, DEVHUB_CHOICE] : installed;
}

function withMissing(installed: string[], missing: PowerLoomApp): string[] {
  return INSTALL_CHOICES.filter((choice) => choice === missing || installed.includes(choice));
}
