import { readFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import type { LintedFile } from "../models/LintedFile";
import type { LintRun } from "../models/LintRun";
import { findVaultRoot } from "./findVaultRoot";
import { headVersion } from "./gitVersions";
import { lintChange } from "./lintChange";
import { readLintRules } from "./readLintRules";
import { readVaultIndex } from "./readVaultIndex";

// `vault-lint check`: each file against its committed version, in the vault it belongs to.
export async function checkFiles(files: string[]): Promise<LintRun> {
  const homeless = files.find((file) => vaultOf(file) === null);

  if (homeless) {
    return { problem: `${homeless} is in no vault (no folder above it has POWERLOOM.md or AGENTS.md)` };
  }

  const roots = [...new Set(files.map((file) => vaultOf(file)!))];
  const runs = await Promise.all(roots.map((root) => checkVaultFiles(root, files.filter((file) => vaultOf(file) === root))));
  const failed = runs.find((run) => "problem" in run);

  return failed ?? { files: runs.flatMap((run) => ("files" in run ? run.files : [])) };
}

function vaultOf(file: string): string | null {
  return findVaultRoot(dirname(resolve(file)));
}

async function checkVaultFiles(root: string, files: string[]): Promise<LintRun> {
  const contents = await Promise.all(files.map((file) => readFile(resolve(file), "utf8").catch(() => null)));
  const unreadable = files.find((_, position) => contents[position] === null);

  if (unreadable) {
    return { problem: `${unreadable} can't be read` };
  }

  const [rules, index] = await Promise.all([readLintRules(root), readVaultIndex(root)]);
  const linted = await Promise.all(files.map(async (file, position): Promise<LintedFile> => {
    const path = relative(root, resolve(file)).replaceAll("\\", "/");
    const previous = await headVersion(root, path);

    return { path: file, issues: lintChange({ path, content: contents[position]!, previous, rules, index }) };
  }));
  const ruleProblems = rules.problems.map((problem) => ({ ...problem, path: join(root, problem.path) }));

  return { files: [...ruleProblems, ...linted] };
}
