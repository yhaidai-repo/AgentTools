import type { ClientSession } from "mongodb";

const UNKNOWN_RESULT = "UnknownTransactionCommitResult";
const ABORTED = "TransientTransactionError";

/**
 * Commits the transaction. Null when it committed. Otherwise the text to answer: a commit that failed after the server may have
 * applied it (a dropped connection, a timeout, an unknown result) is NOT "nothing changed", and telling the agent so makes it
 * run the call again and write twice. Only an error the server labels as an aborted transaction is a definite no.
 */
export async function commitProblem(session: Pick<ClientSession, "commitTransaction">): Promise<string | null> {
  try {
    await session.commitTransaction();

    return null;
  } catch (error) {
    return isDefinitelyAborted(error) ? `The transaction was aborted by the server and nothing was changed (${reasonOf(error)}). The call can be run again.` : unknownResultText(error);
  }
}

function isDefinitelyAborted(error: unknown): boolean {
  const labelled = error as { hasErrorLabel?: (label: string) => boolean };

  return labelled.hasErrorLabel?.(ABORTED) === true && labelled.hasErrorLabel?.(UNKNOWN_RESULT) !== true;
}

function unknownResultText(error: unknown): string {
  return `The commit did not finish (${reasonOf(error)}), so the result is UNKNOWN: the changes may or may not have been applied. Do not run the call again yet: read the documents with mongo_find first, then repeat only what is missing.`;
}

function reasonOf(error: unknown): string {
  return (error as Error).message?.trim().replace(/[.!?]$/, "") || "no reason given";
}
