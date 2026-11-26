import type { PowerLoomApp } from "./PowerLoomApp";

/** What the install command is built from: the compose profiles installed now and a vault already added (its folder on the PC). */
export interface InstallCommandInput {
  missing: PowerLoomApp;
  installedProfiles: string;
  vaultFolder: string | null;
}
