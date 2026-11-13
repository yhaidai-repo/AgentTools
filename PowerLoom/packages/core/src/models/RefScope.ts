// Where a reference is read: a chat session or an agent run reads inside its own vault (`vault`); a caller with no vault reads every vault.
export interface RefScope {
  vault?: string;
}
