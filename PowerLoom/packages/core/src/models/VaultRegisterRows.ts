import type { RegisterRow } from "./RegisterRow";

// The registers of a vault, as rows; a register not asked for is empty.
export interface VaultRegisterRows {
  www: RegisterRow[];
  issues: RegisterRow[];
  questions: RegisterRow[];
  facts: RegisterRow[];
}
