/** The services in PowerLoom's performance history, in the dashboard's order: the API's fixed list (PerformanceServices). */
export const PERFORMANCE_SERVICES = ["api", "web", "flow", "config", "mcp", "agent-runner", "sandbox", "sandboxes", "browser"] as const;

export type PerformanceService = (typeof PERFORMANCE_SERVICES)[number];
