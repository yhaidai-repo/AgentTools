import { RunningStrip as SharedRunningStrip } from "@powerloom/ui";
import { getAgentConfig } from "@/lib/agentConfig";

interface RunningRun {
  id: number;
  stage: string;
  itemId: string | null;
  startedAt: Date;
}

// The shared running strip with the agent's label from this app's agent config (its id when it is no longer configured).
export async function RunningStrip({ run, itemHref }: { run: RunningRun; itemHref: string | null }) {
  const agent = await getAgentConfig().get(run.stage);

  return <SharedRunningStrip run={run} agentLabel={agent?.label ?? run.stage} itemHref={itemHref} runHref={`/agents/runs/${run.id}`} />;
}
