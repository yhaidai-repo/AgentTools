import type { DevHubClient } from "@powerloom/devhub";
import { chatOwnerPrefix, runOwnerPrefix, stackOwner } from "./devHubTools";

type DevHubCalls = Pick<DevHubClient, "stacks" | "stop">;

// The end of a run (user decision 2026-10-13): the stacks the run started stop with it, one per DevHub project. A stack
// someone else started (a person at the console, another run) is left alone. Returns what happened for the runner's
// log; never throws.
export async function stopRunStack(client: DevHubCalls, runId: number): Promise<string | null> {
  return stopOwnedStack(client, stackOwner(runId));
}

// The end of a chat session (user decision 2026-10-24): the stacks it started stop with it, by its owner name.
export async function stopOwnedStack(client: DevHubCalls, owner: string): Promise<string | null> {
  return stopStacksOwnedBy(client, (candidate) => candidate === owner);
}

// The runner's start: a stack a run left behind (the runner stopped mid-run) is orphaned, unless its run is one the
// runner is running now (`liveOwners`, empty at a cold start).
export async function stopOrphanedStack(client: DevHubCalls, liveOwners: ReadonlySet<string> = new Set()): Promise<string | null> {
  return stopStacksOwnedBy(client, (owner) => owner.startsWith(runOwnerPrefix()) && !liveOwners.has(owner));
}

// The MCP server's start: no chat session survives a restart, so a stack a session left behind is orphaned.
export async function stopOrphanedChatStack(client: DevHubCalls): Promise<string | null> {
  return stopStacksOwnedBy(client, (owner) => owner.startsWith(chatOwnerPrefix()));
}

async function stopStacksOwnedBy(client: DevHubCalls, isOurs: (owner: string) => boolean): Promise<string | null> {
  const stacks = await client.stacks();

  if (!stacks.ok) {
    return null;
  }

  const ours = stacks.value.flatMap(({ project, phase, owner }) => (phase !== "idle" && owner !== null && isOurs(owner) ? [{ project, owner }] : []));
  const notes = await Promise.all(ours.map((stack) => stopStack(client, stack.owner, stack.project)));

  return notes.length > 0 ? notes.join("; ") : null;
}

async function stopStack(client: DevHubCalls, owner: string, project: string): Promise<string> {
  const stopped = await client.stop(owner, project);
  const stack = `the local stack of ${owner} (project ${project})`;

  return stopped.ok ? `stopped ${stack}` : `stopping ${stack} failed: ${stopped.message}`;
}
