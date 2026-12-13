// What a run that starts fresh after an earlier run that stopped says first: the earlier run's staged work (comments it
// noted, tasks, drafts) is not in this run's draft, whatever its result or the task's notes name.
export const FRESH_START_NOTE = "This run starts fresh: nothing the last run staged was saved; comments it noted must be added again.";

export function withFreshStartNote(firstMessage: string): string {
  return ["<fresh-start>", FRESH_START_NOTE, "</fresh-start>", "", firstMessage].join("\n");
}
