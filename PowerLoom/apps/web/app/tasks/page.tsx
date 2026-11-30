import { listVaultTaskSchedules, readScheduleZone, taskFilterOf } from "@powerloom/core";
import { TaskListView } from "@powerloom/ui";
import Link from "next/link";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NoVault } from "@/components/NoVault";
import { RememberFilters } from "@/components/RememberFilters";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { GRID_REFRESH_MS } from "@/lib/gridRefresh";
import { rangeOptions } from "@/lib/ranges";
import { rememberedParams } from "@/lib/rememberedFilters";
import { loadTaskList } from "@/lib/taskList";
import { taskHrefs } from "@/lib/taskHrefs";
import { ScheduleTable } from "./ScheduleTable";
import { TaskSelectionForm } from "./TaskSelectionForm";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ kind?: string; status?: string; pbi?: string; range?: string; page?: string; size?: string }>;

// All tasks, questions and findings of the vault, including those of no PBI (e.g. tech-writer tasks for drafts captured
// in chat): what waits on you first, then the latest change (user decisions 2026-10-18); schedules below the list.
export default async function TasksPage({ searchParams }: { searchParams: SearchParams }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Tasks" />;
  }

  const filter = taskFilterOf(await rememberedParams("/tasks", await searchParams));
  const rows = await loadTaskList(filter, vault);

  return (
    <>
      <div className="page-head">
        <h1>Tasks</h1>
        <AutoRefresh active intervalMs={GRID_REFRESH_MS} />
        <Link className="button page-action" href="/tasks/new">New item</Link>
      </div>
      <RememberFilters vault={vault} />
      <TaskListView rows={rows} filter={filter} hrefs={taskHrefs} periods={rangeOptions()} SelectionForm={TaskSelectionForm} />
      <div className="section-label">Scheduled tasks</div>
      <ScheduleTable schedules={await listVaultTaskSchedules(getDb(), vault)} zone={await readScheduleZone(getDb(), vault)} />
    </>
  );
}
