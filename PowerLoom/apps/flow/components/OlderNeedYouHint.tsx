import Link from "next/link";
import { tasksUrl } from "@powerloom/ui";
import type { RunScope } from "@/models/RunScope";
import type { TaskPill } from "@/models/TaskPill";

interface OlderNeedYouHintProps {
  /** Items that wait on you before the chosen period starts. */
  count: number;
  /** The widest period the switch offers; null when the chosen one already is it. */
  widerRange: string | null;
  pill: TaskPill;
  search: string;
  scope: RunScope | null;
}

// "2 older items need you · Show": under the pills when something that waits on you is older than the period. Show only
// widens the period (the switch shows it), so the person can set it back.
export function OlderNeedYouHint({ count, widerRange, pill, search, scope }: OlderNeedYouHintProps) {
  if (count === 0 || widerRange === null) {
    return null;
  }

  const scopeParams: Record<string, string> = scope ? { [scope.kind]: scope.id } : {};

  return (
    <p className="older-hint">{count} older {count === 1 ? "item needs" : "items need"} you · <Link href={tasksUrl({ status: pill, range: widerRange, q: search }, scopeParams)}>Show</Link></p>
  );
}
