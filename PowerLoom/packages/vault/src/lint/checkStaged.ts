import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { LintedFile } from "../models/LintedFile";
import type { LintRules } from "../models/LintRules";
import type { LintRun } from "../models/LintRun";
import type { StagedFile } from "../models/StagedFile";
import { headVersion, stagedFiles, stagedVersion } from "./gitVersions";
import { lintChange } from "./lintChange";
import type { LintVaultIndex } from "./LintVaultIndex";
import { isLintedPath } from "./notePlaces";
import { readLintRules } from "./readLintRules";
import { readVaultIndex } from "./readVaultIndex";

// `vault-lint staged`: what is about to be committed, against HEAD. Other notes are read from the working copy.
export async function checkStaged(vaultRoot: string): Promise<LintRun> {
  const root = resolve(vaultRoot);
  const staged = existsSync(root) ? await stagedFiles(root) : null;

  if (!staged) {
    return { problem: `${vaultRoot} is no folder of a git repository` };
  }

  const notes = staged.filter((file) => isLintedPath(file.path));

  if (notes.length === 0) {
    return { files: [] };
  }

  const [rules, index] = await Promise.all([readLintRules(root), readVaultIndex(root)]);
  const linted = await Promise.all(notes.map((file) => lintStagedFile(root, file, rules, index)));

  return { files: [...rules.problems, ...linted] };
}

async function lintStagedFile(root: string, file: StagedFile, rules: LintRules, index: LintVaultIndex): Promise<LintedFile> {
  const [content, previous] = await Promise.all([stagedVersion(root, file.path), headVersion(root, file.previousPath)]);

  return { path: file.path, issues: lintChange({ path: file.path, content: content ?? "", previous, rules, index }) };
}
