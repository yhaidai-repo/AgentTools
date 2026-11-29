import { ACCEPT_ANY_FILE } from "@powerloom/attachments";
import { NewPbiForm } from "@powerloom/ui";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { newTaskFormProps } from "../../tasks/new/newTaskFormProps";
import { createPbiServerAction, searchParentPbisAction } from "../actions";

export const dynamic = "force-dynamic";

// A PBI created in PowerLoom (user decision 2026-10-06): for a vault without an ADO integration, or for work ADO doesn't
// track. It joins the selected vault's backlog like a synced one. The page is New item (the Item pills choose a PBI, a bug or
// a task), titled and footed as Flow's.
export default async function NewPbiPage() {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New item" />;
  }

  const task = await newTaskFormProps(vault);

  return <NewPbiForm action={createPbiServerAction} searchParent={searchParentPbisAction} accept={ACCEPT_ANY_FILE} cancelHref="/pbis" listCrumb={{ label: "Backlog", href: "/pbis" }} repos={task.repos} vault={vault} task={task} />;
}
