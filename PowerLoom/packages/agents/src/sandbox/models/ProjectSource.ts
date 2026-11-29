// A new project of the worktree as read: its text, or why it can't be restored.
export type ProjectSource = { path: string; text: string } | { path: string; refusal: string };
