import { randomUUID } from "node:crypto";
import { agentRun } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";
import type { AgentRunInfo } from "../models/AgentRunInfo";
import type { ConversationPlan } from "../resume/models/ConversationPlan";
import type { PreviousRun } from "../resume/models/PreviousRun";
import type { SessionLink } from "./models/SessionLink";

/** An agent session's conversation: its own new id (when the runtime keeps conversations), and for a follow-up the earlier agent session
 *  run it continues. Unlike a task's runs it doesn't look at the task's last run: an agent session has no task. */
export async function sessionPlan(deps: AgentDeps, info: AgentRunInfo, link: SessionLink): Promise<ConversationPlan> {
  if (!deps.runtimes.get(info.model.provider).conversations) {
    return { id: null, continues: null, skipped: null };
  }

  const id = randomUUID();

  if (!link.continues) {
    return { id, continues: null, skipped: null };
  }

  const [previous] = await deps.db.select().from(agentRun).where(eq(agentRun.id, link.continues.runId));

  return { id, continues: previous?.conversationId ? (previous as PreviousRun) : null, skipped: previous?.conversationId ? null : `run ${link.continues.runId} kept no conversation` };
}
