// Where a reference is read: an agent run reads inside its own vault, a chat session inside its own and the vaults its
// Other vaults for chats setting allows (`vaults`); a caller with no vaults (the person on the web) reads every vault.
export interface RefScope {
  vaults?: readonly string[];
}
