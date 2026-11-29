import { enabledRepos, readTaskSchedule } from "@powerloom/core";
import { loadCustomTaskTypes, scheduleTaskTypes } from "@/lib/taskTypes";
import { notFound } from "next/navigation";
import { TaskForm } from "@powerloom/ui";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { getDb } from "@/lib/db";
import { taskScheduleValues } from "@/lib/taskSchedules";
import { searchParentPbisAction } from "../../../pbis/actions";
import { saveTaskAction } from "../../new/actions";

export const dynamic = "force-dynamic";

// A schedule opens the task form it was saved with.
export default async function EditSchedulePage({ params }: { params: Promise<{ id: string }> }) {
  const schedule = await readTaskSchedule(getDb(), Number((await params).id));

  if (!schedule) {
    notFound();
  }

  const repos = (await enabledRepos(getDb(), schedule.vault)).map((row) => row.name);

  return (
    <>
      <Breadcrumbs crumbs={[{ label: "Tasks", href: "/tasks" }, { label: schedule.name }]} />
      <h1>Scheduled task: {schedule.name}</h1>
      <TaskForm action={saveTaskAction} values={taskScheduleValues(schedule)} types={await scheduleTaskTypes(schedule.taskType)} customTypes={await loadCustomTaskTypes()} repos={repos} cancelHref="/tasks" searchPbi={searchParentPbisAction} />
    </>
  );
}
