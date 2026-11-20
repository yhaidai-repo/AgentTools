import { agentRun, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, ne } from "drizzle-orm";

const PULL_REQUESTS_STAGE = "pull-requests";
const ERROR_LIMIT = 300;
const OUTCOME_WORDS: Record<string, string> = { success: "succeeded", "no-op": "did nothing (Azure DevOps isn't set up for the vault)" };

export interface PullRequestCheckRun {
  outcome: string;
  startedAt: Date;
  endedAt: Date | null;
  error: string | null;
}

/** The newest finished Azure DevOps pull request check of the vault, recorded as a run (the Runs page; its `input` is the vault; the
 *  GitHub check records no run), or null when none finished yet. */
export async function readLastPullRequestCheck(db: PowerLoomDb, vault: string): Promise<PullRequestCheckRun | null> {
  const [row] = await db
    .select({ outcome: agentRun.outcome, startedAt: agentRun.startedAt, endedAt: agentRun.endedAt, error: agentRun.error })
    .from(agentRun)
    .where(and(eq(agentRun.stage, PULL_REQUESTS_STAGE), eq(agentRun.input, vault), ne(agentRun.outcome, "running")))
    .orderBy(desc(agentRun.startedAt))
    .limit(1);

  return row ?? null;
}

/** One sentence for the answer: when the last Azure DevOps check ended and how, with the error when it failed. */
export function describeLastPullRequestCheck(run: PullRequestCheckRun | null): string {
  if (run === null) {
    return "No earlier Azure DevOps check on record.";
  }

  const at = (run.endedAt ?? run.startedAt).toISOString();

  if (run.outcome === "failed") {
    return `The last Azure DevOps check FAILED at ${at}: ${(run.error ?? "no error recorded").slice(0, ERROR_LIMIT)} (logs_read has the details).`;
  }

  return `The last Azure DevOps check ${OUTCOME_WORDS[run.outcome] ?? `ended ${run.outcome}`} at ${at}.`;
}
