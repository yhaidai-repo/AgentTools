import { ACCEPT_ANY_FILE } from "@powerloom/attachments/src/limits";
import { readVaultIntegrations } from "@powerloom/core";
import { NewPbiForm } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { NewTaskFlowSelect } from "@/components/NewTaskFlowSelect";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { newTaskSetup } from "./newTaskSetup";
import { createPbiServerAction, searchParentPbisAction } from "./pbiActions";

export const dynamic = "force-dynamic";

// Flow's New item is Management's New item form (user decision 2026-11-29): its Item pills choose a PBI, a bug or a task,
// and Task opens the task form of Management's New task, with the Flow select added under the pills. It opens on Task, as
// Management's from the Tasks page does: both sit under Tasks. For a flow (`?flow=<id>`)
// the task's type is fixed to the flow's first agent's and Create makes the task and runs the flow for it; without one every
// type Management offers is open and Create only makes the task. A flow in the address opens on Task.
export default async function NewItemPage({ searchParams }: { searchParams: Promise<{ flow?: string }> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New item" />;
  }

  const flowId = ((await searchParams).flow ?? "").trim();
  const { flows, form } = await setupOfKnownFlow(vault, flowId);
  const { ado } = await readVaultIntegrations(getDb(), vault);

  return (
    <div className="ui-views">
      <NewPbiForm
        action={createPbiServerAction}
        searchParent={searchParentPbisAction}
        accept={ACCEPT_ANY_FILE}
        cancelHref="/tasks"
        listCrumb={{ label: "Tasks", href: "/tasks" }}
        vault={vault}
        hasAdo={ado}
        repos={form.repos}
        settingsHref={form.settingsHref}
        task={form}
        taskKey={flowId}
        startsAsTask
        taskIntro={<NewTaskFlowSelect flowId={flowId} flows={flows} />}
      />
    </div>
  );
}

// An address naming a flow the vault does not have (or one without agents) is not found.
async function setupOfKnownFlow(vault: string, flowId: string) {
  const setup = await newTaskSetup(vault, flowId);

  if (setup.choice.kind === "missing") {
    notFound();
  }

  return setup;
}
