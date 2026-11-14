import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CommandContext } from "../models/CommandContext";
import type { CodeRuleFile } from "../models/CodeRuleFile";
import type { Outcome } from "../models/Outcome";
import { readCodeRuleFiles } from "../codeRules/readCodeRules";
import { mountedVaultRoot } from "../vaultPage/vaultRoot";

// The vault's code rules notes for these repos and its global one, read from the mounted vault folder.
export async function codeRuleFilesOf(context: CommandContext, vault: string, repos: string[]): Promise<Outcome<CodeRuleFile[]>> {
  const root = await mountedVaultRoot(vault, context.db);

  if (!root.ok) {
    return root;
  }

  const files = await readCodeRuleFiles((path) => readFile(join(root.value, path), "utf8").catch(() => null), repos);

  return { ok: true, value: files };
}
