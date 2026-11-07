// A DevHub runs one stack for one owner at a time. With several runs in one runner, the second run that needs a
// vault's DevHub waits for the first to end instead of failing against its stack (or stopping it). The browser is not
// leased: its service holds one case per owner, so parallel runs don't share it.
// The lease lives in the runner process: one runner owns every run's DevHub use (a chat session's stack is DevHub's
// own owner check, as before). Keyed by the DevHub's URL, so vaults sharing a DevHub share its lease.

import { KeyedLeases } from "./KeyedLeases";
import type { AgentDeps } from "./models/AgentDeps";
import type { DevHubAccess } from "./models/DevHubAccess";
import type { LeaseAnswer } from "./models/LeaseAnswer";
import type { LeaseWait } from "./models/LeaseWait";

// How long start_stack waits for another run's DevHub use to end before it answers with a refusal.
export const DEVHUB_LEASE_WAIT_MS = 5 * 60_000;

// The runner's lease on the DevHub for this run (start_stack), waited for while another run holds it; a
// chat session has no leases and keeps DevHub's own owner check.
export async function acquireDevHub(deps: AgentDeps, access: DevHubAccess, owner: string): Promise<LeaseAnswer> {
  return deps.devHubLeases ? deps.devHubLeases.acquire(access.url, owner, { signal: deps.stop }) : { ok: true };
}

export class DevHubLeases {
  private readonly leases = new KeyedLeases();

  holder(url: string): string | null {
    return this.leases.holder(url);
  }

  async acquire(url: string, owner: string, wait: LeaseWait = {}): Promise<LeaseAnswer> {
    const taken = await this.leases.acquire(url, owner, { ...wait, waitMs: wait.waitMs ?? DEVHUB_LEASE_WAIT_MS });

    return taken.ok ? taken : { ok: false, reason: this.refusal(url, taken.holder, taken.stopped) };
  }

  /** Frees every DevHub the owner holds (the run ended); a release by someone else is ignored. */
  release(owner: string): string[] {
    return this.leases.release(owner);
  }

  private refusal(url: string, holder: string, stopped: boolean): string {
    return stopped
      ? `The run was stopped while waiting for DevHub ${url}, in use by ${holder}.`
      : `DevHub ${url} is in use by ${holder} (its stack); it is free again when that run ends. Try again later, or finish without the local stack.`;
  }
}
