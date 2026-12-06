import type { ReportTarget } from "./models/ReportTarget";

/** Where this service's sampler posts, or null when it shouldn't: PERFORMANCE_METRICS=off, or no POWERLOOM_URL. */
export function reportTargetOf(env: NodeJS.ProcessEnv): ReportTarget | null {
  const isOff = env.PERFORMANCE_METRICS?.trim().toLowerCase() === "off";
  const url = env.POWERLOOM_URL?.trim();

  if (isOff || !url) {
    return null;
  }

  return { url, token: env.POWERLOOM_SERVICE_TOKEN?.trim() ?? "" };
}
