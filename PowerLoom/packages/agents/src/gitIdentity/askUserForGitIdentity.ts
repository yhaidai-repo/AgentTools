import { decisionForm, renderHumanTaskBody, type HumanTaskData } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import { idsOf } from "../taskCreation/commitCreatedTasks";

type ItemRow = typeof localItem.$inferSelect;

const KEY = "git-identity";

// A task blocked for want of a git identity gives the user one task to set it (a second block on the same PBI is a no-op: PowerLoom
// skips an item whose key the PBI already has); nothing for a task without a PBI, whose blocked reason says the same.
export async function askUserForGitIdentity(powerloomUrl: string, task: ItemRow, reason: string, runId: number | undefined, fetcher?: typeof fetch): Promise<string | null> {
  if (task.pbiId === null) {
    return null;
  }

  const human = gitIdentityTask(task.id, reason);
  const item = {
    prefix: "HT", pbiId: task.pbiId, kind: "human", vault: null, parentId: task.id, title: "Set the git identity the agents commit with", status: "open", assignee: "human", body: renderHumanTaskBody(human),
    data: { ...human, key: KEY }, uniqueKey: true, output: false,
  };
  const committed = await commitRunOutputs(powerloomUrl, runId ?? 0, runId === undefined ? null : { rootRunId: runId, stepKey: "git-identity" }, [{ kind: "items", payload: { executionId: null, items: [item] } }], fetcher);

  return idsOf(committed)[0] ?? null;
}

export function gitIdentityTask(taskId: string, reason: string): HumanTaskData {
  return {
    why: `${taskId} is blocked: agents commit as you, and no git identity was found. ${reason}`.slice(0, 300),
    solves: "The coding agents can commit under your name and email, so their branches look like yours.",
    steps: [{
      action: "Set user.name and user.email in the repository, or globally (`git config --global user.name \"…\"` and `git config --global user.email \"…\"`), and check the global git config file is mounted into the agent-runner (GITCONFIG_PATH in .env), then Continue the task",
      source: "other",
      resource: `Your git config (task ${taskId})`,
      query: null,
      timeRange: null,
      reportBack: "Choose the result in the form",
    }],
    form: decisionForm("Git identity", ["Identity set, task continued", "Could not set it"], "What stopped you"),
  };
}
