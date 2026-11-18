import { decisionForm, nextItemId, renderHumanTaskBody, vaultOfPbiSql, type HumanTaskData } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";

type ItemRow = typeof localItem.$inferSelect;

const KEY = "git-identity";

// A task blocked for want of a git identity gives the user one task to set it (a second block on the same PBI is a no-op);
// nothing for a task without a PBI, whose blocked reason says the same.
export async function askUserForGitIdentity(db: PowerLoomDb, task: ItemRow, reason: string): Promise<string | null> {
  if (task.pbiId === null) {
    return null;
  }

  const id = await nextItemId(db, "HT", task.pbiId);
  const human = gitIdentityTask(task.id, reason);

  await db.insert(localItem).values({
    id,
    kind: "human",
    pbiId: task.pbiId,
    vault: vaultOfPbiSql(task.pbiId),
    parentId: task.id,
    title: "Set the git identity the agents commit with",
    status: "open",
    assignee: "human",
    body: renderHumanTaskBody(human),
    data: { ...human, key: KEY },
  }).onConflictDoNothing();

  return id;
}

export function gitIdentityTask(taskId: string, reason: string): HumanTaskData {
  return {
    why: `${taskId} is blocked: agents commit as you, and no git identity was found. ${reason}`.slice(0, 300),
    solves: "The coding agents can commit under your name and email, so their branches look like yours.",
    steps: [{
      action: "Set user.name and user.email in the repository, or globally (`git config --global user.name \"…\"` and `git config --global user.email \"…\"`), and check the global git config file is mounted into the agent-runner (GITCONFIG_PATH in .env), then Re-run the task",
      source: "other",
      resource: `Your git config (task ${taskId})`,
      query: null,
      timeRange: null,
      reportBack: "Choose the result in the form",
    }],
    form: decisionForm("Git identity", ["Identity set, task re-run", "Could not set it"], "What stopped you"),
  };
}
