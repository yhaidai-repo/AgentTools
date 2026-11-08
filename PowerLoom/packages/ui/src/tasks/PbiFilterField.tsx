import type { TaskFilter } from "@powerloom/core/src/models/TaskFilter";
import { UPDATED_FIRST } from "../lib/tasksUrl";

// The PBI filter: any, "none" (items without a PBI) or a PBI's id; applies on Enter, the other filters stay.
export function PbiFilterField({ filter, scope }: { filter: TaskFilter; scope: Record<string, string> }) {
  return (
    <form method="get" action="/tasks" className="pbi-filter">
      {Object.entries(scope).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <input type="hidden" name="status" value={filter.status} />
      <input type="hidden" name="kind" value={filter.kind} />
      <input type="hidden" name="range" value={filter.range} />
      {!filter.youFirst && <input type="hidden" name="sort" value={UPDATED_FIRST} />}
      <input name="pbi" defaultValue={filter.pbi} placeholder="PBI: any, none or an id" aria-label="PBI" size={22} />
    </form>
  );
}
