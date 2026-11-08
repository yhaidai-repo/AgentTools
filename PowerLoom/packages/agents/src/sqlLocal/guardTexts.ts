import { minutesSince, minutesUntil } from "./minutes";
import type { ActiveClaim } from "./models/ActiveClaim";
import type { ActivityGroup } from "./models/ActivityGroup";
import { untilText } from "./claimRequest";

export function runLabel(runId: number | null): string {
  return runId === null ? "chat" : `run ${runId}`;
}

export function claimHeldText(name: string, claim: ActiveClaim, now: Date): string {
  const note = claim.note ? `: ${claim.note}` : "";

  return `${name} is claimed by ${claim.owner} for another ${minutesUntil(claim.until, now)} min (until ${untilText(claim.until)})${note}.`;
}

export function claimBlocksText(name: string, claim: ActiveClaim, now: Date, action: string): string {
  return `${claimHeldText(name, claim, now)} A ${action} of it is refused while the claim holds: retry after the claim ends or once ${claim.owner} releases it (sql_local_release).`;
}

export function activityBlocksText(name: string, write: ActivityGroup, now: Date, windowMinutes: number, action: string): string {
  const ago = minutesSince(write.lastAt, now);
  const times = write.writes > 1 ? `, ${write.writes} times` : "";

  return `${write.agentId} (${runLabel(write.runId)}) changed ${name} ${ago} min ago (${write.tool}${times}). A ${action} of it would replace what that agent wrote, so it is refused: retry in about ${Math.max(1, windowMinutes - ago)} min, when ${windowMinutes} min have passed without writes of other agents.`;
}
