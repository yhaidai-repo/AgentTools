import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import type { ActionAgentRun } from "../models/ActionAgentRun";
import { runSuiteRepos } from "../testSuite/runSuiteRepos";
import { testSuiteOfDescription } from "../testSuite/taskInput";

// The vault a change of a repo's test cases writes: the one a chat names, else the caller's own (a run's is the vault whose docs it reads).
// A run changes only the cases of a repo it tests, its suite input's repo or one it opened, as testSuite_read reads them, and a regression run
// changes none: it replays the cases as they were approved (KI-046).
export function testCaseVaultOf(context: ActionContext, vault: string | undefined, repo: string): Outcome<string> {
  const target = vault ?? context.sessionVault;

  if (!target) {
    return { ok: false, error: "Name the vault." };
  }

  return context.callingRun ? runChecked(context.callingRun, repo, target) : { ok: true, value: target };
}

function runChecked(run: ActionAgentRun, repo: string, vault: string): Outcome<string> {
  const isRegression = testSuiteOfDescription(run.task.body ?? "")?.mode === "regression";

  if (isRegression) {
    return { ok: false, error: "A regression run changes no case: report a case that no longer matches as an outdated_case finding." };
  }

  return runRepoChecked(runSuiteRepos(run), repo, vault);
}

function runRepoChecked(repos: string[], repo: string, vault: string): Outcome<string> {
  if (repos.includes(repo)) {
    return { ok: true, value: vault };
  }

  return { ok: false, error: `${repo} is not a repo this run tests; name one of: ${repos.join(", ") || "none yet (open the repo first)"}.` };
}
