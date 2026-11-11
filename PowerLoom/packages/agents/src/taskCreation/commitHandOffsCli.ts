import { readFileSync } from "node:fs";
import { createDb, type PowerLoomDb } from "@powerloom/db";
import { commitCreatedTasks } from "./commitCreatedTasks";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";

// Runs the run's commit of created tasks against a real PostgreSQL (DATABASE_URL) for the .NET tests of flow loops
// (FlowLoopCommitPathTests): the same commitCreatedTasks the agent-runner calls, each commit in a transaction of its own as
// commitStep gives it, all of them at once. The JSON file named by the first argument holds `{ commits: [{ context, task }] }`;
// the answer on stdout is one `{ ids }` or `{ error }` per commit, in order.
interface CommitRequest {
  context: TaskCommitContext;
  task: CreatedTask;
}

async function main(): Promise<void> {
  const { commits } = JSON.parse(readFileSync(process.argv[2], "utf8")) as { commits: CommitRequest[] };
  const { db, pool } = createDb();

  try {
    const answers = await Promise.all(commits.map((commit) => answerOf(db, commit)));

    console.log(JSON.stringify(answers));
  } finally {
    await pool.end();
  }
}

async function answerOf(db: PowerLoomDb, commit: CommitRequest): Promise<{ ids: string[] } | { error: string }> {
  try {
    return { ids: await db.transaction((tx) => commitCreatedTasks(tx as unknown as PowerLoomDb, commit.context, [commit.task])) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
