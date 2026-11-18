import type { RunScope } from "@/models/RunScope";
import type { TaskPill } from "@/models/TaskPill";

interface TaskSearchBoxProps {
  search: string;
  pill: TaskPill;
  range: string;
  scope: RunScope | null;
}

// The Tasks page's one search box: title and id, applied on Enter; the status and the period stay.
export function TaskSearchBox({ search, pill, range, scope }: TaskSearchBoxProps) {
  return (
    <form method="get" action="/tasks" className="task-search" role="search">
      {scope && <input type="hidden" name={scope.kind} value={scope.id} />}
      <input type="hidden" name="status" value={pill} />
      {range && <input type="hidden" name="range" value={range} />}
      <input type="search" name="q" defaultValue={search} placeholder="Search title or id" aria-label="Search tasks by title or id" size={22} />
    </form>
  );
}
