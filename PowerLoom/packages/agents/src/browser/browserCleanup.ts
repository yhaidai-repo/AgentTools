import type { BrowserClient } from "@powerloom/browser";
import { CHAT_OWNER_PREFIX, RUN_OWNER_PREFIX, stackOwner } from "../devHubTools";

type BrowserCalls = Pick<BrowserClient, "listCases" | "closeCase">;

// The browser case a run opened closes with the run, so its recording is written; another owner's case is left alone.
// Returns what happened for the host's log; never throws.
export async function closeRunBrowser(client: BrowserCalls, runId: number): Promise<string | null> {
  return closeOwnedBrowser(client, stackOwner(runId));
}

// The end of a chat session: its case closes by its owner name.
export async function closeOwnedBrowser(client: BrowserCalls, owner: string): Promise<string | null> {
  return closeCasesWhere(client, (candidate) => candidate === owner);
}

// The runner's start: no run is in progress, so a case a run left behind (the runner stopped mid-run) is orphaned.
export async function closeOrphanedBrowser(client: BrowserCalls): Promise<string | null> {
  return closeCasesWhere(client, (owner) => owner.startsWith(RUN_OWNER_PREFIX));
}

// The MCP server's start: no chat session survives a restart, so a case a session left behind is orphaned.
export async function closeOrphanedChatBrowser(client: BrowserCalls): Promise<string | null> {
  return closeCasesWhere(client, (owner) => owner.startsWith(CHAT_OWNER_PREFIX));
}

async function closeCasesWhere(client: BrowserCalls, isOurs: (owner: string) => boolean): Promise<string | null> {
  const cases = await client.listCases();

  if (!cases.ok) {
    return null;
  }

  const notes = await Promise.all(cases.value.filter((open) => isOurs(open.owner)).map((open) => closeCase(client, open.owner)));

  return notes.length > 0 ? notes.join("; ") : null;
}

async function closeCase(client: BrowserCalls, owner: string): Promise<string> {
  const closed = await client.closeCase(owner);

  return closed.ok ? `closed the browser case of ${owner}` : `closing the browser case of ${owner} failed: ${closed.message}`;
}
