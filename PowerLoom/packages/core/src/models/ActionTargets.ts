import type { OwnedRecord } from "./OwnedRecord";

// What an action addresses by id, for the check that a chat may use the vaults those records are in.
export interface ActionTargets {
  /** The records the call's input names; none when it names none (an optional id left out). */
  records(input: Record<string, unknown>): OwnedRecord[];
  /** The input that decides the vault when it is given (a child PBI's parent, a changed schedule), so the call's vault isn't defaulted. */
  vaultFrom?: string;
}
