import { NEW_TASK_VALUES, enabledRepos } from "@powerloom/core";
import { ACCEPT_ANY_FILE } from "@powerloom/attachments";
import { TaskForm } from "@powerloom/ui";
import { newTaskModelPicker } from "@/lib/newTaskModels";
import { getAgentConfig } from "@/lib/agentConfig";
import { loadCustomTaskTypes, userTaskTypes } from "@/lib/taskTypes";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { saveTaskAction } from "./actions";

export const dynamic = "force-dynamic";

// A new task belongs to the selected vault: its PBI, repositories and notes are the vault's.
export default async function NewTaskPage() {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New task" />;
  }

  const repos = (await enabledRepos(getDb(), vault)).map((row) => row.name);

  return (
    <>
      <Breadcrumbs crumbs={[{ label: "Tasks", href: "/tasks" }, { label: "New task" }]} />
      <h1>New task</h1>
      <TaskForm action={saveTaskAction} values={NEW_TASK_VALUES} types={await userTaskTypes()} customTypes={await loadCustomTaskTypes()} repos={repos} accept={ACCEPT_ANY_FILE} cancelHref="/tasks" showSchedule models={newTaskModelPicker(await getAgentConfig().list())} />
    </>
  );
}
