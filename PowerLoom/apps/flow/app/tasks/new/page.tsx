import { ACCEPT_ANY_FILE } from "@powerloom/attachments/src/limits";
import { NewPbiForm, TaskForm } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { NewItemChoice } from "@/components/NewItemChoice";
import { NewTaskFlowSelect } from "@/components/NewTaskFlowSelect";
import { NoVault } from "@/components/NoVault";
import { currentVault } from "@/lib/currentVault";
import { newTaskSetup } from "./newTaskSetup";
import { createPbiServerAction } from "./pbiActions";

export const dynamic = "force-dynamic";

type NewItemParams = { flow?: string; item?: string };

// Flow's New item (plan AB): first a task or a PBI. The PBI form is the one Management's New PBI shows (user decision
// 2026-11-29), and choosing Task on it opens this page's task form in place. A task is Flow's New task (user decision
// 2026-11-09): the Flow select opens it for a flow (`?flow=<id>`) or for none. For a flow it is Management's New task page
// with the type fixed to the flow's first agent's and no schedule; Create makes the task and runs the flow for it. Without
// a flow every type Management offers is open and Create only makes the task.
export default async function NewItemPage({ searchParams }: { searchParams: Promise<NewItemParams> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New item" />;
  }

  const { flow, item } = await searchParams;
  const flowId = (flow ?? "").trim();
  const isPbi = item === "pbi";

  return (
    <div className="ui-views">
      <h1>New item</h1>
      <NewItemChoice isPbi={isPbi} flowId={flowId} />
      {isPbi ? <NewPbi vault={vault} flowId={flowId} /> : <NewTask vault={vault} flowId={flowId} />}
    </div>
  );
}

async function NewPbi({ vault, flowId }: { vault: string; flowId: string }) {
  const { flows, form } = await setupOfKnownFlow(vault, flowId);

  return (
    <NewPbiForm
      action={createPbiServerAction}
      accept={ACCEPT_ANY_FILE}
      cancelHref="/tasks"
      note={<>Creates a PowerLoom PBI in <b>{vault}</b></>}
      repos={form.repos}
      settingsHref={form.settingsHref}
      task={form}
      taskKey={flowId}
      taskIntro={<NewTaskFlowSelect flowId={flowId} flows={flows} item="pbi" />}
    />
  );
}

async function NewTask({ vault, flowId }: { vault: string; flowId: string }) {
  const { flows, form } = await setupOfKnownFlow(vault, flowId);

  return (
    <>
      <NewTaskFlowSelect flowId={flowId} flows={flows} item="task" />
      <TaskForm key={flowId} {...form} />
    </>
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
