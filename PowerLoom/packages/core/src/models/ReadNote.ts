// Reads one note of a vault by its path in the vault; null when there is none.
export type ReadNote = (path: string) => Promise<string | null>;
