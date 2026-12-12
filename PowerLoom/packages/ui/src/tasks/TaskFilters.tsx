import type { TaskBucket } from "@powerloom/core/src/models/TaskBucket";
import type { TaskFilter } from "@powerloom/core/src/models/TaskFilter";
import Link from "next/link";
import { LinkPicker } from "../components/LinkPicker";
import { SegLinks } from "../components/SegLinks";
import { kindTag } from "../lib/taskLooks";
import { tasksUrl } from "../lib/tasksUrl";
import { PbiFilterField } from "./PbiFilterField";
import { TaskSearchBox } from "./TaskSearchBox";

// "For you" leads the row, before All: it is what the page is for.
const BUCKETS: { key: TaskBucket; label: string }[] = [
  { key: "open", label: "Open" },
  { key: "held", label: "Held" },
  { key: "done", label: "Done" },
  { key: "cancelled", label: "Cancelled" },
];

interface TaskFiltersProps {
  filter: TaskFilter;
  total: number;
  buckets: Map<string, number>;
  kinds: Map<string, number>;
  /** The periods the switch offers; none leaves the switch out (a list that has its own start). */
  periods: { key: string; label: string }[];
  /** What the app keeps in the address beside the filters (the Flow app's ?flow= or ?execution=). */
  scope?: Record<string, string>;
}

// The filters as pills with counts (user decision 2026-10-18): what the task waits for (For you first), its kind, the
// period, and the PBI. Everything lives in the URL; a change goes back to page 1.
export function TaskFilters({ filter, total, buckets, kinds, periods, scope = {} }: TaskFiltersProps) {
  const keep = { kind: filter.kind, pbi: filter.pbi, range: filter.range, size: filter.size, q: filter.q };
  const link = (change: Partial<TaskFilter>) => tasksUrl({ ...keep, ...change }, scope);

  return (
    <>
      <div className="backlog-bar">
        <nav className="status-pills" aria-label="Filter by status">
          {(buckets.has("you") || filter.status === "you") && <Pill href={link({ status: "you" })} on={filter.status === "you"} label="For you" count={buckets.get("you") ?? 0} warm />}
          <Pill href={link({ status: "all" })} on={filter.status === "all"} label="All" count={total} />
          {BUCKETS.filter((bucket) => buckets.has(bucket.key) || filter.status === bucket.key).map((bucket) => <Pill key={bucket.key} href={link({ status: bucket.key })} on={filter.status === bucket.key} label={bucket.label} count={buckets.get(bucket.key) ?? 0} />)}
        </nav>
        <span className="sync-line">
          {periods.length > 0 && <SegLinks name="range" value={filter.range} options={periods} path="/tasks" keep={{ ...scope, status: filter.status, kind: filter.kind, pbi: filter.pbi }} small />}
        </span>
      </div>
      <div className="backlog-bar">
        <KindPicker filter={filter} kinds={kinds} link={link} />
        <PbiFilterField filter={filter} scope={scope} />
        <TaskSearchBox search={filter.q} hidden={{ ...scope, status: filter.status, kind: filter.kind, pbi: filter.pbi, range: filter.range }} />
      </div>
    </>
  );
}

// Many kinds don't fit a row of pills: one dropdown lists them with their counts.
function KindPicker({ filter, kinds, link }: { filter: TaskFilter; kinds: Map<string, number>; link: (change: Partial<TaskFilter>) => string }) {
  const choices = [
    { key: "", label: "All kinds", href: link({ status: filter.status, kind: "" }) },
    ...[...kinds.entries()].map(([kind, count]) => ({ key: kind, label: `${kindTag(kind).label} · ${count}`, href: link({ status: filter.status, kind }) })),
  ];

  return <LinkPicker label="Kind" value={filter.kind} choices={choices} />;
}

function Pill({ href, on, label, count, warm = false }: { href: string; on: boolean; label: string; count?: number; warm?: boolean }) {
  const classes = ["status-pill", on ? "on" : "", warm ? "for-you-pill" : ""].filter(Boolean).join(" ");

  return <Link href={href} className={classes}>{label}{count !== undefined && <b>{count}</b>}</Link>;
}
