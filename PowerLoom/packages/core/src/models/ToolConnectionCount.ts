/** The calls a tool made to one connection (a resource Settings names, and its server/database or account) in a period. */
export interface ToolConnectionCount {
  tool: string;
  kind: string;
  resource: string;
  target: string;
  calls: number;
}
