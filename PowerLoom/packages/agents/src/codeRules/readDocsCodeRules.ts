import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readCodeRuleFiles, type CodeRuleFile } from "@powerloom/core";
import type { AgentDeps } from "../models/AgentDeps";

// The repo's code rules note and the vault's global one, read from the docs the run reads.
export function readDocsCodeRules(deps: Pick<AgentDeps, "docsRoot" | "docsVault">, repoName: string): Promise<CodeRuleFile[]> {
  const read = (path: string) => deps.docsVault ? deps.docsVault.readNote(path) : readFile(join(deps.docsRoot, path), "utf8").catch(() => null);

  return readCodeRuleFiles(read, [repoName]);
}
