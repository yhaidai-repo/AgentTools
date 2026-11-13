// What a worktree file tool answers: the text the agent reads, or why it could not do what it asked.
export type FileResult = { ok: true; text: string } | { ok: false; reason: string };
