import { notFound } from "next/navigation";
import { ExecutionResults } from "@/components/ExecutionResults";
import { ExecutionView } from "@/components/ExecutionView";
import { FlowTablesMissing } from "@/components/FlowTablesMissing";
import { NoVault } from "@/components/NoVault";
import { loadAgentPalette } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { getExecution } from "@/lib/flows";
import { unlessFlowTablesMissing } from "@/lib/flowTables";

export const dynamic = "force-dynamic";

// One execution: its steps drawn left to right, the run in progress and the results of every run, with their versions (`?v=`), Cancel
// while it runs; polls while running.
export default async function ExecutionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const vault = await currentVault();

  if (!vault) return <NoVault title="Execution" />;

  const id = decodeURIComponent((await params).id);
  const loaded = await unlessFlowTablesMissing(() => Promise.all([getExecution(id, vault), loadAgentPalette()]));

  if (!loaded) return <FlowTablesMissing title={id} />;

  const [execution, palette] = loaded;

  if (!execution) notFound();

  return <ExecutionView initial={execution} agents={palette.agents} agentColors={palette.colors} results={<ExecutionResults executionId={execution.id} definition={execution.definition} runs={execution.runs} chosen={(await searchParams).v} agentColors={palette.colors} />} />;
}
