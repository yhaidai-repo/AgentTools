import { localItem, type PowerLoomDb } from "@powerloom/db";
import { inArray } from "drizzle-orm";
import { claimOpenItemsVia } from "./autoCoordinationApi";
import type { AutoCoordinationTarget } from "./models/AutoCoordinationTarget";
import type { OpenItem } from "./models/OpenItem";
import { openItemsBlock } from "./openItemsBlock";

// The run of an Auto orchestrated flow's entry, its Coordinator (user decision 2026-11-26): it is shown what waits in its execution when
// it begins and resolves it with resolve_item in a person's place. Built only for such a run; PowerLoom checks each call again from stored
// data. A run that can't claim the list (refused, failed or unreachable) ends here as failed, before its agent starts: without the list
// and the tool it could only spend money.
export class AutoCoordination {
  private constructor(
    readonly target: AutoCoordinationTarget,
    private readonly executionId: string,
    private readonly items: OpenItem[],
  ) {}

  static async open(db: PowerLoomDb, target: AutoCoordinationTarget, executionId: string): Promise<AutoCoordination> {
    const claimed = await claimedItems(target);
    const texts = await readTexts(db, claimed.map((item) => item.id));

    return new AutoCoordination(target, executionId, claimed.map((item) => ({ ...item, ...texts.get(item.id) ?? { body: null, data: null } })));
  }

  /** The first message's block of what waits; empty when nothing does. */
  block(): string {
    return openItemsBlock(this.executionId, this.items);
  }
}

async function claimedItems(target: AutoCoordinationTarget) {
  const claimed = await claimOpenItemsVia(target);

  if (!claimed.ok) {
    throw new Error(`The Coordinator's run couldn't claim the open items of its flow execution: ${claimed.error}`);
  }

  return claimed.value;
}

async function readTexts(db: PowerLoomDb, ids: string[]): Promise<Map<string, Pick<OpenItem, "body" | "data">>> {
  if (ids.length === 0) {
    return new Map();
  }

  const rows = await db.select({ id: localItem.id, body: localItem.body, data: localItem.data }).from(localItem).where(inArray(localItem.id, ids));

  return new Map(rows.map((row) => [row.id, { body: row.body, data: row.data }]));
}
