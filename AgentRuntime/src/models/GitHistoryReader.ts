/** Runs `git <args>` where a branch's history is read and answers its output. */
export type GitHistoryReader = (args: string[]) => Promise<string>;
