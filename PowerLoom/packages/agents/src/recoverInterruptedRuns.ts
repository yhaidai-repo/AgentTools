import { recoverInterruptedVia } from "./tasks/taskStatusApi";

// At startup: runs still `running` belonged to a process that is gone. PowerLoom fails them visibly and puts their tasks back, so
// the dispatcher hands them out again. Returns the released tasks (the caller tells PowerLoom their runs ended). A task in
// `liveTaskIds` (the runner is running it now) keeps its run; at a cold start there is none.
export async function recoverInterruptedRuns(powerloomUrl: string, liveTaskIds: Iterable<string> = []): Promise<string[]> {
  const released = await recoverInterruptedVia(powerloomUrl, [...liveTaskIds]);

  if (released.length > 0) {
    console.error(`recovered interrupted run(s); ${released.length} task(s) back to open`);
  }

  return released;
}

const RECOVERY_ATTEMPTS = 5;
const RECOVERY_FIRST_DELAY_MS = 1000;
const RECOVERY_MAX_DELAY_MS = 8000;

// The runner may start before PowerLoom answers: the recovery is tried a few times with a growing pause, and when PowerLoom still
// doesn't answer it is logged and the runner goes on with its other start-up work (the next start recovers what is left).
export async function recoverInterruptedRunsWithRetry(powerloomUrl: string, liveTaskIds: Iterable<string> = [], sleep: (ms: number) => Promise<void> = pause): Promise<string[]> {
  const live = [...liveTaskIds];
  let delay = RECOVERY_FIRST_DELAY_MS;

  for (let attempt = 1; attempt <= RECOVERY_ATTEMPTS; attempt++) {
    try {
      return await recoverInterruptedRuns(powerloomUrl, live);
    } catch (error) {
      console.error(`recovering the interrupted runs failed (attempt ${attempt} of ${RECOVERY_ATTEMPTS}): ${error instanceof Error ? error.message : String(error)}`);
    }

    if (attempt < RECOVERY_ATTEMPTS) {
      await sleep(delay);
      delay = Math.min(delay * 2, RECOVERY_MAX_DELAY_MS);
    }
  }

  return [];
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
