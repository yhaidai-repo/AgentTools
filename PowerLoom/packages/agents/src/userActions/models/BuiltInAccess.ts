/** What a user action's script may do with a built-in action. */
export type BuiltInAccess =
  /** Run with the action's vault set on its `vault` input. The inputs named can point outside that vault, so a script leaves them out. */
  | { kind: "ownVault"; withoutInputs?: readonly string[] }
  /** A read of what every vault shares, which holds no vault's data. */
  | { kind: "sharedRead" }
  | { kind: "refused"; reason: string };
