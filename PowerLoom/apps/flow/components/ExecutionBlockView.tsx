import Link from "next/link";
import { TimeAgo } from "@powerloom/ui";
import { executionBadge, stepsSummary } from "@/lib/blockLooks";
import { executionUrl } from "@/lib/webUrl";
import type { BlockStep } from "@/models/BlockStep";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import { AgentStepRow } from "./AgentStepRow";
import { BlockFold } from "./BlockFold";
import { HumanStepRow } from "./HumanStepRow";
import { StatusBadge } from "./StatusBadge";
import { TargetLink } from "./TargetLink";

// One execution on the Tasks page: the header names the run and what it ran for; the rows are its steps.
export function ExecutionBlockView({ block, defaultOpen }: { block: ExecutionBlock; defaultOpen: boolean }) {
  return (
    <BlockFold defaultOpen={defaultOpen} waitsOnYou={block.waitsOnYou} header={<BlockHeader block={block} />} foldedNote={stepsSummary(block.progress)} aside={<>started <TimeAgo date={block.startedAt} /></>}>
      {block.steps.map((step) => <StepRow key={step.key} step={step} />)}
    </BlockFold>
  );
}

function BlockHeader({ block }: { block: ExecutionBlock }) {
  const badge = executionBadge(block.status, block.waitsOnYou);

  return (
    <>
      <Link href={executionUrl(block.id)} className="task-block-id">{block.id}</Link>
      <span className="task-block-flow">{block.flowName}</span>
      <span className="task-block-target">→ <TargetLink target={block.target} />{block.targetTitle && <span className="task-block-target-title">{block.targetTitle}</span>}</span>
      <StatusBadge tone={badge.tone} label={badge.label} />
    </>
  );
}

function StepRow({ step }: { step: BlockStep }) {
  return step.type === "agent" ? <AgentStepRow step={step} /> : <HumanStepRow step={step} />;
}
