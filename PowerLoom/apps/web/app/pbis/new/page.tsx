import { ACCEPT_ANY_FILE } from "@powerloom/attachments";
import { NewPbiForm } from "@powerloom/ui";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { newTaskFormProps } from "../../tasks/new/newTaskFormProps";
import { createPbiServerAction, searchParentPbisAction } from "../actions";

export const dynamic = "force-dynamic";

// A PBI created in PowerLoom (user decision 2026-10-06): for a vault without an ADO integration, or for work ADO doesn't
// track. It joins the selected vault's backlog like a synced one.
export default async function NewPbiPage() {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New PBI" />;
  }

  const task = await newTaskFormProps(vault);

  return (
    <>
      <Breadcrumbs crumbs={[{ label: "Backlog", href: "/pbis" }, { label: "New PBI" }]} />
      <h1>New PBI</h1>
      <NewPbiForm action={createPbiServerAction} searchParent={searchParentPbisAction} accept={ACCEPT_ANY_FILE} cancelHref="/pbis" repos={task.repos} note={<>Creates a PowerLoom PBI in <b>{vault}</b> · no Azure DevOps item</>} task={task} />
    </>
  );
}
