import Link from "next/link";
import { SegLinks, tasksUrl } from "@powerloom/ui";
import type { RunScope } from "@/models/RunScope";
import type { TaskPill } from "@/models/TaskPill";
import { ScopeChip } from "./ScopeChip";

const PILLS: { key: TaskPill; label: string }[] = [
  { key: "you", label: "For you" },
  { key: "all", label: "All" },
  { key: "done", label: "Done" },
  { key: "cancelled", label: "Cancelled" },
];

interface FlowTasksFiltersProps {
  pill: TaskPill;
  /** Steps per pill. */
  counts: ReadonlyMap<TaskPill, number>;
  range: string;
  /** The periods the switch offers; none for an execution, which lists from its own start. */
  periods: { key: string; label: string }[];
  scope: RunScope | null;
}

// The Tasks page's one filter line: the scope chip, the status pills with their step counts and the period switch.
export function FlowTasksFilters({ pill, counts, range, periods, scope }: FlowTasksFiltersProps) {
  const scopeParams: Record<string, string> = scope ? { [scope.kind]: scope.id } : {};

  return (
    <div className="backlog-bar">
      {scope && <ScopeChip kind={scope.kind} label={scope.label} clearHref={tasksUrl({ status: pill })} />}
      <nav className="status-pills" aria-label="Filter by status">
        {PILLS.map((choice) => <Link key={choice.key} href={tasksUrl({ status: choice.key, range }, scopeParams)} className={pillClass(choice.key, pill)}>{choice.label}<b>{counts.get(choice.key) ?? 0}</b></Link>)}
      </nav>
      {periods.length > 0 && <span className="sync-line"><SegLinks name="range" value={range} options={periods} path="/tasks" keep={{ ...scopeParams, status: pill }} small /></span>}
    </div>
  );
}

function pillClass(key: TaskPill, chosen: TaskPill): string {
  return ["status-pill", key === chosen ? "on" : "", key === "you" ? "for-you-pill" : ""].filter(Boolean).join(" ");
}
