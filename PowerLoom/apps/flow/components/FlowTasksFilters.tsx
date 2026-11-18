import Link from "next/link";
import { SegLinks, tasksUrl } from "@powerloom/ui";
import type { RunScope } from "@/models/RunScope";
import type { TaskPill } from "@/models/TaskPill";
import { OlderNeedYouHint } from "./OlderNeedYouHint";
import { ScopeChip } from "./ScopeChip";
import { TaskSearchBox } from "./TaskSearchBox";

const PILLS: { key: TaskPill; label: string }[] = [
  { key: "you", label: "For you" },
  { key: "all", label: "All" },
  { key: "done", label: "Done" },
  { key: "cancelled", label: "Cancelled" },
];

interface FlowTasksFiltersProps {
  pill: TaskPill;
  /** Entries per pill. */
  counts: ReadonlyMap<TaskPill, number>;
  /** The text the list is searched for; empty for none. */
  search: string;
  /** Items that wait on you before the period starts. */
  olderYou: number;
  range: string;
  /** The periods the switch offers; none for an execution, which lists from its own start. */
  periods: { key: string; label: string }[];
  scope: RunScope | null;
}

// The Tasks page's one filter line: the scope chip, the status pills with their counts, the search box and the period switch, and under them the hint about older items for you.
export function FlowTasksFilters({ pill, counts, search, olderYou, range, periods, scope }: FlowTasksFiltersProps) {
  const scopeParams: Record<string, string> = scope ? { [scope.kind]: scope.id } : {};

  const widest = periods.at(-1)?.key ?? null;

  return (
    <>
      <div className="backlog-bar">
        {scope && <ScopeChip kind={scope.kind} label={scope.label} clearHref={tasksUrl({ status: pill })} />}
        <nav className="status-pills" aria-label="Filter by status">
          {PILLS.map((choice) => <Link key={choice.key} href={tasksUrl({ status: choice.key, range, q: search }, scopeParams)} className={pillClass(choice.key, pill)}>{choice.label}<b>{counts.get(choice.key) ?? 0}</b></Link>)}
        </nav>
        <TaskSearchBox search={search} pill={pill} range={range} scope={scope} />
        {periods.length > 0 && <span className="sync-line"><SegLinks name="range" value={range} options={periods} path="/tasks" keep={{ ...scopeParams, status: pill, q: search }} small /></span>}
      </div>
      <OlderNeedYouHint count={olderYou} widerRange={widest !== range ? widest : null} pill={pill} search={search} scope={scope} />
    </>
  );
}

function pillClass(key: TaskPill, chosen: TaskPill): string {
  return ["status-pill", key === chosen ? "on" : "", key === "you" ? "for-you-pill" : ""].filter(Boolean).join(" ");
}
