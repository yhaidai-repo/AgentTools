// What the final page showed: its path and the expected texts that were not visible.
export interface EndStateProbe {
  path: string | null;
  missingText: string[];
}
