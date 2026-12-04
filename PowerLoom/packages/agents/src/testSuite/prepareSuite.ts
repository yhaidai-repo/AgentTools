import { diskReaders, readTestCaseFiles, testCaseKeysOf } from "@powerloom/core";
import { loadPreviousReport } from "../autotest/previousReport";
import type { AgentDeps } from "../models/AgentDeps";
import type { ItemRow } from "../models/ItemRow";
import { emptySuiteState } from "./emptySuiteState";
import type { SuiteRunState } from "./models/SuiteRunState";
import type { SuiteScope } from "./models/SuiteScope";
import { regressionBatch } from "./regressionBatch";
import { suiteScopeOf } from "./taskSuite";

type SuiteDeps = Pick<AgentDeps, "db" | "docsRoot" | "docsVaultName">;

// Reads the suite a test run uses, once: every feature note of its repos (the run lists them, and a case it names or changes is found among them), the
// block's feature notes that exist, and, for a regression, the task's previous report and the batch it continues with (a Re-run, `startOver`, continues nothing:
// it begins from the first case). A run with no repo reads nothing.
export async function prepareSuite(deps: SuiteDeps, task: ItemRow, runRepos: string[], maxBatch: number): Promise<SuiteRunState> {
  const scope = suiteScopeOf(task, runRepos);

  if (scope.repos.length === 0) {
    return { ...emptySuiteState(), loaded: true, scope };
  }

  const keys = await testCaseKeysOf(deps.db, deps.docsVaultName, scope.repos);
  const { read, list } = diskReaders(deps.docsRoot);
  const files = await readTestCaseFiles(read, list, keys.map((entry) => entry.key));
  const notesFound = await existingNotes(scope, read);
  const previous = scope.mode === "regression" && !task.startOver ? await loadPreviousReport(deps.db, task.id) : null;

  return { loaded: true, scope, keys, files, notesFound, previous, batch: regressionBatch(scope.mode === "regression" ? files : [], scope, previous, Math.max(1, maxBatch)) };
}

async function existingNotes(scope: SuiteScope, read: (path: string) => Promise<string | null>): Promise<string[]> {
  const found = await Promise.all(scope.notes.map(async (path) => ((await read(path)) === null ? null : path)));

  return found.filter((path): path is string => path !== null);
}
