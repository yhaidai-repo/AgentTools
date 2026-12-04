import type { PowerLoomDb } from "@powerloom/db";
import { ownedRecordsDb } from "@powerloom/core/src/testing/ownedRecordsDb";

export const OWNED_TASK = { id: "RT-1-001", kind: "research", status: "done", priority: null, title: "A task", pbiId: null, parentId: null, body: "canary", resolution: null, data: null, createdAt: new Date(0), closedAt: null, attachments: [], results: [] };

/** A database holding one task: the ref ownership check (the query that ends in limit(1)) finds it when `owned`, and
 *  every other query reads the task, so a ref_read answers the task only when the caller's vault owns it. */
export function ownedTaskDb(owned: boolean): PowerLoomDb {
  const query: Record<string, unknown> = {
    from: () => query,
    where: () => query,
    limit: async () => (owned ? [{ id: OWNED_TASK.id }] : []),
    then: (resolve: (rows: unknown[]) => unknown) => resolve([OWNED_TASK]),
  };

  return { select: () => query } as unknown as PowerLoomDb;
}

/** The same task, owned by `ownerVault`: the ownership check finds it only when it asks for that vault. The database's
 *  active vaults are work, personal and other. */
export function vaultOwnedTaskDb(ownerVault: string): PowerLoomDb {
  return ownedRecordsDb({ [OWNED_TASK.id]: ownerVault }, [OWNED_TASK], ["other", "personal", "work"]);
}
