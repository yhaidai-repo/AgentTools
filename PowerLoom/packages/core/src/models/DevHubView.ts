import type { DevHubSettings } from "./DevHubSettings";

// What the DevHub form shows: what applies to the vault without its token, which the browser never gets.
export interface DevHubView extends Omit<DevHubSettings, "token"> {
  hasToken: boolean;
  /** The URL the vault saved; "" while it saved none. */
  ownUrl: string;
  hasOwnToken: boolean;
  /** The address of the DevHub installed with PowerLoom; null without one. */
  installationUrl: string | null;
  usesInstallation: boolean;
}
