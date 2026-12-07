import type { LintVaultIndex } from "../lint/LintVaultIndex";
import type { LintRules } from "./LintRules";

export interface LintInput {
  /** Relative to the vault root, `/` separators. */
  path: string;
  content: string;
  rules: LintRules;
  index: LintVaultIndex;
}
