import type { PowerLoomApp } from "./PowerLoomApp";

/** What the install command is built from: the compose profiles installed now, DEVHUB_INSTALLED of .env ("true" while the installer's DevHub is) and a vault already added (its folder on the PC). */
export interface InstallCommandInput {
  missing: PowerLoomApp;
  installedProfiles: string;
  devHubInstalled: string;
  vaultFolder: string | null;
}
