import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { NewItem } from "../../pbis/new/NewItem";

export const dynamic = "force-dynamic";

// The Tasks page's New item is Management's New item form opened on Task, as Flow's is: a new task belongs to the selected vault
// (its PBI, repositories and notes are the vault's).
export default async function NewTaskPage() {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New item" />;
  }

  return <NewItem vault={vault} startsAsTask cancelHref="/tasks" listCrumb={{ label: "Tasks", href: "/tasks" }} />;
}
