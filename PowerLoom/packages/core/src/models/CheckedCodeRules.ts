import type { CodeRule } from "./CodeRule";

// The rules `codeRules.check` looks at: the repo's note and the vault's global one.
export interface CheckedCodeRules {
  repo: CodeRule[];
  global: CodeRule[];
}
