import type { OutsideToolResult } from "../models/OutsideToolResult";
import { activeClaim } from "./activeClaim";
import { recentWrites } from "./activityQuery";
import { activityBlocksText, claimBlocksText } from "./guardTexts";
import { minutesBefore } from "./minutes";
import type { Actor } from "./models/Actor";
import type { SqlLocalEnvironment } from "./models/SqlLocalEnvironment";

// Writes do not wait for one another (SQL Server's locks see to them), but a call that replaces or removes the data of a
// server must not do it under another agent: it is refused while another owner holds a claim on the server, or another
// actor has written to it within the window. `action` names the call in the refusal ("restore", "reset", "removal").
//
// The actor is the agent id plus the run id of the log row. A chat has no run id, so all chats of one agent are one actor
// here: one chat session does not guard against another of the same agent. The claim, which names the owner (run or chat
// session), is what tells chats apart.
export async function guardReplacement(env: SqlLocalEnvironment, instance: string, action: string): Promise<OutsideToolResult | null> {
  const now = env.options.now();
  const claim = await activeClaim(env, instance);

  if (claim && claim.owner !== env.context.owner) {
    return refused(claimBlocksText(instance, claim, now, action));
  }

  const window = env.options.activityWindowMinutes;
  const writes = await recentWrites(env.deps.db, { vault: env.context.vault, instance, since: minutesBefore(now, window), exclude: actorOf(env) });

  return writes.length > 0 ? refused(activityBlocksText(instance, writes[0], now, window, action)) : null;
}

export function actorOf(env: SqlLocalEnvironment): Actor {
  return { agentId: env.context.agentId, runId: env.context.runId };
}

function refused(message: string): OutsideToolResult {
  return { text: message, isError: true, refusal: message };
}
