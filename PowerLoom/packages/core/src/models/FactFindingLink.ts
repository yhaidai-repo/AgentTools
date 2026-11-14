// The finding the vault review raised when it marked a fact Stale: the item's id and its PBI (null for a vault-level item), which tell where its page is.
export interface FactFindingLink {
  id: string;
  pbiId: number | null;
}
