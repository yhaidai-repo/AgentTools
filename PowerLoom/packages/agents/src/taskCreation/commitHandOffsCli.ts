import { readFileSync } from "node:fs";
import { createDb, type PowerLoomDb } from "@powerloom/db";
import { askedDependencyOutputs, createdTaskOutputs } from "./commitCreatedTasks";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";
import type { RunOutput } from "../outputs/models/RunOutput";

// Builds the run outputs the agent-runner sends for created tasks, against a real PostgreSQL (DATABASE_URL) for the .NET tests of flow
// loops (FlowLoopCommitPathTests): the same createdTaskOutputs the agent-runner calls, all the commits at once; the test sends them to
// PowerLoom's run outputs endpoint, which numbers and places the tasks. The JSON file named by the first argument holds
// `{ commits: [{ context, task }] }`; the answer on stdout is one `{ outputs }` or `{ error }` per commit, in order.
interface CommitRequest {
  context: TaskCommitContext;
  task: CreatedTask;
}

async function main(): Promise<void> {
  const { commits } = JSON.parse(readFileSync(process.argv[2], "utf8")) as { commits: CommitRequest[] };
  const { db, pool } = createDb(undefined, { statementTimeoutMs: 0 });

  try {
    const answers = await Promise.all(commits.map((commit) => answerOf(db, commit)));

    console.log(JSON.stringify(answers));
  } finally {
    await pool.end();
  }
}

async function answerOf(db: PowerLoomDb, commit: CommitRequest): Promise<{ outputs: RunOutput[] } | { error: string }> {
  try {
    return { outputs: [...(await createdTaskOutputs(db, commit.context, [commit.task])), ...askedDependencyOutputs([commit.task])] };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
