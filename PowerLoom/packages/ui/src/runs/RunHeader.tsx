import type { UsageRecord } from "@agenttools/usage";
import type { AgentRunRow, ConversationFacts, RunListRow } from "@powerloom/core";
import { modelLabelOf } from "@powerloom/core/src/modelLabel";
import Link from "next/link";
import type { ReactNode } from "react";
import { AgentTag } from "../components/AgentTag";
import { TimeAgo } from "../components/TimeAgo";
import { WorkEffortStats } from "../components/work/WorkEffortStats";
import { WorkFact } from "../components/work/WorkFact";
import { WorkHeader } from "../components/work/WorkHeader";
import { WorkStat } from "../components/work/WorkStat";
import { formatDuration, formatTokens } from "../lib/format";
import { runCostNote } from "../lib/runCostNote";
import { runWorkStatus } from "../lib/workStatus";
import type { AgentColorSource } from "../models/AgentColorSource";
import type { Crumb } from "../models/Crumb";
import type { RunHrefs } from "../models/RunHrefs";
import type { Station } from "../models/Station";
import type { WorkStatus } from "../models/WorkStatus";
import type { WorkTotals } from "../models/WorkTotals";
import { StationLine } from "../StationLine";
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

// A run on the shared work header (headers standard, user decision 2026-11-28): its agent and outcome, the task it worked
// on, Re-run (Stop while it runs) and Download (the run as one file), its facts, numbers and way from queued to outcome.
export function RunHeader({ run, task, usage, palette, crumbs, hrefs, conversation, rerun }: RunHeaderProps) {
  const status = runWorkStatus(run.outcome);
  const isRunning = status.tone === "running";
  const download = <a className="button secondary" href={`${hrefs.run(run.id)}/export`} download title="The whole run as one JSON file: input, outcome, task, usage, the uncut trace and its logs">Download</a>;

  return (
    <WorkHeader
      crumbs={crumbs}
      id={`RUN-${run.id}`}
      kind={<AgentTag agent={run.stage} palette={palette} />}
      status={status}
      title={task?.title ?? `${run.stage} run`}
      actions={<>{rerun}{download}</>}
      facts={{
        context: <RunContextFacts run={run} task={task} hrefs={hrefs} />,
        own: <RunOwnFacts run={run} conversation={conversation} hrefs={hrefs} />,
        time: <WorkFact label="Started"><span className="mono"><TimeAgo date={run.startedAt} /></span></WorkFact>,
      }}
      stats={usage && <RunStats usage={usage} />}
      track={<StationLine stations={runStations(status, usage)} running={isRunning} />}
    />
  );
}

function RunContextFacts({ run, task, hrefs }: Pick<RunHeaderProps, "run" | "task" | "hrefs">) {
  return (
    <>
      {task && <WorkFact label="Task"><Link href={hrefs.task(task)}>{task.id}</Link></WorkFact>}
      {run.pbiId && <WorkFact label="PBI"><HrefLink href={hrefs.pbi(run.pbiId)}>PBI-{run.pbiId}</HrefLink></WorkFact>}
      {run.parentRunId && <WorkFact label="Started by"><Link href={hrefs.run(run.parentRunId)}>RUN-{run.parentRunId}</Link></WorkFact>}
    </>
  );
}

function RunOwnFacts({ run, conversation, hrefs }: Pick<RunHeaderProps, "run" | "conversation" | "hrefs">) {
  return (
    <>
      <WorkFact label="Model"><span className="mono">{run.model ? modelLabelOf(run.model) : "–"}</span></WorkFact>
      <WorkFact label="Prompt"><span className="mono">{run.promptVersion ?? "–"}</span></WorkFact>
      {conversation && <ConversationFactsView facts={conversation} hrefs={hrefs} />}
    </>
  );
}

// Tokens and cost exist once the run ended (its usage record is written then).
function RunStats({ usage }: { usage: UsageRecord }) {
  return (
    <>
      <WorkStat label="Turns" value={String(usage.turns)} />
      <WorkEffortStats totals={runTotals(usage)} showRuns={false} costHint={runCostHint(usage)} />
    </>
  );
}

function runTotals(usage: UsageRecord): WorkTotals {
  const tokens = usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;

  return { runs: 1, tokens, costUsd: usage.costUsd, accountingComplete: usage.accountingComplete, durationMs: usage.durationMs };
}

// The token split, then why the cost is an estimate or what the provider reported.
function runCostHint(usage: UsageRecord): string {
  const split = `in ${formatTokens(usage.inputTokens)} · out ${formatTokens(usage.outputTokens)} · cache ${formatTokens(usage.cacheReadTokens)} / ${formatTokens(usage.cacheWriteTokens)}`;

  return [split, runCostNote(usage)].filter(Boolean).join("\n");
}

function runStations(status: WorkStatus, usage: UsageRecord | undefined): Station[] {
  const isRunning = status.tone === "running";
  const took = usage ? formatDuration(usage.durationMs) : "";

  return [
    { key: "queued", name: "Queued", state: "passed", detail: "", note: null },
    { key: "running", name: "Running", state: isRunning ? "current" : "passed", detail: took, note: null },
    outcomeStation(status),
  ];
}

// While the run goes its outcome is still ahead, so it has no name of its own yet.
function outcomeStation(status: WorkStatus): Station {
  const station = { key: "outcome", detail: "", note: null };

  if (status.tone === "running") {
    return { ...station, name: "Outcome", state: "ahead" };
  }

  const name = status.label.charAt(0).toUpperCase() + status.label.slice(1);

  return { ...station, name, state: status.tone === "bad" ? "failed" : "current" };
}
