import { ACCEPTED_EXTENSIONS } from "@powerloom/attachments/src/limits";
import { NEW_TASK_VALUES, customTaskTypes, enabledRepos } from "@powerloom/core";
import { TaskForm } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { NoVault } from "@/components/NoVault";
import { loadAgentPalette } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { firstAgentKind } from "@/lib/firstAgent";
import { getFlow } from "@/lib/flows";
import { createTaskAndRunAction } from "./actions";

export const dynamic = "force-dynamic";

// Flow's New task for `?flow=<id>` (user decision 2026-11-09): Management's New task page with the type fixed to the
// flow's first agent's and no schedule; Create makes the task and runs the flow for it.
export default async function NewFlowTaskPage({ searchParams }: { searchParams: Promise<{ flow?: string }> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New task" />;
  }

  const flowId = (await searchParams).flow ?? "";
  const flow = await getFlow(flowId, vault);
  const type = flow === null ? null : firstAgentKind(flow.definition);

  if (type === null) {
    notFound();
  }

  const [repos, palette] = await Promise.all([enabledRepos(getDb(), vault), loadAgentPalette()]);

  return (
    <div className="ui-views">
      <h1>New task</h1>
      <TaskForm
        action={createTaskAndRunAction.bind(null, flowId)}
        values={{ ...NEW_TASK_VALUES, type }}
        types={[type]}
        fixedType={type}
        customTypes={customTaskTypes(palette.agents)}
        repos={repos.map((row) => row.name)}
        accept={ACCEPTED_EXTENSIONS.join(",")}
        cancelHref={`/?flow=${encodeURIComponent(flowId)}`}
        showSchedule={false}
      />
    </div>
  );
}
