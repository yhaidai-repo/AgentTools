import type { TaskRow } from "@powerloom/core/src/models/TaskRow";
import type { TaskHrefs } from "../models/TaskHrefs";
import { SelectAll } from "../components/SelectAll";
import { TaskRowView } from "./TaskRowView";

// A select column and four columns, like the Backlog: the facts of a task go on a quiet line under its title. Human work is warm, and while
// it waits on you its row has an amber edge (user request 2026-10-18).
export function TaskTable({ rows, hrefs }: { rows: TaskRow[]; hrefs: TaskHrefs }) {
  return (
    <div className="panel task-table">
      <table className="data-table">
        <thead>
          <tr><th className="col-select"><SelectAll name="taskId" /></th><th className="col-id">ID</th><th>Task</th><th className="col-state">Status</th><th className="col-updated num">Updated</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => <TaskRowView key={row.id} row={row} hrefs={hrefs} />)}
        </tbody>
      </table>
    </div>
  );
}
