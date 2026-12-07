import { join, relative, resolve } from "node:path";
import type { ContentChange } from "../models/ContentChange";
import type { LintRun } from "../models/LintRun";
import { scopedFilePath } from "../scopedFilePath";
import { headVersion } from "./gitVersions";
import { lintChange } from "./lintChange";
import { readLintRules } from "./readLintRules";
import { readVaultIndex } from "./readVaultIndex";

// `vault-lint check` for content the caller holds: what it adds to the note's committed version. Reads only.
export async function checkContent(vaultRoot: string, change: ContentChange): Promise<LintRun> {
  const root = resolve(vaultRoot);
  const path = await pathInVault(root, change.path);
  const previousPath = await pathInVault(root, change.previousPath ?? change.path);

  if (path === null || previousPath === null) {
    return { problem: "the path is outside the vault" };
  }

  const [rules, index, previous] = await Promise.all([readLintRules(root), readVaultIndex(root), headVersion(root, previousPath)]);

  return { files: [...rules.problems, { path, issues: lintChange({ path, content: change.content, previous, rules, index }) }] };
}

async function pathInVault(root: string, path: string): Promise<string | null> {
  try {
    const scoped = await scopedFilePath(root, join(path.replaceAll("\\", "/")));

    return relative(root, scoped.path).replaceAll("\\", "/");
  } catch {
    return null;
  }
}
