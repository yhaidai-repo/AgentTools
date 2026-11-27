// One of a skill's files opened on its page: its text, or why it isn't shown.
export type SkillFileView = { path: string; text: string; note: null } | { path: string; text: null; note: string };
