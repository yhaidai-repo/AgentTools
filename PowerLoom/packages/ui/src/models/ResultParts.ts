// A run result's Markdown split for reading: the short first block shown at once, and the rest (logs, the acceptance table, long notes) for the Details fold.
export interface ResultParts {
  summary: string;
  details: string;
}
