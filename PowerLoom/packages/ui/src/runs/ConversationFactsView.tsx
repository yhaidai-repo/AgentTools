import type { ConversationFacts } from "@powerloom/core";
import Link from "next/link";
import { formatUsd } from "../lib/format";
import type { RunHrefs } from "../models/RunHrefs";

// A run that continued an earlier run's conversation, or was continued by a later one (user decision 2026-10-19): links
// both ways, and what the whole conversation cost; facts of the run header.
export function ConversationFactsView({ facts, hrefs }: { facts: ConversationFacts; hrefs: RunHrefs }) {
  return (
    <>
      {facts.continuesRunId && <span className="fact"><b>Continues</b><Link href={hrefs.run(facts.continuesRunId)}>RUN-{facts.continuesRunId}</Link></span>}
      {facts.continuedByRunId && <span className="fact"><b>Continued by</b><Link href={hrefs.run(facts.continuedByRunId)}>RUN-{facts.continuedByRunId}</Link></span>}
      <span className="fact"><b>Conversation</b><span className="mono">{facts.runs} runs · {formatUsd(facts.totalCostUsd, !facts.isCostEstimated)}</span></span>
    </>
  );
}
