import { TaskForm } from "@powerloom/ui";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { newTaskFormProps } from "./newTaskFormProps";

export const dynamic = "force-dynamic";

// A new task belongs to the selected vault: its PBI, repositories and notes are the vault's.
export default async function NewTaskPage() {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New task" />;
  }

  return (
    <>
      <Breadcrumbs crumbs={[{ label: "Tasks", href: "/tasks" }, { label: "New task" }]} />
      <h1>New task</h1>
      <TaskForm {...await newTaskFormProps(vault)} />
    </>
  );
}
