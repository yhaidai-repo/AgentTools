/** The time zone the Vault review agent's pick-up is read in by default (null: UTC) and whether the vaults saved different zones. */
export interface VaultReviewZone {
  timeZone: string | null;
  vaultsDiffer: boolean;
}
