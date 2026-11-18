// One tool's calls in a period, with how many failed.
export interface ToolFailureCount {
  tool: string;
  calls: number;
  failed: number;
  /** When its latest failed call was made; null when none failed. */
  lastFailedAt: Date | null;
}
