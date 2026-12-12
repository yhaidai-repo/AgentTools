import Link from "next/link";
import { TimeAgo } from "@powerloom/ui";
import { stepsSummary } from "@/lib/blockLooks";
import { executionUrl } from "@/lib/webUrl";
import type { BlockStep } from "@/models/BlockStep";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import { AgentStepRow } from "./AgentStepRow";
import { BlockFold } from "./BlockFold";
import { ExecutionGridActions } from "./ExecutionGridActions";
import { HumanStepItem } from "./HumanStepItem";
import { StatusBadge } from "./StatusBadge";

// One execution on the Tasks page: the header leads with the title of what it ran for and labels the flow's execution (FX id and name) small; the rows are its steps.
export function ExecutionBlockView({ block, defaultOpen, agentLabels }: { block: ExecutionBlock; defaultOpen: boolean; agentLabels: readonly (readonly [string, string])[] }) {
  return (
    <BlockFold defaultOpen={defaultOpen} waitsOnYou={block.waitsOnYou} header={<BlockHeader block={block} agentLabels={agentLabels} />} foldedNote={stepsSummary(block.progress)} aside={<TimeAgo date={block.lastChangeAt} label="Last activity" />}>
      {block.waitingFor.map((item) => <StepRow key={item.key} step={item} pbiId={block.pbiId} />)}
      {block.steps.map((step) => <StepRow key={step.key} step={step} pbiId={block.pbiId} />)}
    </BlockFold>
  );
}

function BlockHeader({ block, agentLabels }: { block: ExecutionBlock; agentLabels: readonly (readonly [string, string])[] }) {
  const { badge } = block;

  return (
    <>
      <span className="task-block-lead">
        <BlockTitle block={block} />
        <span className="task-block-label"><Link href={executionUrl(block.id)} className="task-block-id">{block.id}</Link> {block.flowName}</span>
      </span>
      <StatusBadge tone={badge.tone} label={badge.label} title={badge.title} />
      <ExecutionGridActions id={block.id} status={block.status} startedOverAs={block.startedOverAs} offersContinue={block.offersContinue} agentLabels={agentLabels} />
    </>
  );
}

// The target's title as a link; a deleted target task has none, so its id shows as plain text with "deleted".
function BlockTitle({ block }: { block: ExecutionBlock }) {
  if (block.targetDeleted) {
    return <span className="task-block-title">{block.target.label} (deleted)</span>;
  }

  return <span className="task-block-title"><Link href={block.target.url} title={block.target.label}>{block.targetTitle ?? block.target.label}</Link></span>;
}

function StepRow({ step, pbiId }: { step: BlockStep; pbiId: number | null }) {
  return step.type === "agent" ? <AgentStepRow step={step} pbiId={pbiId} /> : <HumanStepItem step={step} />;
}
