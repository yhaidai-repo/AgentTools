// The PBI an item belongs to, as the item's page shows it.
export interface ItemPbi {
  adoId: number;
  title: string;
  /** The work item's page in Azure DevOps; null for a PBI made in PowerLoom or without the vault's integration. */
  adoUrl: string | null;
}
