import type { CodeRule } from "./CodeRule";

// One code rules note of a vault with its rules: a repo's, or the vault's global one (`repo` null).
export interface CodeRuleFile {
  path: string;
  repo: string | null;
  rules: CodeRule[];
}
