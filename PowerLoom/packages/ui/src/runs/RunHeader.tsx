import type { UsageRecord } from "@agenttools/usage";
import type { AgentRunRow, ConversationFacts, RunListRow } from "@powerloom/core";
import { modelLabelOf } from "@powerloom/core/src/modelLabel";
import Link from "next/link";
import type { ReactNode } from "react";
import { AgentTag } from "../components/AgentTag";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { HeroStat } from "../components/HeroStat";
import { TimeAgo } from "../components/TimeAgo";
import { formatDuration, formatTokens, formatUsd } from "../lib/format";
import { outcomeDot } from "../lib/runOutcomes";
import type { AgentColorSource } from "../models/AgentColorSource";
import type { Crumb } from "../models/Crumb";
import type { RunHrefs } from "../models/RunHrefs";
import { ConversationFactsView } from "./ConversationFactsView";
import { HrefLink } from "../components/HrefLink";

interface RunHeaderProps {
  run: AgentRunRow;
  task: RunListRow["task"];
  usage?: UsageRecord;
  palette: AgentColorSource[];
  /** Where the page sits: the app's lists above it, the run itself last. */
  crumbs: Crumb[];
  hrefs: RunHrefs;
  conversation: ConversationFacts | null;
  /** Re-run, or Stop while the run goes: the app's own buttons. */
  rerun: ReactNode;
}

// A run's header, like the PBI page's (user decision 2026-10-18): where it sits, its agent and outcome, the task it
// worked on, Download (the run as one file) and Re-run (Stop while it runs), its facts and four numbers.
export function RunHeader({ run, task, usage, palette, crumbs, hrefs, conversation, rerun }: RunHeaderProps) {
  return (
    <>
      <Breadcrumbs crumbs={crumbs} />
      <section className="pbi-hero">
        <div className="hero-top">
          <div className="hero-title">
            <div className="hero-id"><span className="id">RUN-{run.id}</span><AgentTag agent={run.stage} palette={palette} /><span className="run-outcome"><span className={`dot ${outcomeDot(run.outcome)}`} />{run.outcome}</span></div>
            <h1 className="item-title-head">{task?.title ?? `${run.stage} run`}</h1>
          </div>
          <div className="hero-actions"><a className="button secondary" href={`${hrefs.run(run.id)}/export`} download title="The whole run as one JSON file: input, outcome, task, usage, the uncut trace and its logs">Download</a>{rerun}</div>
        </div>
        <div className="hero-facts">
          {task && <span className="fact"><b>Task</b><Link href={hrefs.task(task)}>{task.id}</Link></span>}
          {run.parentRunId && <span className="fact"><b>Started by</b><Link href={hrefs.run(run.parentRunId)}>RUN-{run.parentRunId}</Link></span>}
          {run.pbiId && <span className="fact"><b>PBI</b><HrefLink href={hrefs.pbi(run.pbiId)}>PBI-{run.pbiId}</HrefLink></span>}
          <span className="fact"><b>Model</b><span className="mono">{run.model ? modelLabelOf(run.model) : "–"}</span></span>
          <span className="fact"><b>Prompt</b><span className="mono">{run.promptVersion ?? "–"}</span></span>
          <span className="fact"><b>Started</b><span className="mono"><TimeAgo date={run.startedAt} /></span></span>
          {conversation && <ConversationFactsView facts={conversation} hrefs={hrefs} />}
        </div>
        <RunStats usage={usage} />
      </section>
    </>
  );
}

// Tokens and cost exist once the run ended (its usage record is written then).
function RunStats({ usage }: { usage?: UsageRecord }) {
  if (!usage) {
    return null;
  }

  const tokens = usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;

  return (
    <div className="hero-stats item-stats">
      <HeroStat label="Took" value={formatDuration(usage.durationMs)} />
      <HeroStat label="Turns" value={String(usage.turns)} />
      <HeroStat label="Tokens" value={formatTokens(tokens)} note={`in ${formatTokens(usage.inputTokens)} · out ${formatTokens(usage.outputTokens)} · cache ${formatTokens(usage.cacheReadTokens)} / ${formatTokens(usage.cacheWriteTokens)}`} />
      <HeroStat label="Cost" value={formatUsd(usage.costUsd, usage.accountingComplete)} note={usage.accountingComplete === false ? "Final usage is missing: counted at the tokens it used" : usage.providerCostUsd !== null ? `provider ${formatUsd(usage.providerCostUsd)}` : undefined} />
    </div>
  );
}
