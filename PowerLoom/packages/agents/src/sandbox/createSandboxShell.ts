import { SandboxFiles } from "./SandboxFiles";
import { SandboxShell } from "./SandboxShell";
import type { RunSandboxHandle } from "./RunSandboxHandle";
import type { SandboxedRun } from "./models/SandboxedRun";
import { runOwnerPrefix } from "../devHubTools";

// The sandbox outlives the run by this much at most when nothing removes it (the service's own clock).
const TTL_MARGIN_MINUTES = 10;
const MS_PER_MINUTE = 60_000;
// The only variables a shell call gets besides the sandbox's own: the commit identity and GSD's settings.
const CALL_VARIABLE = /^(?:GIT_AUTHOR_NAME|GIT_AUTHOR_EMAIL|GIT_COMMITTER_NAME|GIT_COMMITTER_EMAIL|GSD_[A-Z0-9_]+)$/;

/** The shell host of a run: its commands run in the run's sandbox, named for the run (`powerloom-run-<id>`), which the runner removes when the run ends. */
export function createSandboxShell(handle: RunSandboxHandle, run: SandboxedRun): SandboxShell {
  identify(handle, run);

  return new SandboxShell(handle, Object.fromEntries(Object.entries(run.env ?? {}).filter(([name]) => CALL_VARIABLE.test(name))));
}

/** The file host of a run: its file tools work in the same sandbox as its commands (the first of the two to be created names it). */
export function createSandboxFiles(handle: RunSandboxHandle, run: SandboxedRun): SandboxFiles {
  identify(handle, run);

  return new SandboxFiles(handle);
}

function identify(handle: RunSandboxHandle, run: SandboxedRun): void {
  handle.identify({ owner: `${runOwnerPrefix()}${run.runId}`, ttlMinutes: Math.ceil(run.limits.timeoutMs / MS_PER_MINUTE) + TTL_MARGIN_MINUTES });
}
