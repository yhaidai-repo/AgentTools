// What PowerLoom does for a vault; each can be switched off (user decision 2026-10-05).
export interface VaultFeatures {
  adoSync: boolean; // pull the vault's PBIs from Azure DevOps
  mailSync: boolean; // read the vault's connected mailboxes (and the meetings inbox) on the import schedule
  pullRequests: boolean; // mirror the pull requests to review
}
