import { PostgresAgentConfigStore } from "@agenttools/config";
import { loadItemPage as loadItemPageOf, loadResult as loadResultOf, type AgentResult, type ItemPage, type ResultKind } from "@powerloom/core";
import { getDb, getPool } from "./db";
import { loadSkillCatalog } from "./skills";

// One item as its page shows it: the item with its uploads, runs and findings, its hand-off and its result sets, and the
// current values behind the controls of a person's task (agents and the skill folders).
export function loadItemPage(itemId: string): Promise<ItemPage | null> {
  return loadItemPageOf(getDb(), itemId, { agents: new PostgresAgentConfigStore(getPool()), skillCatalog: async () => (await loadSkillCatalog()).skills });
}

// One result version's content, loaded only when it is shown; null when it is no longer stored.
export function loadResult(kind: ResultKind, id: string): Promise<AgentResult | null> {
  return loadResultOf(getDb(), kind, id);
}
