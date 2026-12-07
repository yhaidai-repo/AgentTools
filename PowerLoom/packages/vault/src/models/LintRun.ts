import type { LintedFile } from "./LintedFile";

// What one CLI command checked, or why it could not be run as asked.
export type LintRun = { files: LintedFile[] } | { problem: string };
