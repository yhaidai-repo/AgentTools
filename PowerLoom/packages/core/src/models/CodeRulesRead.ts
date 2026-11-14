import type { CodeRule } from "./CodeRule";

// The active code rules `codeRules.read` answers: those of the repos asked for, then the vault's global ones.
export interface CodeRulesRead {
  /** The notes the rules came from, in the order read. */
  paths: string[];
  rules: (Pick<CodeRule, "id" | "scope" | "category" | "kind" | "title" | "appliesTo" | "example"> & { repo: string | null; path: string; text: string })[];
}
