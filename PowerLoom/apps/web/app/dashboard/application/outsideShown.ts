// The vault's Azure DevOps is on when its integration is complete and switched on: only then do its rows show.
export function hasAdoOn(vault: { adoConfigured: boolean; adoEnabled: boolean } | null): boolean {
  return vault !== null && vault.adoConfigured && vault.adoEnabled;
}

// The "Agents read" rows of the selected vault: the system status lists every outside component, and Azure DevOps is not one of this vault's without its integration.
export function outsideShown<T extends { component: string }>(outside: T[], hasAdo: boolean): T[] {
  return outside.filter((entry) => entry.component !== "ado" || hasAdo);
}
