// One actor's successful writes of one kind to a server within the window.
export interface ActivityGroup {
  agentId: string;
  runId: number | null;
  tool: string;
  writes: number;
  lastAt: Date;
}
