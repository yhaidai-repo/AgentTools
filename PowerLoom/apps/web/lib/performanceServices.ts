import { PERFORMANCE_SERVICES, type PerformanceService } from "@powerloom/core";

// The performance charts' service switch (KI-038). "agent-runner" as the dashboard already writes it.
const LABELS: Record<PerformanceService, string> = {
  api: "API",
  web: "Management",
  flow: "Flow",
  config: "Configuration",
  mcp: "MCP",
  "agent-runner": "agent-runner",
  sandbox: "Sandbox service",
  sandboxes: "Sandboxes",
  browser: "Browser",
};

/** The title of a service's "in progress" chart; a service without one has no such chart. */
export const IN_PROGRESS_TITLES: Partial<Record<PerformanceService, string>> = {
  "agent-runner": "Runs in progress",
  mcp: "Requests in progress",
  sandboxes: "Sandboxes running",
};

/** Memory and CPU only: containers read from Docker, and the sandbox service, whose requests last as long as the commands they run. */
const WITHOUT_REQUESTS: PerformanceService[] = ["sandbox", "sandboxes", "browser"];

export function performanceServiceOf(key: string | undefined): PerformanceService {
  return PERFORMANCE_SERVICES.find((service) => service === key) ?? "api";
}

export function hasRequests(service: PerformanceService): boolean {
  return !WITHOUT_REQUESTS.includes(service);
}

/** The services with data, in the dashboard's order, and the chosen one even while it has none. */
export function performanceServiceOptions(withData: string[], chosen: PerformanceService): { key: string; label: string }[] {
  return PERFORMANCE_SERVICES.filter((service) => service === chosen || withData.includes(service)).map((service) => ({ key: service, label: LABELS[service] }));
}
