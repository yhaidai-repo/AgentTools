/** An agent as the New task forms see it: the task types it takes, and whether it is enabled. */
export interface TypeTaker {
  id: string;
  enabled: boolean;
  handles: readonly string[];
}
