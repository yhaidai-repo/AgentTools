import type { DevHubState } from "./models/DevHubState";
import type { DevHubView } from "./models/DevHubView";

type DevHubWhere = Pick<DevHubView, "url" | "installationUrl" | "ownUrl">;

const PROBE_TIMEOUT_MS = 2_000;
const START_BY_HAND = "run DevHub/Start-DevHub.ps1 in the AgentTools repo";

// Asks DevHub's /health, without a token: any answer, a refusal included, means it runs; no connection means it doesn't.
export async function isDevHubAnswering(url: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    await fetcher(`${url.replace(/\/+$/, "")}/health`, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS), cache: "no-store" });

    return true;
  } catch {
    return false;
  }
}

/** The state of the DevHub a vault would use: running, installed but not running, or not installed on this PC at all. */
export async function loadDevHubState(where: DevHubWhere, fetcher: typeof fetch = fetch): Promise<DevHubState> {
  return devHubStateOf(where, await isDevHubAnswering(where.url, fetcher));
}

export function devHubStateOf(where: DevHubWhere, isRunning: boolean): DevHubState {
  if (isRunning) {
    return { kind: "running", headline: `DevHub is running at ${devHubBrowserUrl(where.url)}.`, howToStart: null };
  }

  if (where.installationUrl !== null) {
    return { kind: "not-running", headline: "DevHub isn't running.", howToStart: `It was installed with PowerLoom, which starts it at logon. Start it now: run "Start-ScheduledTask -TaskName 'PowerLoom DevHub'" in PowerShell, or ${START_BY_HAND}.` };
  }

  if (where.ownUrl !== "") {
    return { kind: "not-running", headline: `DevHub isn't running at ${where.ownUrl}.`, howToStart: `Start it: ${START_BY_HAND}.` };
  }

  return { kind: "not-installed", headline: "DevHub isn't installed on this PC.", howToStart: `Install it with scripts/install.ps1 (add devhub to -Apps), or ${START_BY_HAND} and enter its URL and token below.` };
}

// The saved URL is the agent-runner's, from inside Docker; DevHub listens on this PC's loopback address only, which is
// where the browser reaches it.
export function devHubBrowserUrl(url: string): string {
  try {
    const parsed = new URL(url);

    if (parsed.hostname === "host.docker.internal") {
      parsed.hostname = "127.0.0.1";
    }

    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  } catch {
    return url;
  }
}
