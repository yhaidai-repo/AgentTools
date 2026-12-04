// The vaults one chat call may use: the session's own, which a call that names none works in, and every allowed one.
export interface VaultAccess {
  session: string;
  allowed: readonly string[];
}
