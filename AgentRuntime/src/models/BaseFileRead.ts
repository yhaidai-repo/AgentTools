/** A file read from a branch of the shared clone: its text, or why it was not read. */
export type BaseFileRead = { found: true; text: string } | { found: false; reason: string };
