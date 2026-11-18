import type { RepoBuildCommands } from "@powerloom/core";

const CODING_RUNS = "The next coding run on this repo builds and tests with them.";
const REVIEW_CHECKS = "Reviews run the checks when the Better Review agent's Config grants Run compiler and analyzer checks.";

/** What the Repositories form says after a save: coding runs use build and test today; the review checks are run by a review whose agent is granted them. */
export function savedCommandsMessage(commands: RepoBuildCommands): string {
  const hasCoding = Boolean(commands.build || commands.test);
  const hasChecks = commands.checks.length > 0;

  if (hasCoding) {
    return hasChecks ? `Saved. ${CODING_RUNS} ${REVIEW_CHECKS}` : `Saved. ${CODING_RUNS}`;
  }

  return hasChecks ? `Saved. ${REVIEW_CHECKS}` : "Saved. No commands: runs keep the usual dotnet and npm ones.";
}
