/** The runner's git (git(), guarded) for a cached repo, with settings and variables of the call's own. */
export type GitRunner = (args: string[], cwd: string, config?: string[], env?: Record<string, string>) => Promise<string>;
