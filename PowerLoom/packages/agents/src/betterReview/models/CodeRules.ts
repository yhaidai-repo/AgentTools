import type { CodeRule } from "@powerloom/core";

// The vault's code rules a review reads: the repo's note and the global one, where they are and the rules they hold
// (none when a note doesn't exist yet). Each rule's scope tells which note it is in.
export interface CodeRules {
  path: string;
  globalPath: string;
  rules: CodeRule[];
}
